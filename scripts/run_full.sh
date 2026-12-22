#!/usr/bin/env bash
# Full pipeline: prep, train, eval, export. Safe to resume: rerun the same command.
#   BUDGET_HOURS=10 NAME=full scripts/run_full.sh
# Env: BUDGET_HOURS (training wall clock, default 10), NAME (default full),
#      PROBE_SECONDS (throughput probe, default 60), MAX_POSITIONS (default 50000000),
#      DRY_RUN=1 prints the plan and stops.
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=${NAME:-full}
BUDGET_HOURS=${BUDGET_HOURS:-10}
PROBE_SECONDS=${PROBE_SECONDS:-60}
MAX_POSITIONS=${MAX_POSITIONS:-50000000}
DATA=data/$NAME
RUN=runs/$NAME
mkdir -p "$RUN"

if [ ! -f "$RUN/plan.json" ]; then
  echo "measuring training throughput for ${PROBE_SECONDS}s ..."
  PPS=$(uv run castle bench --seconds "$PROBE_SECONDS")
  uv run python - "$PPS" "$BUDGET_HOURS" "$MAX_POSITIONS" "$RUN/plan.json" <<'PY'
import json, sys
pps, hours, cap, out = float(sys.argv[1]), float(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
train_seconds = max(60.0, hours * 3600 - 1800)  # keep 30 minutes for prep and eval
seen = pps * train_seconds
positions = int(min(cap, seen / 2))  # about two passes over the data
json.dump({"positions_per_second": pps, "train_seconds": train_seconds,
           "positions_to_see": int(seen), "dataset_positions": positions,
           "approx_epochs": round(seen / positions, 2)}, open(out, "w"), indent=2)
PY
fi
echo "plan:"; cat "$RUN/plan.json"; echo
[ "${DRY_RUN:-0}" = "1" ] && exit 0

POSITIONS=$(uv run python -c "import json;print(json.load(open('$RUN/plan.json'))['dataset_positions'])")
TRAIN_SECONDS=$(uv run python -c "import json;print(json.load(open('$RUN/plan.json'))['train_seconds'])")

if [ ! -f "$DATA/meta.json" ]; then
  uv run castle prep --out "$DATA" --positions "$POSITIONS"
fi
uv run castle train --data "$DATA" --run "$RUN" \
  --budget-minutes "$(uv run python -c "print($TRAIN_SECONDS/60)")"
uv run castle eval --data "$DATA" --run "$RUN"
uv run castle export --run "$RUN" --out "$RUN/model.onnx"
echo "results: $RUN/results.json  log: $RUN/train.log  model: $RUN/model.onnx"
