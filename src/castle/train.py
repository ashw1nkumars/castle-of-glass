"""Training loop with a wall-clock budget, periodic checkpoints and resume."""

from __future__ import annotations

import json
import math
import time
from collections.abc import Iterator
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

from castle.model import ChessNet, ModelConfig, count_parameters


@dataclass
class TrainConfig:
    data: Path
    run: Path
    budget_seconds: float = 600.0
    max_steps: int | None = None  # stops earlier than the budget; used by tests
    batch_size: int = 1024
    lr: float = 1e-3
    weight_decay: float = 0.01
    warmup_steps: int = 200
    value_weight: float = 1.0
    ckpt_every_seconds: float = 600.0
    log_every: int = 100
    seed: int = 0
    device: str = "auto"


def pick_device(name: str) -> torch.device:
    if name != "auto":
        return torch.device(name)
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def shard_files(data: Path) -> list[Path]:
    files = sorted((Path(data) / "train").glob("shard_*.npz"))
    if not files:
        raise FileNotFoundError(f"no shards under {data}/train; run `castle prep` first")
    return files


def iter_batches(
    files: list[Path], batch_size: int, seed: int, epoch: int, start: int = 0
) -> Iterator[tuple[int, dict[str, np.ndarray]]]:
    """Yield (shard position, batch). Shards come in a per-epoch shuffled order."""
    order = np.random.default_rng(seed + epoch).permutation(len(files))
    for pos in range(start, len(files)):
        with np.load(files[order[pos]]) as z:
            shard = {k: z[k] for k in z.files}
        n = len(shard["policy"])
        perm = np.random.default_rng((seed, epoch, pos)).permutation(n)
        for i in range(0, n - batch_size + 1, batch_size):
            idx = perm[i : i + batch_size]
            yield pos, {k: v[idx] for k, v in shard.items()}


def to_device(batch: dict[str, np.ndarray], device: torch.device):
    return (
        torch.from_numpy(batch["board"]).long().to(device),
        torch.from_numpy(batch["castle"]).long().to(device),
        torch.from_numpy(batch["ep"]).long().to(device),
        torch.from_numpy(batch["policy"].astype(np.int64)).to(device),
        torch.from_numpy(batch["value"].astype(np.float32)).to(device),
    )


def losses(model: ChessNet, tensors, value_weight: float = 1.0):
    board, castle, ep, policy, value = tensors
    logits, value_logit = model(board, castle, ep)
    policy_loss = F.cross_entropy(logits, policy)
    value_loss = F.binary_cross_entropy_with_logits(value_logit, value)
    accuracy = (logits.argmax(dim=1) == policy).float().mean()
    return policy_loss + value_weight * value_loss, policy_loss, value_loss, accuracy


def learning_rate(cfg: TrainConfig, step: int, progress: float) -> float:
    warm = min(1.0, (step + 1) / max(1, cfg.warmup_steps))
    return cfg.lr * warm * 0.5 * (1.0 + math.cos(math.pi * min(1.0, progress)))


def save_checkpoint(path: Path, state: dict) -> None:
    tmp = path.with_suffix(".tmp")
    torch.save(state, tmp)
    tmp.replace(path)


