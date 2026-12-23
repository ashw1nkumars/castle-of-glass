import numpy as np
import onnx
import onnxruntime as ort
import torch

from castle.export import export_onnx
from castle.model import ChessNet, ModelConfig

TINY = ModelConfig(d_model=32, n_layers=2, n_heads=4, d_ff=64, d_head_policy=16)


def test_onnx_matches_pytorch_for_any_batch_size(tmp_path):
    torch.manual_seed(0)
    model = ChessNet(TINY).eval()
    path = export_onnx(model, tmp_path / "model.onnx")
    assert not list(tmp_path.glob("*.data"))
    onnx.checker.check_model(onnx.load(path))
    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    assert [o.name for o in session.get_outputs()] == ["policy", "value", "attention"]
    for batch in (1, 5):
        board = torch.randint(0, 13, (batch, 64))
        castle, ep = torch.randint(0, 16, (batch,)), torch.randint(0, 9, (batch,))
        with torch.no_grad():
            policy, value, attn = model(board, castle, ep, return_attn=True)
        out = session.run(
            None, {"board": board.numpy(), "castle": castle.numpy(), "ep": ep.numpy()}
        )
        np.testing.assert_allclose(out[0], policy.numpy(), atol=1e-4)
        np.testing.assert_allclose(out[1], torch.sigmoid(value).numpy(), atol=1e-4)
        np.testing.assert_allclose(out[2], attn.numpy(), atol=1e-4)
        assert out[2].shape == (batch, 2, 4, 64, 64)
