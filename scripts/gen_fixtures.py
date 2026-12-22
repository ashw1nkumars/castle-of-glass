"""Write golden encodings so the TypeScript encoder can be tested against Python.

Run `uv run python scripts/gen_fixtures.py` after changing `castle.encoding`.
"""

import json
from pathlib import Path

from castle.encoding import encode_fen, uci_to_index

OUT = Path(__file__).resolve().parent.parent / "web" / "src" / "fixtures" / "encoding.json"

FENS = [
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R b Kq - 0 1",
    "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 3",
    "4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 3",
    "7k/P7/8/8/8/8/8/K7 w - - 0 1",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 b - - 0 1",
]
MOVES = [
    (FENS[0], "e2e4"),
    (FENS[1], "e7e5"),
    (FENS[2], "e1g1"),
    (FENS[3], "e8c8"),
    (FENS[3], "e8a8"),
    (FENS[4], "e5d6"),
    (FENS[5], "d4e3"),
    (FENS[6], "a7a8q"),
    (FENS[7], "h5h8"),
]


def build() -> dict:
    positions = []
    for fen in FENS:
        board, castle, ep = encode_fen(fen)
        positions.append({"fen": fen, "board": board.tolist(), "castle": castle, "ep": ep})
    moves = []
    for fen, uci in MOVES:
        board, _, _ = encode_fen(fen)
        index = uci_to_index(uci, fen.split()[1] == "w", board)
        moves.append({"fen": fen, "uci": uci, "index": index})
    return {"positions": positions, "moves": moves}


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(), indent=1) + "\n")
    print(f"wrote {OUT}")
