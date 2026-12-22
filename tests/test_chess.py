import pytest

from castle.chess import (
    START_FEN,
    Board,
    move_uci,
    parse_square,
    perft,
    square_name,
)

# Public reference node counts (chessprogramming.org perft results).
PERFT = [
    ("startpos", START_FEN, [20, 400, 8902, 197281]),
    (
        "kiwipete",
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
        [48, 2039, 97862],
    ),
    ("position3", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]),
    (
        "position4",
        "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
        [6, 264, 9467],
    ),
    (
        "position5",
        "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
        [44, 1486, 62379],
    ),
    (
        "position6",
        "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
        [46, 2079, 89890],
    ),
]


@pytest.mark.parametrize("name,fen,counts", PERFT, ids=[p[0] for p in PERFT])
def test_perft(name, fen, counts):
    board = Board(fen)
    for depth, expected in enumerate(counts, start=1):
        assert perft(board, depth) == expected
    assert board.fen() == Board(fen).fen()


def test_fen_round_trip():
    for _, fen, _ in PERFT:
        assert Board(fen).fen() == fen


def test_squares():
    assert parse_square("a1") == 0 and parse_square("h8") == 63
    assert square_name(parse_square("e4")) == "e4"
    with pytest.raises(ValueError):
        parse_square("i9")


def test_en_passant_capture_and_undo():
    b = Board("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 3")
    assert "e5d6" in [move_uci(m) for m in b.legal_moves()]
    before = b.fen()
    b.push_uci("e5d6")
    assert b.fen() == "4k3/8/3P4/8/8/8/8/4K3 b - - 0 3"
    b.pop()
    assert b.fen() == before


def test_ep_square_is_printed_only_when_a_capture_is_legal():
    b = Board()
    b.push_uci("e2e4")
    assert b.fen().split()[3] == "-"
    b = Board("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1")
    b.push_uci("d7d5")
    assert b.fen().split()[3] == "d6"
    b.push_uci("e5e6")
    assert b.fen().split()[3] == "-"
    # the capture would expose the king, so no square is printed
    pinned = Board("8/8/8/KPp4r/8/8/8/4k3 w - c6 0 1")
    assert pinned.fen().split()[3] == "-"


def test_castling_moves_rook_and_clears_rights():
    b = Board("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
    b.push_uci("e1g1")
    assert b.fen() == "r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1"
    b.push_uci("e8c8")
    assert b.fen() == "2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2"


def test_castling_blocked_by_attack_and_check():
    through = Board("4k3/8/8/8/8/5r2/8/R3K2R w KQ - 0 1")
    moves = [move_uci(m) for m in through.legal_moves()]
    assert "e1g1" not in moves and "e1c1" in moves
    in_check = Board("4k3/8/8/8/8/4r3/8/R3K2R w KQ - 0 1")
    moves = [move_uci(m) for m in in_check.legal_moves()]
    assert "e1g1" not in moves and "e1c1" not in moves


def test_rook_capture_removes_castling_right():
    b = Board("r3k2r/8/8/8/8/8/6B1/R3K2R w KQkq - 0 1")
    b.push_uci("g2a8")
    assert b.fen().split()[2] == "KQk"


def test_king_takes_rook_notation_maps_to_castling():
    b = Board("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
    assert move_uci(b.parse_uci("e1h1")) == "e1g1"
    assert move_uci(b.parse_uci("e1a1")) == "e1c1"


def test_promotion_and_undo():
    b = Board("7k/P7/8/8/8/8/8/K7 w - - 0 1")
    promos = sorted(move_uci(m) for m in b.legal_moves() if len(move_uci(m)) == 5)
    assert promos == ["a7a8b", "a7a8n", "a7a8q", "a7a8r"]
    before = b.fen()
    b.push_uci("a7a8q")
    assert b.fen().startswith("Q6k/8")
    b.pop()
    assert b.fen() == before


def test_illegal_move_rejected():
    with pytest.raises(ValueError):
        Board().push_uci("e2e5")


def test_pinned_piece_cannot_move():
    b = Board("4k3/4r3/8/8/8/8/4N3/4K3 w - - 0 1")
    assert not [m for m in b.legal_moves() if move_uci(m).startswith("e2")]


def test_checkmate_and_stalemate():
    fools = Board()
    for mv in ("f2f3", "e7e5", "g2g4", "d8h4"):
        fools.push_uci(mv)
    assert fools.is_checkmate() and fools.in_check() and fools.is_game_over()
    stale = Board("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
    assert stale.is_stalemate() and not stale.in_check()


def test_insufficient_material():
    assert Board("8/8/4k3/8/8/3K4/8/8 w - - 0 1").insufficient_material()
    assert Board("8/8/4k3/8/8/3KB3/8/8 w - - 0 1").insufficient_material()
    assert not Board("8/8/4k3/8/8/3KP3/8/8 w - - 0 1").insufficient_material()
    assert not Board("8/8/4k3/8/8/2NKN3/8/8 w - - 0 1").insufficient_material()


def test_bad_fen_rejected():
    for bad in ("", "8/8/8 w - -", "k7/8/8/8/8/8/8/8 w - - 0 1"):
        with pytest.raises(ValueError):
            Board(bad)


def test_random_playouts_unwind_exactly():
    import random

    rng = random.Random(7)
    for _ in range(20):
        b = Board()
        seen = [b.fen()]
        for _ in range(80):
            moves = b.legal_moves()
            if not moves:
                break
            b.push(rng.choice(moves))
            seen.append(b.fen())
        while len(seen) > 1:
            seen.pop()
            b.pop()
            assert b.fen() == seen[-1]