def train(cfg: TrainConfig, model_cfg: ModelConfig | None = None, log=print) -> Path:
    """Train until the budget or step limit; returns the path of the final weights."""
    cfg.run.mkdir(parents=True, exist_ok=True)
    log_file = open(cfg.run / "train.log", "a")

    def say(msg: str) -> None:
        line = f"{time.strftime('%H:%M:%S')} {msg}"
        log(line)
        log_file.write(line + "\n")
        log_file.flush()

    torch.manual_seed(cfg.seed)
    device = pick_device(cfg.device)
    ckpt_path = cfg.run / "ckpt.pt"
    state = torch.load(ckpt_path, map_location="cpu") if ckpt_path.exists() else None
    model = ChessNet(ModelConfig(**state["model_cfg"]) if state else model_cfg).to(device)
    opt = torch.optim.AdamW(
        model.parameters(), lr=cfg.lr, weight_decay=cfg.weight_decay, betas=(0.9, 0.95)
    )
    step = epoch = shard_pos = positions = 0
    elapsed = 0.0
    if state:
        model.load_state_dict(state["model"])
        opt.load_state_dict(state["opt"])
        step, epoch, shard_pos = state["step"], state["epoch"], state["shard_pos"]
        positions, elapsed = state["positions"], state["elapsed"]
        say(f"resumed at step {step}, {elapsed:.0f}s of {cfg.budget_seconds:.0f}s used")
    say(f"device {device}, {count_parameters(model):,} parameters, batch {cfg.batch_size}")

    files = shard_files(cfg.data)

    def snapshot() -> dict:
        return {
            "model": model.state_dict(),
            "opt": opt.state_dict(),
            "model_cfg": model.cfg.to_dict(),
            "step": step,
            "epoch": epoch,
            "shard_pos": shard_pos,
            "positions": positions,
            "elapsed": elapsed,
            "train_cfg": {k: str(v) for k, v in asdict(cfg).items()},
        }

    def done() -> bool:
        return elapsed >= cfg.budget_seconds or (
            cfg.max_steps is not None and step >= cfg.max_steps
        )

    window_start, window_positions = time.time(), 0
    last_ckpt = time.time()
    stats = np.zeros(3)
    tick = time.time()
    while not done():
        for pos, batch in iter_batches(files, cfg.batch_size, cfg.seed, epoch, shard_pos):
            shard_pos = pos
            model.train()
            progress = elapsed / cfg.budget_seconds
            if cfg.max_steps:
                progress = max(progress, step / cfg.max_steps)
            for group in opt.param_groups:
                group["lr"] = learning_rate(cfg, step, progress)
            total, p_loss, v_loss, acc = losses(model, to_device(batch, device), cfg.value_weight)
            opt.zero_grad(set_to_none=True)
            total.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            step += 1
            positions += cfg.batch_size
            window_positions += cfg.batch_size
            stats += np.array([p_loss.item(), v_loss.item(), acc.item()])
            now = time.time()
            elapsed += now - tick
            tick = now
            if step % cfg.log_every == 0:
                rate = window_positions / max(1e-9, now - window_start)
                p, v, a = stats / cfg.log_every
                say(
                    f"step {step} loss policy {p:.3f} value {v:.3f} top1 {a:.3f} "
                    f"lr {opt.param_groups[0]['lr']:.2e} {rate:,.0f} pos/s "
                    f"seen {positions:,} elapsed {elapsed:.0f}s"
                )
                stats[:] = 0
                window_start, window_positions = now, 0
            if now - last_ckpt >= cfg.ckpt_every_seconds:
                save_checkpoint(ckpt_path, snapshot())
                last_ckpt = time.time()
                tick = last_ckpt
            if done():
                break
        else:
            epoch, shard_pos = epoch + 1, 0
            say(f"finished epoch {epoch}")
    final = cfg.run / "final.pt"
    torch.save({"model": model.state_dict(), "model_cfg": model.cfg.to_dict()}, final)
    save_checkpoint(ckpt_path, snapshot())
    (cfg.run / "train_summary.json").write_text(
        json.dumps(
            {
                "steps": step,
                "positions_seen": positions,
                "train_seconds": round(elapsed, 1),
                "parameters": count_parameters(model),
                "device": str(device),
            },
            indent=2,
        )
    )
    say(f"done: {step} steps, {positions:,} positions in {elapsed:.0f}s")
    log_file.close()
    return final


def measure_throughput(
    seconds: float,
    batch_size: int = 1024,
    device_name: str = "auto",
    cfg: ModelConfig | None = None,
) -> float:
    """Training positions per second on this machine, from random batches."""
    device = pick_device(device_name)
    model = ChessNet(cfg).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=1e-4)
    g = torch.Generator().manual_seed(0)
    tensors = (
        torch.randint(0, 13, (batch_size, 64), generator=g).to(device),
        torch.randint(0, 16, (batch_size,), generator=g).to(device),
        torch.randint(0, 9, (batch_size,), generator=g).to(device),
        torch.randint(0, 4096, (batch_size,), generator=g).to(device),
        torch.rand(batch_size, generator=g).to(device),
    )

    def sync() -> None:
        if device.type == "mps":
            torch.mps.synchronize()
        elif device.type == "cuda":
            torch.cuda.synchronize()

    for _ in range(3):
        loss = losses(model, tensors)[0]
        opt.zero_grad()
        loss.backward()
        opt.step()
    sync()
    start, steps = time.time(), 0
    while time.time() - start < seconds:
        loss = losses(model, tensors)[0]
        opt.zero_grad()
        loss.backward()
        opt.step()
        steps += 1
    sync()
    return steps * batch_size / (time.time() - start)
