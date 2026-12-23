"""A small chess rules engine: FEN, legal moves, make/unmake, game end detection.

Squares are 0..63 with a1 = 0 and h8 = 63. Pieces are ints: type 1..6 (P N B R Q K),
plus 8 for black. A move is an int: from | to << 6 | promotion_type << 12.
"""

from __future__ import annotations

WHITE, BLACK = 0, 1
PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING = range(1, 7)

START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

_LETTERS = {"p": PAWN, "n": KNIGHT, "b": BISHOP, "r": ROOK, "q": QUEEN, "k": KING}
_SYMBOLS = {v: k for k, v in _LETTERS.items()}

CASTLE_WK, CASTLE_WQ, CASTLE_BK, CASTLE_BQ = 1, 2, 4, 8


def square_name(sq: int) -> str:
    return "abcdefgh"[sq & 7] + str((sq >> 3) + 1)


def parse_square(name: str) -> int:
    if len(name) != 2 or name[0] not in "abcdefgh" or name[1] not in "12345678":
        raise ValueError(f"bad square: {name!r}")
    return ("abcdefgh".index(name[0])) + 8 * (int(name[1]) - 1)


def make_move(frm: int, to: int, promo: int = 0) -> int:
    return frm | (to << 6) | (promo << 12)


def move_from(m: int) -> int:
    return m & 63


def move_to(m: int) -> int:
    return (m >> 6) & 63


def move_promo(m: int) -> int:
    return m >> 12


def move_uci(m: int) -> str:
    s = square_name(m & 63) + square_name((m >> 6) & 63)
    promo = m >> 12
    return s + _SYMBOLS[promo] if promo else s


def _build_tables():
    knight, king = [], []
    rays = []  # rays[sq] = list of (is_diagonal, [squares...])
    for sq in range(64):
        r, f = divmod(sq, 8)
        knight.append(
            [
                (r + dr) * 8 + f + df
                for dr, df in (
                    (1, 2),
                    (2, 1),
                    (-1, 2),
                    (-2, 1),
                    (1, -2),
                    (2, -1),
                    (-1, -2),
                    (-2, -1),
                )
                if 0 <= r + dr < 8 and 0 <= f + df < 8
            ]
        )
        king.append(
            [
                (r + dr) * 8 + f + df
                for dr in (-1, 0, 1)
                for df in (-1, 0, 1)
                if (dr or df) and 0 <= r + dr < 8 and 0 <= f + df < 8
            ]
        )
        sq_rays = []
        for dr, df in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            line = []
            rr, ff = r + dr, f + df
            while 0 <= rr < 8 and 0 <= ff < 8:
                line.append(rr * 8 + ff)
                rr, ff = rr + dr, ff + df
            if line:
                sq_rays.append((dr != 0 and df != 0, line))
        rays.append(sq_rays)
    return knight, king, rays


KNIGHT_TARGETS, KING_TARGETS, RAYS = _build_tables()

# Castling rights that survive a move touching each square.
_CASTLE_KEEP = [15] * 64
for _sq, _lost in ((0, CASTLE_WQ), (7, CASTLE_WK), (56, CASTLE_BQ), (63, CASTLE_BK)):
    _CASTLE_KEEP[_sq] &= ~_lost
_CASTLE_KEEP[4] &= ~(CASTLE_WK | CASTLE_WQ)
_CASTLE_KEEP[60] &= ~(CASTLE_BK | CASTLE_BQ)


