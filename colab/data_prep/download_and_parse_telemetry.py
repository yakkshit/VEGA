#!/usr/bin/env python3
"""Download real DJI drone telemetry from Hugging Face, clean missing values,
and map detected telemetry anomalies to natural-language diagnostic queries.
"""

import csv
import json
import os
import urllib.request
from pathlib import Path

DATASET_URL = (
    "https://huggingface.co/datasets/nominal-io/dji-drone-telemetry/"
    "resolve/main/colorado-drone-data/FlightRecord_2024-08-02.csv"
)

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
RAW_CSV_PATH = REPO_ROOT / "data" / "raw" / "FlightRecord_2024-08-02.csv"
OUTPUT_JSON_PATH = SCRIPT_DIR / "real_data.json"


def download_dataset(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"Using cached dataset at {dest}")
        return
    print(f"Downloading {url} -> {dest} ...")
    urllib.request.urlretrieve(url, dest)
    print(f"Downloaded {dest.stat().st_size:,} bytes")


def parse_float(val: str, default: float | None = None) -> float | None:
    if val is None:
        return default
    cleaned = val.strip()
    if not cleaned:
        return default
    try:
        return float(cleaned)
    except ValueError:
        return default


def parse_bool(val: str) -> bool:
    return (val or "").strip().upper() == "TRUE"


def fahrenheit_to_celsius(f: float) -> float:
    return (f - 32.0) * 5.0 / 9.0


def mph_to_mps(mph: float) -> float:
    return mph * 0.44704


def clean_and_map(csv_path: Path) -> list[dict]:
    records = []
    last_battery = None
    last_temp_c = None
    last_velocity_mps = 0.0
    prev_battery = None
    prev_temp_c = None

    with csv_path.open("r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row_idx, row in enumerate(reader):
            fly_time = parse_float(row.get("OSD.flyTime [s]"))
            battery_pct = parse_float(row.get("BATTERY.chargeLevel"), last_battery)
            h_speed_mph = parse_float(row.get("OSD.hSpeed [MPH]"))
            z_speed_mph = parse_float(row.get("OSD.zSpeed [MPH]"), 0.0)
            temp_f = parse_float(row.get("BATTERY.temperature [F]"))
            height_ft = parse_float(row.get("OSD.height [ft]"), 0.0)
            gps_num = parse_float(row.get("OSD.gpsNum"), 0.0)
            current_a = parse_float(row.get("BATTERY.current [A]"), 0.0)
            voltage_v = parse_float(row.get("BATTERY.voltage [V]"), 0.0)

            # Clean missing values via forward-fill or skipping unusable rows
            if battery_pct is None:
                continue
            last_battery = battery_pct

            if temp_f is not None:
                temp_c = round(fahrenheit_to_celsius(temp_f), 2)
                last_temp_c = temp_c
            elif last_temp_c is not None:
                temp_c = last_temp_c
            else:
                continue

            if h_speed_mph is not None:
                velocity_mps = round(mph_to_mps(h_speed_mph), 3)
                last_velocity_mps = velocity_mps
            else:
                velocity_mps = last_velocity_mps

            is_motor_on = parse_bool(row.get("OSD.isMotorOn", ""))
            is_on_ground = parse_bool(row.get("OSD.isOnGround", ""))
            is_vibrating = parse_bool(row.get("OSD.isVibrating", ""))
            is_voltage_low = parse_bool(row.get("BATTERY.isVoltageLow", ""))
            warning = (row.get("APP.warning") or "").strip()

            # Detect real telemetry anomalies and map to text queries
            query = None
            anomaly_type = None

            battery_drop = (prev_battery - battery_pct) if prev_battery is not None else 0.0
            temp_rise = (temp_c - prev_temp_c) if prev_temp_c is not None else 0.0

            if battery_drop >= 1.0 or is_voltage_low or battery_pct <= 25.0:
                anomaly_type = "battery_drain"
                query = (
                    "Why is the drone battery dropping rapidly and triggering a low-voltage risk?"
                    if (battery_drop >= 1.0 or is_voltage_low)
                    else "Why is the battery charge critically low during this flight segment?"
                )
            elif is_motor_on and not is_on_ground and velocity_mps == 0.0 and temp_rise > 0.0:
                anomaly_type = "hover_thermal_rise"
                query = "Why is the drone hovering but not moving while motor/battery temperature rises?"
            elif is_motor_on and not is_on_ground and velocity_mps == 0.0 and height_ft > 3.0:
                anomaly_type = "stationary_hover"
                query = "Why is the drone hovering in mid-air with zero horizontal velocity?"
            elif is_vibrating or "Hovering unstable" in warning or "GPS signal weak" in warning:
                anomaly_type = "unstable_hover_gps"
                query = "Why is the drone hovering unstably with weak GPS or high vibration?"
            elif temp_c >= 35.0 or temp_rise >= 0.3:
                anomaly_type = "thermal_spike"
                query = "Why is the drone powertrain temperature rising during flight?"

            prev_battery = battery_pct
            prev_temp_c = temp_c

            if query is None:
                continue

            records.append(
                {
                    "id": row_idx,
                    "source": "nominal-io/dji-drone-telemetry/FlightRecord_2024-08-02.csv",
                    "fly_time_s": fly_time,
                    "anomaly_type": anomaly_type,
                    "query": query,
                    "telemetry": {
                        "battery_pct": round(battery_pct, 2),
                        "velocity": velocity_mps,
                        "motor_temp": temp_c,
                        "vertical_speed_mps": round(mph_to_mps(z_speed_mph or 0.0), 3),
                        "height_ft": round(height_ft or 0.0, 2),
                        "voltage_v": round(voltage_v or 0.0, 3),
                        "current_a": round(current_a or 0.0, 3),
                        "gps_satellites": int(gps_num or 0),
                    },
                }
            )

    return records


def main() -> None:
    download_dataset(DATASET_URL, RAW_CSV_PATH)
    examples = clean_and_map(RAW_CSV_PATH)

    OUTPUT_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_JSON_PATH.open("w", encoding="utf-8") as f:
        json.dump(examples, f, indent=2)

    print(f"Saved {len(examples)} cleaned anomaly-mapped records to {OUTPUT_JSON_PATH}")
    print("\nFirst 3 examples:")
    print(json.dumps(examples[:3], indent=2))


if __name__ == "__main__":
    main()
