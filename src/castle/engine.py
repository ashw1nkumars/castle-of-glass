"""Run the network on boards: batch inference and legal-move ranking."""

from __future__ import annotations

import numpy as np
import torch

from castle.chess import QUEEN, WHITE, Board, move_from, move_promo, move_to, move_uci
from castle.encoding import encode_fen, flip_square, move_index
from castle.model import ChessNet


def tensors_for(fens: list[str], device: torch.device | str = "cpu"):
    encoded = [encode_fen(f) for f in fens]
    board = torch.from_numpy(np.stack([e[0] for e in encoded])).long()
    castle = torch.tensor([e[1] for e in encoded], dtype=torch.long)
    ep = torch.tensor([e[2] for e in encoded], dtype=torch.long)
    return board.to(device), castle.to(device), ep.to(device)


@torch.no_grad()
def predict(model: ChessNet, fens: list[str], device: torch.device | str = "cpu"):
    """Return (policy logits [B, 4096] float32 numpy, mover win probability [B] numpy)."""
    model.eval()
    policy, value = model(*tensors_for(fens, device))
    return policy.float().cpu().numpy(), torch.sigmoid(value).float().cpu().numpy()


def policy_index(move: int, white_to_move: bool) -> int:
    frm, to = move_from(move), move_to(move)
    if not white_to_move:
        frm, to = flip_square(frm), flip_square(to)
    return move_index(frm, to)


def rank_legal_moves(board: Board, logits: np.ndarray) -> list[tuple[int, float]]:
    """Legal moves sorted by probability, renormalised over the legal set.

    Under-promotions are dropped: the policy head cannot tell them apart, so a
    promotion is always to a queen.
    """
    white = board.turn == WHITE
    moves = [m for m in board.legal_moves() if not move_promo(m) or move_promo(m) == QUEEN]
    if not moves:
        return []
    scores = np.array([logits[policy_index(m, white)] for m in moves], dtype=np.float64)
    scores -= scores.max()
    probs = np.exp(scores)
    probs /= probs.sum()
    order = np.argsort(-probs)
    return [(moves[i], float(probs[i])) for i in order]


def best_move(board: Board, logits: np.ndarray) -> int:
    return rank_legal_moves(board, logits)[0][0]


def describe(board: Board, logits: np.ndarray, top: int = 3) -> str:
    ranked = rank_legal_moves(board, logits)[:top]
    return ", ".join(f"{move_uci(m)} {p:.0%}" for m, p in ranked)
