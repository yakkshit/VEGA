use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
struct TelemetryInput {
    battery_pct: f64,
    velocity: f64,
    motor_temp: f64,
}

#[derive(Deserialize)]
struct ProcessInput {
    telemetry: TelemetryInput,
    #[serde(default)]
    query: String,
}

struct GraphNode {
    id: &'static str,
    weight: f64,
}

#[derive(Serialize)]
struct UnmaskedOutput {
    answer_template: &'static str,
    anchors: Vec<&'static str>,
}

const PRUNING_THRESHOLD: f64 = 2.5;

#[wasm_bindgen]
pub fn process_graph(json_input: &str) -> String {
    let input: ProcessInput = match serde_json::from_str(json_input) {
        Ok(val) => val,
        Err(_) => {
            return r#"{"answer_template":"Telemetry nominal.","anchors":[]}"#.to_string();
        }
    };

    // Stage 1: Build initial graph G_0 with base weight 1.0
    let mut nodes = Vec::new();

    if input.telemetry.battery_pct < 20.0 {
        nodes.push(GraphNode {
            id: "low_battery",
            weight: 1.0,
        });
    }

    if input.telemetry.velocity == 0.0 && input.telemetry.motor_temp > 50.0 {
        nodes.push(GraphNode {
            id: "stuck_overheat",
            weight: 1.0,
        });
    }

    // Stage 2: Score nodes using query keywords and prune G_0 -> G*
    let query_lower = input.query.to_lowercase();
    let boost_stuck = query_lower.contains("velocity")
        || query_lower.contains("move")
        || query_lower.contains("stuck");
    let boost_battery = query_lower.contains("battery")
        || query_lower.contains("power")
        || query_lower.contains("charge");

    for node in &mut nodes {
        match node.id {
            "stuck_overheat" if boost_stuck => node.weight += 2.0,
            "low_battery" if boost_battery => node.weight += 2.0,
            _ => {}
        }
    }

    nodes.retain(|node| node.weight > PRUNING_THRESHOLD);

    // Stage 3: Anchor-Scaffolded Unmasking on G*
    let has_stuck_overheat = nodes.iter().any(|node| node.id == "stuck_overheat");
    let has_low_battery = nodes.iter().any(|node| node.id == "low_battery");

    let output = if has_stuck_overheat {
        UnmaskedOutput {
            answer_template: "Drone is grounded. Motors overheating. Action: Cut throttle.",
            anchors: vec!["stuck_overheat"],
        }
    } else if has_low_battery {
        UnmaskedOutput {
            answer_template: "Critical power failure. Action: Return to home.",
            anchors: vec!["low_battery"],
        }
    } else {
        UnmaskedOutput {
            answer_template: "Telemetry nominal.",
            anchors: vec![],
        }
    };

    serde_json::to_string(&output)
        .unwrap_or_else(|_| r#"{"answer_template":"Telemetry nominal.","anchors":[]}"#.to_string())
}
