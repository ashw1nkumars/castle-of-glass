"""Play the model in the terminal."""

from __future__ import annotations

from pathlib import Path

from castle.chess import BLACK, Board, move_uci
from castle.engine import best_move, describe, predict
from castle.evaluate import load_model
from castle.train import pick_device

_GLYPH = {1: "P", 2: "N", 3: "B", 4: "R", 5: "Q", 6: "K"}


def render(board: Board) -> str:
    rows = []
    for rank in range(7, -1, -1):
        cells = []
        for file in range(8):
            p = board.sq[rank * 8 + file]
            cells.append("." if not p else _GLYPH[p & 7].lower() if p > 7 else _GLYPH[p & 7])
        rows.append(f"{rank + 1}  " + " ".join(cells))
    return "\n".join(rows) + "\n\n   a b c d e f g h"


def result_text(board: Board) -> str | None:
    if board.is_checkmate():
        return "checkmate, " + ("white" if board.turn == BLACK else "black") + " wins"
    if board.is_stalemate():
        return "stalemate"
    if board.insufficient_material() or board.halfmove >= 100:
        return "draw"
    return None


def play(run: Path, human_white: bool = True, device_name: str = "auto") -> None:
    device = pick_device(device_name)
    model = load_model(Path(run) / "final.pt", device)
    board = Board()
    human = 0 if human_white else 1
    while (outcome := result_text(board)) is None:
        print(render(board) + "\n")
        if board.turn == human:
            text = input("your move (uci, q to quit): ").strip()
            if text == "q":
                return
            try:
                board.push_uci(text)
            except ValueError as err:
                print(err)
            continue
        logits, value = predict(model, [board.fen()], device)
        move = best_move(board, logits[0])
        print(
            f"model plays {move_uci(move)}  (top: {describe(board, logits[0])}, "
            f"its win chance {value[0]:.0%})"
        )
        board.push(move)
    print(render(board))
    print(outcome)
