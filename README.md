# castle of glass

A small chess transformer that plays with no search, and a 3D browser app where you play it and watch it think: its attention over the squares, its candidate moves as arrows, and its win probability.

<p align="center"><img src="docs/identity/v2/reel.svg" alt="castle of glass identity reel" width="100%"></p>

Identity reel, also as [MP4](docs/identity/v2/reel.mp4). The first cut is kept in [docs/identity](docs/identity).

The name: a castle is the rook, and the model is glass because you can see inside it.

Everything here is written from scratch: the chess rules engine, the data pipeline, the model, the training loop, the evaluation and the web app. Training runs on one Mac.

![castle of glass: the board with candidate arrows, win probability tube and glass panels](docs/img/main-desktop.png)

![attention glow, move list and captured pieces mid-game](docs/img/play-desktop.png)

The screenshots use a placeholder model with random weights, so the arrows and percentages in them carry no meaning. Results from a trained model are pending.

## How it works

```
Lichess evals (CC0) --prep--> shards --train--> final.pt --export--> model.onnx --> browser
Lichess puzzles (CC0) --prep--> 10,000 puzzle sample --eval--> puzzle accuracy
```

- **Searchless.** One forward pass per move. The model never looks ahead; it reads the board and outputs a probability for every from-square and to-square pair (4,096 classes), plus the expected score for the side to move.
- **Input.** 64 square tokens. The board is always shown from the side to move (flipped and color-swapped for Black), with castling rights and the en passant file added to every token.
- **Network.** A pre-norm transformer encoder, 6 layers, 8 heads, width 128: 1,039,617 parameters (a test pins the count). The policy logit for a move is the dot product of a "from" projection and a "to" projection of the final square tokens plus a learned 64 x 64 bias. Promotions are always to a queen.
- **Targets.** For each position in the Lichess evaluation database: the engine's best move (policy) and the engine's score converted to the mover's expected score with Lichess' centipawn-to-win formula (value). Positions are the data; no games are replayed.
- **Why 1M parameters.** Chosen from measured throughput on the target machine (see Training budget), at the low end of a 1M to 3M range.

## Quick start

Requirements: Python 3.12 with [uv](https://docs.astral.sh/uv/), Node 20, and a Mac with Apple silicon (training uses MPS; CPU works but is slow).

```
uv sync
uv run pytest                      # unit tests, including perft for the chess core
uv run castle prep --out data/mini --positions 200000 --puzzles 500
uv run castle train --data data/mini --run runs/mini --budget-minutes 5
uv run castle eval --data data/mini --run runs/mini
uv run castle export --run runs/mini --out web/public/model.onnx
cd web && npm ci && npm run dev    # open the printed address
```

That miniature run is only a plumbing check. Without `web/public/model.onnx` the app says "No trained model yet" and lets you move both sides.

Play in the terminal instead with `uv run castle play --run runs/mini`.

## Full pipeline

```
BUDGET_HOURS=10 scripts/run_full.sh
```

It measures training throughput for about a minute, sizes the dataset and training time to fit the budget, prints the plan, then runs prep, train, eval and export. It writes `runs/full/results.json`, `runs/full/train.log` and `runs/full/model.onnx`. It is safe to resume: run the same command again and it reuses the saved plan, skips finished prep and continues from the last checkpoint. `NAME`, `PROBE_SECONDS`, `MAX_POSITIONS` and `DRY_RUN=1` are documented at the top of the script.

### Training budget

On the development machine (Apple M4, 10 cores, 24 GB, PyTorch on MPS, other jobs running at the same time) I measured roughly 1,200 to 1,700 positions per second for the default network at batch size 1,024. At about 1,700 per second the default 10 hour budget covers around 58 million positions seen (the plan printed by a dry run was 57.8 million, about two passes over a 28.9 million position dataset). Throughput varies with whatever else is running, which is why the script measures it each time.

## Data

- **Training data:** the [Lichess evaluation database](https://database.lichess.org/#evals) (CC0): one position per line with deep engine evaluations in White's perspective. `castle prep` streams the compressed file over HTTP and stops after the number of positions requested; the 22 GB file is never downloaded whole. Castling in these lines is written king-takes-rook and is mapped to the king's two-square step.
- **How positions are sampled, and the bias.** The positions are taken from the start of the file, in file order. The file is not ordered by game or by ply, but it is not documented as a random sample of anything either. In the first 300,000 lines I inspected, about 18% of positions had 7 or fewer pieces, which is more endgame-heavy than positions from typical games, so a model trained on a prefix may be relatively stronger in endgames than its middlegame play suggests. Every prep run records the piece-count histogram of what it streamed in `data/<name>/meta.json`. The validation split is a hash of the position (about 1%), so no position can appear in both splits.
- **En passant** appears in the data only when a legal capture exists (checked on a sample); the chess core prints FENs the same way so inputs match.
- **Puzzle benchmark:** a fixed-seed sample of 10,000 puzzles from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). A puzzle counts as solved only if the model plays the whole solution line for its side; any move that gives checkmate also counts. Every position where the solver must move in the sampled puzzles is removed from the training data.

## Evaluation

`castle eval` writes `results.json` with puzzle accuracy over the sample, top-1 and top-3 agreement with the engine's best move on held-out positions (before legality filtering), value error and the losses. Puzzle sets differ between projects, so do not compare these numbers with other projects' numbers.

## The web app

`web/` is Vite, React, TypeScript, react-three-fiber and onnxruntime-web. Everything runs in your browser.

- 3D glass board and pieces: click or drag to move, orbit with the mouse.
- Arrows for the top candidate moves, thickness by probability.
- Attention heatmap: hover a square, choose a layer and a head (or the mean of heads), and see which squares that square's token attends to.
- Glass panels over a dark stage: overlay switches, layer and head picker, a win-probability tube beside the board, move list and captured pieces. Under 820 px wide the panels become a bottom sheet. Add `?moves=e2e4,e7e5` to the address to open a position.

The TypeScript position encoder is tested against golden vectors produced by the Python encoder. Regenerate them with `uv run python scripts/gen_fixtures.py` if the encoding changes. `node web/scripts/shots.mjs` takes Playwright screenshots of a built app.

## Results

Pending. The full training run has not been done, so there are no strength, accuracy or speed numbers to report yet. This section will be filled in from `runs/full/results.json`.

## Honest limits

- A searchless 1M-parameter model will make tactical mistakes that any search engine would not. It is a model to look inside, not a strong player.
- The policy is trained on one best move per position, so it cannot express "several moves are equally good" except through the value of its probabilities.
- Under-promotions are never played. A puzzle whose solution needs one is solved only if the queen promotion also mates.
- The evaluation database stores engine scores for positions, not game outcomes, so the value head learns engine opinion, not results.
- The training prefix may be biased toward endgames (see Data).
- Training and the browser demo were developed on a single machine; nothing here has been tested on Windows or Linux GPUs, though CI runs the Python and web tests on Linux.

## Development

- Python: `uv run ruff check . && uv run ruff format --check . && uv run pytest`
- Web: `cd web && npm run lint && npm test && npm run build`
- CI runs both on every push and pull request.

Layout: `src/castle/` (chess core, encoding, data, puzzles, model, train, evaluate, engine, export, CLI), `tests/`, `scripts/`, `web/`.

## License

MIT, see `LICENSE`.
