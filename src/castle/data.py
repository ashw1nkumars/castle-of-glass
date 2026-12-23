"""Stream the Lichess evaluation database into training shards.

The database is one JSON object per line with a FEN and engine evaluations (white
perspective). We keep the deepest evaluation's first move as the policy target and its
score as a win-probability target, and write fixed-size shards of numpy arrays.
"""

from __future__ import annotations

import io
import json
import multiprocessing as mp
import sys
import urllib.request
from collections import deque
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import zstandard

from castle.encoding import encode_fen, position_key, uci_to_index, win_probability

EVAL_URL = "https://database.lichess.org/lichess_db_eval.jsonl.zst"
VAL_MODULO = 100  # about 1% of positions go to validation, chosen by position hash

_held_out: frozenset[int] = frozenset()


def open_zst(source: str):
    """Open a local path or an http(s) URL as a decompressed binary stream."""
    if source.startswith(("http://", "https://")):
        raw = urllib.request.urlopen(source)  # noqa: S310
    else:
        raw = open(source, "rb")  # noqa: SIM115
    return zstandard.ZstdDecompressor().stream_reader(raw, read_across_frames=True)


def iter_line_chunks(stream, chunk_lines: int = 20000) -> Iterator[list[bytes]]:
    """Yield lists of complete lines read from a binary stream."""
    reader = io.BufferedReader(stream, buffer_size=1 << 22)
    chunk: list[bytes] = []
    for line in reader:
        chunk.append(line)
        if len(chunk) >= chunk_lines:
            yield chunk
            chunk = []
    if chunk:
        yield chunk


def parse_eval_line(line: bytes | str) -> tuple[str, str, float] | None:
    """Return (fen, best move uci, win probability for the mover), or None if unusable."""
    try:
        record = json.loads(line)
        fen = record["fen"]
        best = max(record["evals"], key=lambda e: e["depth"])
        pv = best["pvs"][0]
        move = pv["line"].split()[0]
        white = fen.split()[1] == "w"
        value = win_probability(pv.get("cp"), pv.get("mate"), white)
    except (KeyError, IndexError, ValueError, TypeError, AssertionError):
        return None
    return fen, move, value


@dataclass
class ChunkResult:
    split: dict[str, dict[str, np.ndarray]] = field(default_factory=dict)
    skipped_bad: int = 0
    skipped_held_out: int = 0
    pieces: np.ndarray = field(default_factory=lambda: np.zeros(33, dtype=np.int64))


def _init_worker(held_out: frozenset[int]) -> None:
    global _held_out
    _held_out = held_out


