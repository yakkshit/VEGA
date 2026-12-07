#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BRANCH="${1:-$(git -C "${REPO_ROOT}" rev-parse --abbrev-ref HEAD)}"
COMMIT_MSG="${2:-Sync Colab notebooks}"

cd "${REPO_ROOT}"

NOTEBOOKS=()
while IFS= read -r -d '' file; do
  NOTEBOOKS+=("${file}")
done < <(find "${SCRIPT_DIR}" -type f -name "*.ipynb" -print0)

if [ ${#NOTEBOOKS[@]} -eq 0 ]; then
  echo "No .ipynb files found under ${SCRIPT_DIR}."
  exit 0
fi

git add "${NOTEBOOKS[@]}"

if git diff --cached --quiet; then
  echo "No changes to .ipynb files to commit."
else
  git commit -m "${COMMIT_MSG}"
fi

git push origin "${BRANCH}"

echo ""
echo "Notebooks synced to origin/${BRANCH}. Open in Google Colab:"
for nb in "${NOTEBOOKS[@]}"; do
  rel_path="${nb#"${REPO_ROOT}/"}"
  echo "  https://colab.research.google.com/github/yakkshit/VEGA/blob/${BRANCH}/${rel_path}"
done
