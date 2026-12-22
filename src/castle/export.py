"""Export the network to ONNX with per-layer attention maps as an extra output."""

from __future__ import annotations

from pathlib import Path

import torch
from torch import nn

from castle.model import ChessNet

INPUTS = ["board", "castle", "ep"]
OUTPUTS = ["policy", "value", "attention"]


class _Exported(nn.Module):
    def __init__(self, model: ChessNet):
        super().__init__()
        self.model = model

    def forward(self, board, castle, ep):
        policy, value, attn = self.model(board, castle, ep, return_attn=True)
        return policy, torch.sigmoid(value), attn


def export_onnx(model: ChessNet, path: Path, opset: int = 18) -> Path:
    """Write `path`. Outputs: policy logits (B, 4096), mover win probability (B),
    attention (B, layers, heads, 64, 64). The batch axis is dynamic (1 to 1024).
    """
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    model = model.cpu().eval()
    batch = torch.export.Dim("batch", min=1, max=1024)
    board = torch.zeros(2, 64, dtype=torch.long)
    castle = torch.zeros(2, dtype=torch.long)
    ep = torch.zeros(2, dtype=torch.long)
    program = torch.onnx.export(
        _Exported(model),
        (board, castle, ep),
        input_names=INPUTS,
        output_names=OUTPUTS,
        dynamic_shapes=({0: batch}, {0: batch}, {0: batch}),
        opset_version=opset,
        dynamo=True,
    )
    program.save(str(path), external_data=False)  # one self-contained file for the browser
    return path
