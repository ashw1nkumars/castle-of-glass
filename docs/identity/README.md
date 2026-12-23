# Identity reel

`reel.svg` is the motion identity of castle of glass: 11 scenes in 25.8 seconds, looping. It is drawn
in code (SVG and CSS, no video, no script), so GitHub plays it inline. `reel.mp4` is the same reel
at 1920x1080 and 30 fps for sharing, and `poster.png` is its closing frame. With reduced motion
turned on, the SVG shows the closing frame as a still.

Scenes:
1. The `O-O` mark types on.
2. The mark on paper and on ink.
3. A glass board with candidate-move arrows (illustrative, no probabilities shown).
4. Attention glow cycling through layers and heads (illustrative pattern).
5. 64 square tokens fold into the board, then 64 x 64 = 4,096 policy classes.
6. `search`, struck through: one forward pass per move.
7. 1,039,617 parameters.
8. A win probability tube with a 50% hairline (illustrative level).
9. The `castle` CLI commands.
10. The spec sheet.
11. The closing lockup.

Every figure in the reel comes from this repository: `README.md` (4,096 classes, 64 tokens, 6 layers,
8 heads, width 128, the CLI commands, the stack), `tests/test_model_train.py` (1,039,617
parameters) and `web/src/tokens.css` (the palette). No results are shown, because results are pending.

Type is Geist Mono (SIL Open Font License 1.1), converted to outlines.
