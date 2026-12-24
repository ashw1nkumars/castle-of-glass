# Identity reel

`reel.svg` is the motion identity of castle of glass: 10 scenes in 27.8 seconds, looping. It is drawn
in code (SVG and CSS, no video, no script), so GitHub plays it inline. `reel.mp4` is the same reel
at 2560x1440 and 30 fps for sharing, and `poster.png` is its closing frame. With reduced motion
turned on, the SVG shows the closing frame as a still.

Scenes:
1. Castling: a glass back rank with a king on e1 and a rook on h1; the king goes to g1, the rook to f1, and the notation `O-O` types in and grows into the mark.
2. A glass board with candidate-move arrows (illustrative, no probabilities shown).
3. Attention glow cycling through layers and heads (illustrative pattern).
4. 64 square tokens fold into the board, then 64 x 64 = 4,096 policy classes.
5. `search`, struck through: one forward pass per move.
6. 1,039,617 parameters.
7. A win probability tube with a 50% hairline (illustrative level).
8. The `castle` CLI commands.
9. The spec sheet.
10. The move list: `1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O` (the Italian Game, illustrative, not a model claim) types in, the last move lights in ice and becomes the mark in a glass card with the name, tagline and repo URL.

Every figure in the reel comes from this repository: `README.md` (4,096 classes, 64 tokens, 6 layers,
8 heads, width 128, the CLI commands, the stack), `tests/test_model_train.py` (1,039,617
parameters) and `web/src/tokens.css` (the palette). No results are shown, because results are pending.

Type is Geist Mono (SIL Open Font License 1.1), converted to outlines.
