import argparse
from pathlib import Path

from castle import __version__


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="castle", description="Searchless chess transformer.")
    parser.add_argument("--version", action="version", version=f"castle {__version__}")
    sub = parser.add_subparsers(dest="command")

    prep = sub.add_parser("prep", help="stream evaluations into shards and build the puzzle set")
    prep.add_argument("--out", type=Path, required=True, help="output directory, e.g. data/mini")
    prep.add_argument("--positions", type=int, default=200_000, help="positions to keep")
    prep.add_argument("--puzzles", type=int, default=10_000, help="benchmark puzzles to sample")
    prep.add_argument("--seed", type=int, default=0)
    prep.add_argument("--workers", type=int, default=8)
    prep.add_argument("--shard-size", type=int, default=1_000_000)
    prep.add_argument("--eval-source", default=None, help="URL or path of the eval .jsonl.zst")
    prep.add_argument("--puzzle-source", default=None, help="URL or path of the puzzle .csv.zst")
    return parser


def _prep(args: argparse.Namespace) -> int:
    from castle.data import EVAL_URL, prep_positions
    from castle.puzzles import PUZZLE_URL, download, held_out_keys, sample_puzzles, save_puzzles

    args.out.mkdir(parents=True, exist_ok=True)
    puzzle_source = args.puzzle_source or PUZZLE_URL
    if puzzle_source.startswith("http"):
        puzzle_source = str(download(puzzle_source, args.out.parent / "raw" / "puzzles.csv.zst"))
    print(f"sampling {args.puzzles} puzzles (seed {args.seed})")
    puzzles = sample_puzzles(Path(puzzle_source), args.puzzles, args.seed)
    save_puzzles(puzzles, args.out / "puzzles.jsonl")
    held_out = held_out_keys(puzzles)
    print(f"{len(held_out):,} puzzle positions will be excluded from training data")
    prep_positions(
        args.eval_source or EVAL_URL,
        args.out,
        args.positions,
        held_out=held_out,
        shard_size=args.shard_size,
        workers=args.workers,
        log=print,
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "prep":
        return _prep(args)
    parser.print_help()
    return 0
