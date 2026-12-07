#!/usr/bin/env bash
set -euo pipefail

RELEASE_DIR="${1:-$HOME/Downloads/vega-unified-0.5b}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
MODEL_CARD="${REPO_ROOT}/docs/HUGGINGFACE_MODEL_CARD.md"
HF_REPO="yakkshit/vega-unified-0.5b"

if [ ! -d "${RELEASE_DIR}" ]; then
  echo "Release directory not found: ${RELEASE_DIR}"
  echo "Download 'My Drive > vega > release > vega-unified-0.5b' and unzip it to ${RELEASE_DIR}."
  exit 1
fi

cp "${MODEL_CARD}" "${RELEASE_DIR}/README.md"
echo "✅ Copied ${MODEL_CARD} -> ${RELEASE_DIR}/README.md"

if command -v hf >/dev/null 2>&1; then
  HF_CMD="hf"
elif command -v huggingface-cli >/dev/null 2>&1; then
  HF_CMD="huggingface-cli"
else
  echo "Hugging Face CLI not found. Install with: pip3 install -U 'huggingface_hub[cli]'"
  exit 1
fi

echo "Uploading ${RELEASE_DIR} to Hugging Face (${HF_REPO})..."
"${HF_CMD}" upload "${HF_REPO}" "${RELEASE_DIR}" .

echo "Creating and pushing Ollama model (${HF_REPO})..."
cd "${RELEASE_DIR}"
ollama create "${HF_REPO}" -f Modelfile
ollama push "${HF_REPO}"

echo "🚀 Published ${HF_REPO} to Hugging Face and Ollama."
