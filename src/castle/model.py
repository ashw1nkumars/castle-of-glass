"""The network: a small transformer over the 64 squares with a from-to policy head."""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass

import torch
import torch.nn.functional as F
from torch import nn


@dataclass(frozen=True)
class ModelConfig:
    d_model: int = 128
    n_layers: int = 6
    n_heads: int = 8
    d_ff: int = 384
    d_head_policy: int = 64

    def to_dict(self) -> dict:
        return asdict(self)


class Block(nn.Module):
    def __init__(self, cfg: ModelConfig):
        super().__init__()
        self.n_heads = cfg.n_heads
        self.norm1 = nn.LayerNorm(cfg.d_model)
        self.qkv = nn.Linear(cfg.d_model, 3 * cfg.d_model, bias=False)
        self.proj = nn.Linear(cfg.d_model, cfg.d_model, bias=False)
        self.norm2 = nn.LayerNorm(cfg.d_model)
        self.ff = nn.Sequential(
            nn.Linear(cfg.d_model, cfg.d_ff), nn.GELU(), nn.Linear(cfg.d_ff, cfg.d_model)
        )

    def forward(self, x: torch.Tensor, return_attn: bool = False):
        b, n, d = x.shape
        h = self.n_heads
        q, k, v = self.qkv(self.norm1(x)).view(b, n, 3, h, d // h).unbind(dim=2)
        q, k, v = (t.transpose(1, 2) for t in (q, k, v))
        attn = None
        if return_attn:
            attn = torch.softmax(q @ k.transpose(-2, -1) / math.sqrt(d // h), dim=-1)
            out = attn @ v
        else:
            out = F.scaled_dot_product_attention(q, k, v)
        x = x + self.proj(out.transpose(1, 2).reshape(b, n, d))
        x = x + self.ff(self.norm2(x))
        return (x, attn) if return_attn else x


class ChessNet(nn.Module):
    """Inputs are mover-relative (see `castle.encoding`).

    board: (B, 64) long, codes 0..12. castle: (B,) long, 4 bits. ep: (B,) long, 0..8.
    Returns policy logits (B, 4096) over from*64+to, and a value logit (B,).
    """

    def __init__(self, cfg: ModelConfig | None = None):
        super().__init__()
        self.cfg = cfg or ModelConfig()
        c = self.cfg
        self.piece = nn.Embedding(13, c.d_model)
        self.square = nn.Parameter(torch.randn(64, c.d_model) * 0.02)
        self.castle = nn.Embedding(16, c.d_model)
        self.ep = nn.Embedding(9, c.d_model)
        self.blocks = nn.ModuleList(Block(c) for _ in range(c.n_layers))
        self.norm = nn.LayerNorm(c.d_model)
        self.from_proj = nn.Linear(c.d_model, c.d_head_policy, bias=False)
        self.to_proj = nn.Linear(c.d_model, c.d_head_policy, bias=False)
        self.pair_bias = nn.Parameter(torch.zeros(64, 64))
        self.value = nn.Sequential(
            nn.Linear(c.d_model, c.d_model), nn.GELU(), nn.Linear(c.d_model, 1)
        )

    def embed(self, board, castle, ep) -> torch.Tensor:
        context = self.castle(castle) + self.ep(ep)
        return self.piece(board) + self.square + context.unsqueeze(1)

    def forward(self, board, castle, ep, return_attn: bool = False):
        x = self.embed(board, castle, ep)
        maps = []
        for block in self.blocks:
            if return_attn:
                x, attn = block(x, True)
                maps.append(attn)
            else:
                x = block(x)
        x = self.norm(x)
        scale = 1.0 / math.sqrt(self.cfg.d_head_policy)
        logits = torch.einsum("bfd,btd->bft", self.from_proj(x), self.to_proj(x)) * scale
        policy = (logits + self.pair_bias).flatten(1)
        value = self.value(x.mean(dim=1)).squeeze(-1)
        if return_attn:
            return policy, value, torch.stack(maps, dim=1)  # (B, layers, heads, 64, 64)
        return policy, value


def count_parameters(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters())
