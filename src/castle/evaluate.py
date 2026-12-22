"""Evaluation: puzzle benchmark, agreement with the engine and value error."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import torch

from castle.chess import move_uci
from castle.data import ShardData
from castle.engine import best_move, predict
from castle.model import ChessNet, ModelConfig, count_parameters
from castle.puzzles import Puzzle, load_puzzles
from castle.train import losses, pick_device, to_device


def load_model(path: Path, device: torch.device | str = "cpu") -> ChessNet:
    state = torch.load(path, map_location="cpu")
    model = ChessNet(ModelConfig(**state["model_cfg"]))
    model.load_state_dict(state["model"])
    return model.to(device).eval()


def solve_puzzles(
    model: ChessNet, puzzles: list[Puzzle], device: torch.device | str = "cpu", batch: int = 512
) -> list[bool]:
    """A puzzle is solved when the model plays its whole line (or mates early).

    The model plays the solver's side with no search: the legal move it rates highest.
    """
    boards = [p.start() for p in puzzles]
    cursor = [1] * len(puzzles)  # index in the move list of the solver's next move
    solved: list[bool | None] = [None] * len(puzzles)
    while True:
        active = [i for i, s in enumerate(solved) if s is None]
        if not active:
            break
        for lo in range(0, len(active), batch):
            group = active[lo : lo + batch]
            logits, _ = predict(model, [boards[i].fen() for i in group], device)
            for row, i in enumerate(group):
                board, moves = boards[i], puzzles[i].moves
                chosen = best_move(board, logits[row])
                if move_uci(chosen) == moves[cursor[i]]:
                    board.push(chosen)
                    if cursor[i] + 1 >= len(moves):
                        solved[i] = True
                        continue
                    board.push_uci(moves[cursor[i] + 1])
                    cursor[i] += 2
                    if cursor[i] >= len(moves):
                        solved[i] = True
                else:
                    board.push(chosen)
                    solved[i] = board.is_checkmate()
    return [bool(s) for s in solved]


@torch.no_grad()
def validation_metrics(
    model: ChessNet, data: ShardData, device: torch.device, batch: int = 1024, limit: int = 20_000
) -> dict:
    model.eval()
    n = min(len(data), limit)
    batch = min(batch, n)
    sums = np.zeros(5)
    count = 0
    for lo in range(0, n - batch + 1, batch):
        part = {k: v[lo : lo + batch] for k, v in data.arrays.items()}
        board, castle, ep, policy, value = to_device(part, device)
        logits, value_logit = model(board, castle, ep)
        _, p_loss, v_loss, acc = losses(model, (board, castle, ep, policy, value))
        top3 = (logits.topk(3, dim=1).indices == policy[:, None]).any(dim=1).float().mean()
        mae = (torch.sigmoid(value_logit) - value).abs().mean()
        sums += np.array([p_loss.item(), v_loss.item(), acc.item(), top3.item(), mae.item()])
        count += 1
    p, v, a, t3, mae = (sums / count).tolist()
    return {
        "val_positions": count * batch,
        "policy_loss": p,
        "value_loss": v,
        "top1_agreement": a,
        "top3_agreement": t3,
        "value_mae": mae,
    }


def evaluate_run(run: Path, data: Path, device_name: str = "auto", log=print) -> dict:
    device = pick_device(device_name)
    model = load_model(Path(run) / "final.pt", device)
    puzzles = load_puzzles(Path(data) / "puzzles.jsonl")
    log(f"solving {len(puzzles)} puzzles")
    solved = solve_puzzles(model, puzzles, device)
    results = {
        "parameters": count_parameters(model),
        "puzzles": len(puzzles),
        "puzzles_solved": int(sum(solved)),
        "puzzle_accuracy": sum(solved) / len(puzzles) if puzzles else None,
        **validation_metrics(model, ShardData(data, "val"), device),
    }
    summary = Path(run) / "train_summary.json"
    if summary.exists():
        results["training"] = json.loads(summary.read_text())
    (Path(run) / "results.json").write_text(json.dumps(results, indent=2))
    log(json.dumps(results, indent=2))
    return results
