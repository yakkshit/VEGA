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

#[derive(Serialize)]
struct GraphNode {
    id: &'static str,
    #[serde(rename = "type")]
    node_type: &'static str,
    weight: f64,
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

const PRUNING_THRESHOLD: f64 = 2.5;

#[wasm_bindgen]
pub fn process_graph(json_input: &str) -> String {
    let input: ProcessInput = match serde_json::from_str(json_input) {
        Ok(val) => val,
        Err(_) => {
            return r#"{"nodes":[],"edges":[]}"#.to_string();
        }
    };

    // Build initial graph G_0 with base weight 1.0
    let mut nodes = Vec::new();
    let edges: Vec<GraphEdge> = Vec::new();

    if input.telemetry.battery_pct < 20.0 {
        nodes.push(GraphNode {
            id: "low_battery",
            node_type: "risk",
            weight: 1.0,
        });
    }

    if input.telemetry.velocity == 0.0 && input.telemetry.motor_temp > 50.0 {
        nodes.push(GraphNode {
            id: "stuck_overheat",
            node_type: "anomaly",
            weight: 1.0,
        });
    }

    // Score nodes using query keywords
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

    // Prune G_0 -> G* keeping only nodes with weight > 2.5
    nodes.retain(|node| node.weight > PRUNING_THRESHOLD);

    let output = GraphOutput { nodes, edges };
    serde_json::to_string(&output).unwrap_or_else(|_| r#"{"nodes":[],"edges":[]}"#.to_string())
}
