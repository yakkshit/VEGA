use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[derive(Serialize, Deserialize)]
struct GraphPayload {
    status: String,
    input: serde_json::Value,
}

#[wasm_bindgen]
pub fn process_graph(json_input: &str) -> String {
    let parsed: serde_json::Value = match serde_json::from_str(json_input) {
        Ok(val) => val,
        Err(err) => {
            return serde_json::json!({
                "status": "error",
                "error": err.to_string(),
            })
            .to_string();
        }
    };

    let response = GraphPayload {
        status: "ok".to_string(),
        input: parsed,
    };

    serde_json::to_string(&response).unwrap_or_else(|_| r#"{"status":"error"}"#.to_string())
}