class Board:
    def __init__(self, fen: str = START_FEN):
        self.sq = [0] * 64
        self.turn = WHITE
        self.castling = 0
        self.ep = -1
        self.halfmove = 0
        self.fullmove = 1
        self.king = [4, 60]
        self._stack: list[tuple] = []
        self.set_fen(fen)

    # FEN

    def set_fen(self, fen: str) -> None:
        parts = fen.split()
        if len(parts) < 4:
            raise ValueError(f"bad FEN: {fen!r}")
        rows = parts[0].split("/")
        if len(rows) != 8:
            raise ValueError(f"bad FEN board: {parts[0]!r}")
        self.sq = [0] * 64
        kings = [-1, -1]
        for i, row in enumerate(rows):
            rank, file = 7 - i, 0
            for ch in row:
                if ch.isdigit():
                    file += int(ch)
                    continue
                ptype = _LETTERS.get(ch.lower())
                if ptype is None or file > 7:
                    raise ValueError(f"bad FEN board: {parts[0]!r}")
                color = BLACK if ch.islower() else WHITE
                self.sq[rank * 8 + file] = ptype + 8 * color
                if ptype == KING:
                    kings[color] = rank * 8 + file
                file += 1
            if file != 8:
                raise ValueError(f"bad FEN row: {row!r}")
        if kings[0] < 0 or kings[1] < 0:
            raise ValueError("FEN needs a king of each color")
        self.king = kings
        if parts[1] not in ("w", "b"):
            raise ValueError(f"bad side to move: {parts[1]!r}")
        self.turn = WHITE if parts[1] == "w" else BLACK
        flags = {"K": CASTLE_WK, "Q": CASTLE_WQ, "k": CASTLE_BK, "q": CASTLE_BQ}
        self.castling = 0
        if parts[2] != "-":
            for ch in parts[2]:
                self.castling |= flags[ch]
        self.ep = -1 if parts[3] == "-" else parse_square(parts[3])
        self.halfmove = int(parts[4]) if len(parts) > 4 else 0
        self.fullmove = int(parts[5]) if len(parts) > 5 else 1
        self._stack = []

    def fen(self) -> str:
        rows = []
        for rank in range(7, -1, -1):
            row, empty = "", 0
            for file in range(8):
                p = self.sq[rank * 8 + file]
                if not p:
                    empty += 1
                    continue
                if empty:
                    row += str(empty)
                    empty = 0
                ch = _SYMBOLS[p & 7]
                row += ch.upper() if p < 8 else ch
            rows.append(row + (str(empty) if empty else ""))
        castle = "".join(
            c for c, bit in (("K", 1), ("Q", 2), ("k", 4), ("q", 8)) if self.castling & bit
        )
        ep = square_name(self.ep) if self._ep_capture_possible() else "-"
        side = "w" if self.turn == WHITE else "b"
        return f"{'/'.join(rows)} {side} {castle or '-'} {ep} {self.halfmove} {self.fullmove}"

    def _ep_capture_possible(self) -> bool:
        """Like Lichess data, print the en passant square only when a legal capture exists."""
        if self.ep < 0:
            return False
        return any(
            (m >> 6) & 63 == self.ep and self.sq[m & 63] & 7 == PAWN for m in self.legal_moves()
        )

    def copy(self) -> Board:
        return Board(self.fen())

    # attacks

    def attacked(self, target: int, by: int) -> bool:
        sq = self.sq
        off = 8 * by
        f = target & 7
        if by == WHITE:
            if f < 7 and target >= 7 and sq[target - 7] == PAWN:
                return True
            if f > 0 and target >= 9 and sq[target - 9] == PAWN:
                return True
        else:
            if f > 0 and target + 7 < 64 and sq[target + 7] == PAWN + 8:
                return True
            if f < 7 and target + 9 < 64 and sq[target + 9] == PAWN + 8:
                return True
        knight = KNIGHT + off
        for s in KNIGHT_TARGETS[target]:
            if sq[s] == knight:
                return True
        king = KING + off
        for s in KING_TARGETS[target]:
            if sq[s] == king:
                return True
        queen = QUEEN + off
        straight, diagonal = ROOK + off, BISHOP + off
        for is_diag, line in RAYS[target]:
            slider = diagonal if is_diag else straight
            for s in line:
                p = sq[s]
                if p:
                    if p == slider or p == queen:
                        return True
                    break
        return False

    def in_check(self) -> bool:
        return self.attacked(self.king[self.turn], 1 - self.turn)

    # move generation

    def pseudo_moves(self) -> list[int]:
        sq = self.sq
        us = self.turn
        off = 8 * us
        moves: list[int] = []
        add = moves.append
        for frm in range(64):
            p = sq[frm]
            if not p or (p >> 3) != us:
                continue
            t = p & 7
            if t == PAWN:
                self._pawn_moves(frm, us, add)
            elif t == KNIGHT or t == KING:
                table = KNIGHT_TARGETS if t == KNIGHT else KING_TARGETS
                for to in table[frm]:
                    q = sq[to]
                    if not q or (q >> 3) != us:
                        add(frm | (to << 6))
            else:
                for is_diag, line in RAYS[frm]:
                    if t == BISHOP and not is_diag or t == ROOK and is_diag:
                        continue
                    for to in line:
                        q = sq[to]
                        if not q:
                            add(frm | (to << 6))
                            continue
                        if (q >> 3) != us:
                            add(frm | (to << 6))
                        break
        self._castle_moves(us, off, add)
        return moves

    def _pawn_moves(self, frm: int, us: int, add) -> None:
        sq = self.sq
        step = 8 if us == WHITE else -8
        rank = frm >> 3
        start, last = (1, 6) if us == WHITE else (6, 1)
        f = frm & 7

        def emit(to: int) -> None:
            if rank == last:
                for promo in (QUEEN, ROOK, BISHOP, KNIGHT):
                    add(frm | (to << 6) | (promo << 12))
            else:
                add(frm | (to << 6))

        one = frm + step
        if not sq[one]:
            emit(one)
            if rank == start and not sq[one + step]:
                add(frm | ((one + step) << 6))
        for df in (-1, 1):
            if not 0 <= f + df < 8:
                continue
            to = one + df
            q = sq[to]
            if q and (q >> 3) != us:
                emit(to)
            elif to == self.ep and not q:
                add(frm | (to << 6))

    def _castle_moves(self, us: int, off: int, add) -> None:
        if not self.castling:
            return
        sq = self.sq
        them = 1 - us
        base = 0 if us == WHITE else 56
        k_right, q_right = (CASTLE_WK, CASTLE_WQ) if us == WHITE else (CASTLE_BK, CASTLE_BQ)
        if not (self.castling & (k_right | q_right)) or sq[base + 4] != KING + off:
            return
        if self.attacked(base + 4, them):
            return
        if (
            self.castling & k_right
            and sq[base + 7] == ROOK + off
            and not sq[base + 5]
            and not sq[base + 6]
            and not self.attacked(base + 5, them)
        ):
            add((base + 4) | ((base + 6) << 6))
        if (
            self.castling & q_right
            and sq[base] == ROOK + off
            and not sq[base + 1]
            and not sq[base + 2]
            and not sq[base + 3]
            and not self.attacked(base + 3, them)
        ):
            add((base + 4) | ((base + 2) << 6))

    def legal_moves(self) -> list[int]:
        us = self.turn
        them = 1 - us
        legal = []
        for m in self.pseudo_moves():
            self.push(m)
            if not self.attacked(self.king[us], them):
                legal.append(m)
            self.pop()
        return legal

    # make / unmake

    def push(self, m: int) -> None:
        sq = self.sq
        frm, to, promo = m & 63, (m >> 6) & 63, m >> 12
        us = self.turn
        p = sq[frm]
        t = p & 7
        captured = sq[to]
        new_ep = -1
        self._stack.append((m, captured, self.castling, self.ep, self.halfmove, self.fullmove))
        sq[frm] = 0
        if t == PAWN:
            if to == self.ep and not captured and (frm & 7) != (to & 7):
                sq[to - 8 if us == WHITE else to + 8] = 0
            elif abs(to - frm) == 16:
                new_ep = (frm + to) // 2
            sq[to] = promo + 8 * us if promo else p
        else:
            sq[to] = p
            if t == KING:
                self.king[us] = to
                if to - frm == 2:
                    sq[frm + 3], sq[frm + 1] = 0, ROOK + 8 * us
                elif frm - to == 2:
                    sq[frm - 4], sq[frm - 1] = 0, ROOK + 8 * us
        self.ep = new_ep
        self.castling &= _CASTLE_KEEP[frm] & _CASTLE_KEEP[to]
        self.halfmove = 0 if t == PAWN or captured else self.halfmove + 1
        if us == BLACK:
            self.fullmove += 1
        self.turn = 1 - us

    def pop(self) -> None:
        m, captured, castling, ep, halfmove, fullmove = self._stack.pop()
        sq = self.sq
        frm, to, promo = m & 63, (m >> 6) & 63, m >> 12
        us = 1 - self.turn
        self.turn = us
        self.castling, self.ep, self.halfmove, self.fullmove = castling, ep, halfmove, fullmove
        p = sq[to]
        if promo:
            p = PAWN + 8 * us
        sq[frm] = p
        sq[to] = captured
        t = p & 7
        if t == PAWN and to == ep and not captured and (frm & 7) != (to & 7):
            sq[to - 8 if us == WHITE else to + 8] = PAWN + 8 * (1 - us)
        elif t == KING:
            self.king[us] = frm
            if to - frm == 2:
                sq[frm + 3], sq[frm + 1] = ROOK + 8 * us, 0
            elif frm - to == 2:
                sq[frm - 4], sq[frm - 1] = ROOK + 8 * us, 0

    # UCI

    def parse_uci(self, text: str) -> int:
        """Parse a UCI move. Also accepts the king-takes-rook castling notation."""
        if len(text) not in (4, 5):
            raise ValueError(f"bad move: {text!r}")
        frm, to = parse_square(text[:2]), parse_square(text[2:4])
        promo = 0
        if len(text) == 5:
            promo = _LETTERS.get(text[4], 0)
            if promo not in (KNIGHT, BISHOP, ROOK, QUEEN):
                raise ValueError(f"bad promotion: {text!r}")
        p, q = self.sq[frm], self.sq[to]
        if p and (p & 7) == KING and q and (q & 7) == ROOK and (q >> 3) == (p >> 3):
            to = frm + 2 if to > frm else frm - 2
        m = make_move(frm, to, promo)
        if m not in self.legal_moves():
            raise ValueError(f"illegal move {text!r} in {self.fen()}")
        return m

    def push_uci(self, text: str) -> int:
        m = self.parse_uci(text)
        self.push(m)
        return m

    # game state

    def is_checkmate(self) -> bool:
        return self.in_check() and not self.legal_moves()

    def is_stalemate(self) -> bool:
        return not self.in_check() and not self.legal_moves()

    def insufficient_material(self) -> bool:
        minors = []
        for sq, p in enumerate(self.sq):
            t = p & 7
            if t in (PAWN, ROOK, QUEEN):
                return False
            if t in (KNIGHT, BISHOP):
                minors.append((t, p >> 3, (sq // 8 + sq % 8) % 2))
        if len(minors) <= 1:
            return True
        return (
            all(t == BISHOP for t, _, _ in minors)
            and len({sq_color for _, _, sq_color in minors}) == 1
        )

    def is_game_over(self) -> bool:
        return self.halfmove >= 100 or self.insufficient_material() or not self.legal_moves()


def perft(board: Board, depth: int) -> int:
    if depth == 0:
        return 1
    moves = board.legal_moves()
    if depth == 1:
        return len(moves)
    total = 0
    for m in moves:
        board.push(m)
        total += perft(board, depth - 1)
        board.pop()
    return total
