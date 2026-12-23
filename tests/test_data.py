import json

import numpy as np
import zstandard

from castle.chess import Board
from castle.data import ShardData, encode_chunk, parse_eval_line, prep_positions
from castle.encoding import (
    encode_fen,
    index_to_uci,
    position_key,
    uci_to_index,
    win_probability,
)
from castle.puzzles import (
    Puzzle,
    held_out_keys,
    load_puzzles,
    sample_puzzles,
    save_puzzles,
    solution_keys,
)

START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"
AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3"


def eval_line(fen, move, cp=None, mate=None, depth=30):
    pv = {"line": move + " a7a6"}
    pv["mate" if mate is not None else "cp"] = mate if mate is not None else cp
    shallow = {"pvs": [{"cp": 999, "line": "a2a3"}], "knodes": 1, "depth": 5}
    return json.dumps({"fen": fen, "evals": [shallow, {"pvs": [pv], "knodes": 9, "depth": depth}]})


def test_start_position_encoding():
    board, castle, ep = encode_fen(START)
    assert board[0:8].tolist() == [4, 2, 3, 5, 6, 3, 2, 4]
    assert board[8:16].tolist() == [1] * 8
    assert board[48:56].tolist() == [7] * 8
    assert castle == 15 and ep == 0


def test_black_to_move_is_flipped_and_color_swapped():
    black, castle, ep = encode_fen(AFTER_E4)
    assert black[0:16].tolist() == [4, 2, 3, 5, 6, 3, 2, 4] + [1] * 8
    assert black[48:56].tolist() == [7, 7, 7, 7, 0, 7, 7, 7]
    assert ep == 5 and castle == 15


def test_mirrored_positions_encode_identically():
    # Same position with colors swapped and the board mirrored has the same encoding.
    a = encode_fen("4k3/8/8/8/8/8/4P3/4K2R w K - 0 1")
    b = encode_fen("4k2r/4p3/8/8/8/8/8/4K3 b k - 0 1")
    assert a[0].tolist() == b[0].tolist() and a[1] == b[1]


def test_move_index_round_trip_and_black_flip():
    board, _, _ = encode_fen(AFTER_E4)
    idx = uci_to_index("e7e5", False, board)
    assert divmod(idx, 64) == (12, 28)  # e7 -> e5 seen from black's side is e2 -> e4
    assert index_to_uci(idx, False) == "e7e5"
    w, _, _ = encode_fen(START)
    assert index_to_uci(uci_to_index("g1f3", True, w), True) == "g1f3"


def test_castling_in_chess960_notation_maps_to_king_step():
    board, _, _ = encode_fen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq -")
    assert uci_to_index("e1h1", True, board) == uci_to_index("e1g1", True, board)
    assert uci_to_index("e1a1", True, board) == uci_to_index("e1c1", True, board)


def test_win_probability_is_from_the_movers_view():
    assert win_probability(0, None, True) == 0.5
    assert win_probability(300, None, True) > 0.7
    assert win_probability(300, None, False) < 0.3
    assert win_probability(None, 3, True) == 1.0
    assert win_probability(None, 3, False) == 0.0
    assert win_probability(None, -3, False) == 1.0


def test_mate_sign_is_white_perspective_in_real_lines():
    # Black to move; white (mate > 0) delivers Qh4# for black in this fool's mate line.
    fen = "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq -"
    line = json.dumps({"fen": fen, "evals": [{"pvs": [{"mate": -1, "line": "d8h4"}], "depth": 40}]})
    parsed = parse_eval_line(line)
    assert parsed is not None and parsed[2] == 1.0
    board = Board(fen + " 0 1")
    board.push_uci("d8h4")
    assert board.is_checkmate()


def test_parse_picks_deepest_eval_and_rejects_junk():
    fen, move, value = parse_eval_line(eval_line(START, "e2e4", cp=0, depth=40))
    assert (fen, move, value) == (START, "e2e4", 0.5)
    assert parse_eval_line("not json") is None
    assert parse_eval_line(json.dumps({"fen": START, "evals": []})) is None


def test_position_key_ignores_ep_and_counters():
    assert position_key(AFTER_E4) == position_key(AFTER_E4.replace("e3", "-") + " 0 1")
    assert position_key(START) != position_key(AFTER_E4)


def test_encode_chunk_filters_held_out_and_bad_moves():
    lines = [
        eval_line(START, "e2e4", cp=20).encode(),
        eval_line(AFTER_E4, "e7e5", cp=-10).encode(),
        eval_line(START, "e7e5", cp=0).encode(),  # starts on an empty/opponent square
    ]
    result = encode_chunk(lines, held_out=frozenset({position_key(AFTER_E4)}))
    kept = sum(len(v["policy"]) for v in result.split.values())
    assert kept == 1 and result.skipped_held_out == 1 and result.skipped_bad == 1


def write_zst(path, lines):
    with open(path, "wb") as fh:
        fh.write(zstandard.ZstdCompressor().compress(("\n".join(lines) + "\n").encode()))


def random_fens(n):
    import random

    rng = random.Random(3)
    fens = set()
    while len(fens) < n:
        b = Board()
        for _ in range(rng.randint(4, 40)):
            moves = b.legal_moves()
            if not moves:
                break
            b.push(rng.choice(moves))
        fens.add(" ".join(b.fen().split()[:4]))
    return sorted(fens)


def test_prep_writes_shards_and_validation_split(tmp_path):
    fens = random_fens(400)
    lines = []
    for fen in fens:
        b = Board(fen + " 0 1")
        move = next(iter(b.legal_moves()))
        from castle.chess import move_uci

        lines.append(eval_line(fen, move_uci(move), cp=15))
    src = tmp_path / "evals.jsonl.zst"
    write_zst(src, lines)
    meta = prep_positions(
        str(src), tmp_path / "out", 300, shard_size=100, workers=2, log=lambda m: None
    )
    assert meta["train_positions"] + meta["val_positions"] == 300
    shards = sorted((tmp_path / "out" / "train").glob("shard_*.npz"))
    assert len(shards) == meta["shards"] >= 2
    data = ShardData(tmp_path / "out")
    assert len(data) == meta["train_positions"]
    assert data.arrays["board"].shape[1] == 64 and data.arrays["board"].dtype == np.uint8
    assert data.arrays["policy"].max() < 4096
    assert len(ShardData(tmp_path / "out", "val")) == meta["val_positions"]


def test_puzzle_walk_and_holdout(tmp_path):
    # Scholar's mate: the solver (white) plays Qxf7# after black blunders.
    fen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4"
    puzzle = Puzzle("t1", fen, ("f6g4", "h5f7"))
    board = puzzle.start()
    assert board.turn == 0
    keys = solution_keys(puzzle)
    assert position_key(board.fen()) in keys and len(keys) == 1
    assert held_out_keys([puzzle]) == frozenset(keys)
    save_puzzles([puzzle], tmp_path / "p.jsonl")
    assert load_puzzles(tmp_path / "p.jsonl") == [puzzle]


def test_sample_puzzles_is_deterministic(tmp_path):
    rows = ["PuzzleId,FEN,Moves,Rating"]
    for i in range(50):
        rows.append(f"p{i},{START} 0 1,e2e4 e7e5,1500")
    path = tmp_path / "puzzles.csv.zst"
    write_zst(path, rows)
    a = sample_puzzles(path, 10, seed=1)
    b = sample_puzzles(path, 10, seed=1)
    c = sample_puzzles(path, 10, seed=2)
    assert a == b and a != c and len({p.id for p in a}) == 10
