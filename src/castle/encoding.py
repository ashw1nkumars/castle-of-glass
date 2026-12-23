"""Position and move encoding shared by data prep, training and play.

Every position is shown from the side to move: the board is flipped vertically when
black is to move and colors are swapped, so "own" pieces always start on ranks 0 and 1.
Piece codes: 0 empty, 1..6 own P N B R Q K, 7..12 opponent P N B R Q K.
"""

from __future__ import annotations

import hashlib
import math

import numpy as np

from castle.chess import square_name

_CODES = {c: i + 1 for i, c in enumerate("PNBRQK")}
_CODES.update({c: i + 7 for i, c in enumerate("pnbrqk")})
_SWAPPED = {
    **{c: i + 7 for i, c in enumerate("PNBRQK")},
    **{c: i + 1 for i, c in enumerate("pnbrqk")},
}

# Castling bits in the encoded flag: own king side, own queen side, opponent king, opponent queen.
OWN_K, OWN_Q, OPP_K, OPP_Q = 1, 2, 4, 8
_CASTLE_WHITE = {"K": OWN_K, "Q": OWN_Q, "k": OPP_K, "q": OPP_Q}
_CASTLE_BLACK = {"k": OWN_K, "q": OWN_Q, "K": OPP_K, "Q": OPP_Q}

# Lichess' own conversion from centipawns to expected score.
_WIN_SLOPE = 0.00368208


def flip_square(sq: int) -> int:
    return sq ^ 56


def encode_fen(fen: str) -> tuple[np.ndarray, int, int]:
    """Return (board[64] uint8, castling bits, ep file + 1 or 0) from the mover's view."""
    fields = fen.split()
    placement, side, castling, ep = fields[0], fields[1], fields[2], fields[3]
    white = side == "w"
    table = _CODES if white else _SWAPPED
    squares = [0] * 64
    for i, row in enumerate(placement.split("/")):
        rank = 7 - i if white else i
        file = 0
        for ch in row:
            if ch.isdigit():
                file += int(ch)
            else:
                squares[rank * 8 + file] = table[ch]
                file += 1
    flags = 0
    if castling != "-":
        mapping = _CASTLE_WHITE if white else _CASTLE_BLACK
        for ch in castling:
            flags |= mapping[ch]
    ep_file = 0 if ep == "-" else "abcdefgh".index(ep[0]) + 1
    return np.array(squares, dtype=np.uint8), flags, ep_file


def move_index(frm: int, to: int) -> int:
    """Policy class of a move in mover's coordinates. Promotions are not distinguished."""
    return frm * 64 + to


def uci_to_index(uci: str, white_to_move: bool, board: np.ndarray) -> int:
    """Policy class for a UCI move written in real-board coordinates.

    Castling written as king-takes-own-rook is mapped to the king's two-square step.
    """
    frm = "abcdefgh".index(uci[0]) + 8 * (int(uci[1]) - 1)
    to = "abcdefgh".index(uci[2]) + 8 * (int(uci[3]) - 1)
    if not white_to_move:
        frm, to = flip_square(frm), flip_square(to)
    if board[frm] == 6 and board[to] == 4:
        to = frm + 2 if to > frm else frm - 2
    return move_index(frm, to)


def index_to_uci(index: int, white_to_move: bool) -> str:
    """Inverse of `uci_to_index` without a promotion suffix."""
    frm, to = divmod(index, 64)
    if not white_to_move:
        frm, to = flip_square(frm), flip_square(to)
    return square_name(frm) + square_name(to)


def win_probability(cp: int | None, mate: int | None, white_to_move: bool) -> float:
    """Expected score for the side to move from a white-perspective engine evaluation."""
    if mate is not None:
        score = 1.0 if mate > 0 else 0.0
        return score if white_to_move else 1.0 - score
    assert cp is not None
    value = 1.0 / (1.0 + math.exp(-_WIN_SLOPE * cp))
    return value if white_to_move else 1.0 - value


def position_key(fen: str) -> int:
    """Stable 64-bit id of pieces, side to move and castling (en passant is ignored)."""
    text = " ".join(fen.split()[:3])
    return int.from_bytes(hashlib.blake2b(text.encode(), digest_size=8).digest(), "little")
