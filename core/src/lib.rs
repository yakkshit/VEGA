use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
struct TelemetryInput {
    battery_pct: f64,
    velocity: f64,
    motor_temp: f64,
}

#[derive(Serialize)]
struct GraphNode {
    id: &'static str,
    #[serde(rename = "type")]
    node_type: &'static str,
}

#[derive(Serialize)]
struct GraphEdge {
    source: &'static str,
    target: &'static str,
    relation: &'static str,
}

#[derive(Serialize)]
struct GraphOutput {
    nodes: Vec<GraphNode>,
    edges: Vec<GraphEdge>,
}

#[wasm_bindgen]
pub fn process_graph(json_input: &str) -> String {
    let telemetry: TelemetryInput = match serde_json::from_str(json_input) {
        Ok(val) => val,
        Err(_) => {
            return r#"{"nodes":[],"edges":[]}"#.to_string();
        }
    };

    let mut nodes = Vec::new();
    let edges: Vec<GraphEdge> = Vec::new();

    if telemetry.battery_pct < 20.0 {
        nodes.push(GraphNode {
            id: "low_battery",
            node_type: "risk",
        });
    }

    if telemetry.velocity == 0.0 && telemetry.motor_temp > 50.0 {
        nodes.push(GraphNode {
            id: "stuck_overheat",
            node_type: "anomaly",
        });
    }

    let output = GraphOutput { nodes, edges };
    serde_json::to_string(&output).unwrap_or_else(|_| r#"{"nodes":[],"edges":[]}"#.to_string())
}