def encode_chunk(lines: list[bytes], held_out: frozenset[int] | None = None) -> ChunkResult:
    held = _held_out if held_out is None else held_out
    rows: dict[str, list] = {"train": [], "val": []}
    result = ChunkResult()
    for line in lines:
        parsed = parse_eval_line(line)
        if parsed is None:
            result.skipped_bad += 1
            continue
        fen, move, value = parsed
        key = position_key(fen)
        if key in held:
            result.skipped_held_out += 1
            continue
        try:
            board, castle, ep = encode_fen(fen)
            policy = uci_to_index(move, fen.split()[1] == "w", board)
        except (KeyError, ValueError, IndexError):
            result.skipped_bad += 1
            continue
        if not 1 <= board[policy // 64] <= 6:  # the move must start on an own piece
            result.skipped_bad += 1
            continue
        split = "val" if key % VAL_MODULO == 0 else "train"
        rows[split].append((board, castle, ep, policy, value))
        if split == "train":
            result.pieces[min(int(np.count_nonzero(board)), 32)] += 1
    for split, items in rows.items():
        if items:
            result.split[split] = {
                "board": np.stack([r[0] for r in items]),
                "castle": np.array([r[1] for r in items], dtype=np.uint8),
                "ep": np.array([r[2] for r in items], dtype=np.uint8),
                "policy": np.array([r[3] for r in items], dtype=np.int16),
                "value": np.array([r[4] for r in items], dtype=np.float16),
            }
    return result


def _concat(parts: list[dict[str, np.ndarray]]) -> dict[str, np.ndarray]:
    return {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}


class _Buffer:
    def __init__(self) -> None:
        self.parts: list[dict[str, np.ndarray]] = []
        self.count = 0

    def add(self, part: dict[str, np.ndarray]) -> None:
        self.parts.append(part)
        self.count += len(part["policy"])

    def take(self, n: int | None = None) -> dict[str, np.ndarray]:
        data = _concat(self.parts)
        n = self.count if n is None else n
        head = {k: v[:n] for k, v in data.items()}
        rest = {k: v[n:] for k, v in data.items()}
        self.parts = [rest] if len(rest["policy"]) else []
        self.count = len(rest["policy"])
        return head


def prep_positions(
    source: str,
    out_dir: Path,
    n_positions: int,
    held_out: frozenset[int] = frozenset(),
    shard_size: int = 1_000_000,
    workers: int = 8,
    log=print,
) -> dict:
    """Stream `source` until `n_positions` positions are kept; write shards under out_dir."""
    out_dir = Path(out_dir)
    (out_dir / "train").mkdir(parents=True, exist_ok=True)
    train, val = _Buffer(), _Buffer()
    shards = 0
    kept = 0
    totals = ChunkResult()
    lines_read = 0

    def absorb(res: ChunkResult) -> None:
        nonlocal shards, kept
        totals.skipped_bad += res.skipped_bad
        totals.skipped_held_out += res.skipped_held_out
        totals.pieces += res.pieces
        for name, buf in (("val", val), ("train", train)):
            if name in res.split and kept < n_positions:
                part = {k: v[: n_positions - kept] for k, v in res.split[name].items()}
                buf.add(part)
                kept += len(part["policy"])
        while train.count >= shard_size:
            np.savez(out_dir / "train" / f"shard_{shards:05d}.npz", **train.take(shard_size))
            shards += 1
            log(f"  wrote shard {shards}, {kept:,} positions kept")

    chunk_lines = max(500, min(20000, n_positions // (workers * 12)))
    ctx = mp.get_context("spawn")
    with ctx.Pool(workers, initializer=_init_worker, initargs=(held_out,)) as pool:
        pending: deque = deque()
        stream = open_zst(source)
        try:
            for chunk in iter_line_chunks(stream, chunk_lines):
                lines_read += len(chunk)
                pending.append(pool.apply_async(encode_chunk, (chunk,)))
                while len(pending) >= workers * 3:
                    absorb(pending.popleft().get())
                if kept >= n_positions:
                    break
            while pending:
                absorb(pending.popleft().get())
        finally:
            stream.close()

    if train.count:
        np.savez(out_dir / "train" / f"shard_{shards:05d}.npz", **train.take())
        shards += 1
    n_val = val.count
    if n_val:
        np.savez(out_dir / "val.npz", **val.take())
    n_train = kept - n_val
    meta = {
        "source": source,
        "lines_read": lines_read,
        "train_positions": n_train,
        "val_positions": n_val,
        "shards": shards,
        "skipped_unusable": totals.skipped_bad,
        "skipped_puzzle_positions": totals.skipped_held_out,
        "streamed_train_piece_count_histogram": totals.pieces.tolist(),
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2))
    print(f"prep done: {n_train:,} train, {n_val:,} val", file=sys.stderr)
    return meta


class ShardData:
    """All shards of a split loaded into memory as flat arrays."""

    def __init__(self, directory: Path, split: str = "train", max_positions: int | None = None):
        directory = Path(directory)
        files = (
            sorted((directory / "train").glob("shard_*.npz"))
            if split == "train"
            else [directory / "val.npz"]
        )
        parts, total = [], 0
        for f in files:
            with np.load(f) as z:
                part = {k: z[k] for k in z.files}
            parts.append(part)
            total += len(part["policy"])
            if max_positions and total >= max_positions:
                break
        merged = _concat(parts)
        if max_positions:
            merged = {k: v[:max_positions] for k, v in merged.items()}
        self.arrays = merged

    def __len__(self) -> int:
        return len(self.arrays["policy"])
