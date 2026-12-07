# VEGA Colab Workflow

This directory holds notebooks and data-preparation scripts intended for execution in Google Colab.

## Structure

- `colab/data_prep/` — Data preparation scripts (e.g., synthetic telemetry generators)
- `colab/sync_colab.sh` — CLI script to commit and push local `.ipynb` notebooks to GitHub so Colab can pull them

## Syncing Notebooks via CLI

Run `sync_colab.sh` from anywhere inside the repository:

```bash
./colab/sync_colab.sh
```

Optional arguments:

```bash
./colab/sync_colab.sh <branch> "<commit message>"
```

What `sync_colab.sh` does:
1. Finds all `.ipynb` files under `colab/`.
2. Stages and commits any changes (if modified).
3. Pushes to `origin/<branch>` (defaults to the current branch).
4. Prints direct Google Colab URLs (`https://colab.research.google.com/github/yakkshit/VEGA/blob/<branch>/...`) for each notebook.

## Pulling into Google Colab

1. Open the printed Colab URL in your browser, **or** go to [Google Colab](https://colab.research.google.com/) → **File → Open notebook → GitHub** and select `yakkshit/VEGA`.
2. Inside a Colab runtime, you can also pull the latest scripts (such as `colab/data_prep/`) with:

```bash
!git clone https://github.com/yakkshit/VEGA.git
%cd VEGA
```
