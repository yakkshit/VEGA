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
    fallback: bool,
}

const PRUNING_THRESHOLD: f64 = 2.5;
const OUT_OF_DOMAIN_KEYWORDS: &[&str] = &["bees", "weather", "poem"];

#[wasm_bindgen]
pub fn process_graph(json_input: &str) -> String {
    let input: ProcessInput = match serde_json::from_str(json_input) {
        Ok(val) => val,
        Err(_) => {
            return r#"{"answer_template":"Out of domain. Routing to general LLM.","anchors":[],"fallback":true}"#.to_string();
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
    let is_out_of_domain = OUT_OF_DOMAIN_KEYWORDS
        .iter()
        .any(|kw| query_lower.contains(kw));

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

    // Stage 3: Anchor-Scaffolded Unmasking + Out-of-Domain Fallback
    let output = if nodes.is_empty() || is_out_of_domain {
        UnmaskedOutput {
            answer_template: "Out of domain. Routing to general LLM.",
            anchors: vec![],
            fallback: true,
        }
    } else if nodes.iter().any(|node| node.id == "stuck_overheat") {
        UnmaskedOutput {
            answer_template: "Drone is grounded. Motors overheating. Action: Cut throttle.",
            anchors: vec!["stuck_overheat"],
            fallback: false,
        }
    } else {
        UnmaskedOutput {
            answer_template: "Critical power failure. Action: Return to home.",
            anchors: vec!["low_battery"],
            fallback: false,
        }
    };

    serde_json::to_string(&output).unwrap_or_else(|_| {
        r#"{"answer_template":"Out of domain. Routing to general LLM.","anchors":[],"fallback":true}"#.to_string()
    })
}
