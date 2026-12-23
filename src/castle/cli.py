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

    train = sub.add_parser("train", help="train within a wall-clock budget (resumes if possible)")
    train.add_argument("--data", type=Path, required=True)
    train.add_argument("--run", type=Path, required=True)
    train.add_argument("--budget-minutes", type=float, default=600.0)
    train.add_argument("--batch-size", type=int, default=1024)
    train.add_argument("--lr", type=float, default=1e-3)
    train.add_argument("--device", default="auto")
    train.add_argument("--seed", type=int, default=0)

    bench = sub.add_parser(
        "bench", help="measure training throughput (prints positions per second)"
    )
    bench.add_argument("--seconds", type=float, default=60.0)
    bench.add_argument("--batch-size", type=int, default=1024)
    bench.add_argument("--device", default="auto")

    ev = sub.add_parser("eval", help="puzzle benchmark and validation metrics")
    ev.add_argument("--data", type=Path, required=True)
    ev.add_argument("--run", type=Path, required=True)
    ev.add_argument("--device", default="auto")

    export = sub.add_parser("export", help="export final.pt to ONNX with attention outputs")
    export.add_argument("--run", type=Path, required=True)
    export.add_argument("--out", type=Path, default=Path("web/public/model.onnx"))

    play = sub.add_parser("play", help="play the model in the terminal")
    play.add_argument("--run", type=Path, required=True)
    play.add_argument("--black", action="store_true", help="play black")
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


def _train(args: argparse.Namespace) -> int:
    from castle.model import ModelConfig
    from castle.train import TrainConfig, train

    cfg = TrainConfig(
        data=args.data,
        run=args.run,
        budget_seconds=args.budget_minutes * 60,
        batch_size=args.batch_size,
        lr=args.lr,
        device=args.device,
        seed=args.seed,
    )
    train(cfg, ModelConfig())
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "prep":
        return _prep(args)
    if args.command == "train":
        return _train(args)
    if args.command == "bench":
        from castle.train import measure_throughput

        print(int(measure_throughput(args.seconds, args.batch_size, args.device)))
        return 0
    if args.command == "eval":
        from castle.evaluate import evaluate_run

        evaluate_run(args.run, args.data, args.device)
        return 0
    if args.command == "export":
        from castle.evaluate import load_model
        from castle.export import export_onnx

        path = export_onnx(load_model(args.run / "final.pt"), args.out)
        print(f"wrote {path} ({path.stat().st_size / 1e6:.1f} MB)")
        return 0
    if args.command == "play":
        from castle.play import play

        play(args.run, human_white=not args.black)
        return 0
    parser.print_help()
    return 0
