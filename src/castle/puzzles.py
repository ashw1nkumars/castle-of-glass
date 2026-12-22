"""The puzzle benchmark: a fixed-seed sample of the Lichess puzzle database."""

from __future__ import annotations

import csv
import io
import json
import random
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import zstandard

from castle.chess import Board
from castle.encoding import position_key

PUZZLE_URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst"


@dataclass(frozen=True)
class Puzzle:
    id: str
    fen: str  # position before the opponent's first move
    moves: tuple[str, ...]  # UCI: opponent move, then solution moves alternating

    def start(self) -> Board:
        board = Board(self.fen)
        board.push_uci(self.moves[0])
        return board


def download(url: str, dest: Path) -> Path:
    """Fetch a file once; later calls reuse it."""
    dest = Path(dest)
    if dest.exists():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(url) as src, open(tmp, "wb") as out:  # noqa: S310
        while block := src.read(1 << 20):
            out.write(block)
    tmp.rename(dest)
    return dest


def _rows(path: Path):
    with open(path, "rb") as fh:
        text = io.TextIOWrapper(
            zstandard.ZstdDecompressor().stream_reader(fh, read_across_frames=True), "utf-8"
        )
        reader = csv.reader(text)
        next(reader)  # header
        yield from reader


def sample_puzzles(path: Path, n: int, seed: int = 0) -> list[Puzzle]:
    """Uniform fixed-seed sample without loading the whole file in memory."""
    total = sum(1 for _ in _rows(path))
    n = min(n, total)
    wanted = sorted(random.Random(seed).sample(range(total), n))
    picked, cursor = [], 0
    for i, row in enumerate(_rows(path)):
        if cursor < n and i == wanted[cursor]:
            picked.append(Puzzle(row[0], row[1], tuple(row[2].split())))
            cursor += 1
    return picked


def solution_keys(puzzle: Puzzle) -> set[int]:
    """Position keys of every position where the solver must move."""
    board = puzzle.start()
    keys = {position_key(board.fen())}
    for i in range(1, len(puzzle.moves) - 1, 2):
        board.push_uci(puzzle.moves[i])
        board.push_uci(puzzle.moves[i + 1])
        keys.add(position_key(board.fen()))
    return keys


def held_out_keys(puzzles: list[Puzzle]) -> frozenset[int]:
    keys: set[int] = set()
    for p in puzzles:
        keys |= solution_keys(p)
    return frozenset(keys)


def save_puzzles(puzzles: list[Puzzle], path: Path) -> None:
    with open(path, "w") as fh:
        for p in puzzles:
            fh.write(json.dumps({"id": p.id, "fen": p.fen, "moves": list(p.moves)}) + "\n")


def load_puzzles(path: Path) -> list[Puzzle]:
    with open(path) as fh:
        rows = [json.loads(line) for line in fh]
    return [Puzzle(r["id"], r["fen"], tuple(r["moves"])) for r in rows]
