import numpy as np
import torch

from castle.chess import Board, move_uci
from castle.data import ShardData
from castle.engine import rank_legal_moves
from castle.evaluate import load_model, solve_puzzles, validation_metrics
from castle.model import ChessNet, ModelConfig, count_parameters
from castle.puzzles import Puzzle
from castle.train import TrainConfig, train

TINY = ModelConfig(d_model=32, n_layers=2, n_heads=4, d_ff=64, d_head_policy=16)


def test_default_parameter_count_is_pinned():
    assert count_parameters(ChessNet()) == 1_039_617


def test_forward_shapes_and_attention_maps():
    model = ChessNet(TINY)
    board = torch.randint(0, 13, (3, 64))
    castle, ep = torch.randint(0, 16, (3,)), torch.randint(0, 9, (3,))
    policy, value = model(board, castle, ep)
    assert policy.shape == (3, 4096) and value.shape == (3,)
    policy2, value2, attn = model(board, castle, ep, return_attn=True)
    assert attn.shape == (3, 2, 4, 64, 64)
    assert torch.allclose(attn.sum(-1), torch.ones(3, 2, 4, 64), atol=1e-5)
    assert torch.allclose(policy, policy2, atol=1e-4) and torch.allclose(value, value2, atol=1e-4)


def synthetic_dir(tmp_path, n=512):
    rng = np.random.default_rng(0)
    board = rng.integers(0, 13, size=(n, 64), dtype=np.uint8)
    # A learnable rule: the target depends on the first two squares only.
    policy = (board[:, 0].astype(np.int16) * 13 + board[:, 1]) % 4096
    arrays = {
        "board": board,
        "castle": rng.integers(0, 16, n).astype(np.uint8),
        "ep": np.zeros(n, dtype=np.uint8),
        "policy": policy,
        "value": (board[:, 2] > 6).astype(np.float16),
    }
    (tmp_path / "train").mkdir(parents=True)
    np.savez(tmp_path / "train" / "shard_00000.npz", **arrays)
    np.savez(tmp_path / "val.npz", **arrays)
    return tmp_path


def test_training_reduces_loss_and_resumes(tmp_path):
    data = synthetic_dir(tmp_path / "d")
    logs: list[str] = []
    cfg = TrainConfig(
        data=data,
        run=tmp_path / "run",
        batch_size=64,
        lr=3e-3,
        max_steps=60,
        warmup_steps=5,
        log_every=10,
        device="cpu",
        ckpt_every_seconds=0.0,
    )
    train(cfg, TINY, log=logs.append)
    first = float(logs[2].split("policy ")[1].split()[0])
    last = float([m for m in logs if " loss policy " in m][-1].split("policy ")[1].split()[0])
    assert last < first - 0.5

    cfg.max_steps = 70
    logs.clear()
    train(cfg, None, log=logs.append)
    assert any("resumed at step 60" in m for m in logs)
    assert (tmp_path / "run" / "final.pt").exists() and (tmp_path / "run" / "train.log").exists()

    model = load_model(tmp_path / "run" / "final.pt")
    metrics = validation_metrics(model, ShardData(data, "val"), torch.device("cpu"), batch=64)
    assert 0.0 <= metrics["top1_agreement"] <= 1.0 and metrics["value_mae"] < 0.5


def test_rank_legal_moves_only_returns_legal_queen_promotions():
    board = Board("7k/P7/8/8/8/8/8/K7 w - - 0 1")
    ranked = rank_legal_moves(board, np.zeros(4096, dtype=np.float32))
    names = [move_uci(m) for m, _ in ranked]
    assert "a7a8q" in names and "a7a8n" not in names
    assert abs(sum(p for _, p in ranked) - 1.0) < 1e-6


def test_solve_puzzles_counts_the_solvers_whole_line(tmp_path):
    # A model that always prefers e2e4 solves a one-move "puzzle" whose solution is e2e4.
    model = ChessNet(TINY).eval()
    with torch.no_grad():
        for p in model.parameters():
            p.zero_()
        model.pair_bias[12, 28] = 10.0
    # Black moves g8f6 (opponent), then the solver (white) plays e2e4.
    start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    puzzles = [
        Puzzle("a", start.replace(" w ", " b "), ("g8f6", "e2e4")),
        Puzzle("b", start.replace(" w ", " b "), ("g8f6", "d2d4")),
    ]
    assert solve_puzzles(model, puzzles) == [True, False]
