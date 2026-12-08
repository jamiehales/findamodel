import type { Vec2Like } from './types';

export interface PackItem {
  /** Current centre of the model's footprint. */
  centre: Vec2Like;
  /** Half extents of the footprint that must stay on the plate. */
  half: Vec2Like;
  /**
   * Convex outlines that must not overlap another model's, already grown by the gap kept
   * between models, relative to `centre`.
   */
  pieces: Vec2Like[][];
}

interface Placed {
  centre: Vec2Like;
  pieces: Vec2Like[][];
  lower: Vec2Like;
  upper: Vec2Like;
}

/** Bounding box of the pieces, relative to the item's centre. */
function piecesBounds(pieces: Vec2Like[][]): { lower: Vec2Like; upper: Vec2Like } {
  let lower = { x: Infinity, y: Infinity };
  let upper = { x: -Infinity, y: -Infinity };
  for (const piece of pieces) {
    for (const v of piece) {
      lower = { x: Math.min(lower.x, v.x), y: Math.min(lower.y, v.y) };
      upper = { x: Math.max(upper.x, v.x), y: Math.max(upper.y, v.y) };
    }
  }
  return { lower, upper };
}

/** Whether two convex polygons, `b` moved by `offset`, overlap (touching is allowed). */
function convexOverlap(a: Vec2Like[], b: Vec2Like[], offset: Vec2Like): boolean {
  for (const [poly, other, shift] of [
    [a, b, offset],
    [b, a, { x: -offset.x, y: -offset.y }],
  ] as const) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const nx = q.y - p.y;
      const ny = p.x - q.x;
      let minA = Infinity;
      let maxA = -Infinity;
      for (const v of poly) {
        const d = v.x * nx + v.y * ny;
        minA = Math.min(minA, d);
        maxA = Math.max(maxA, d);
      }
      let minB = Infinity;
      let maxB = -Infinity;
      for (const v of other) {
        const d = (v.x - shift.x) * nx + (v.y - shift.y) * ny;
        minB = Math.min(minB, d);
        maxB = Math.max(maxB, d);
      }
      const eps = 1e-9 * Math.hypot(nx, ny);
      if (maxB <= minA + eps || maxA <= minB + eps) return false;
    }
  }
  return true;
}

function fits(
  centre: Vec2Like,
  pieces: Vec2Like[][],
  lower: Vec2Like,
  upper: Vec2Like,
  placed: Placed[],
): boolean {
  for (const other of placed) {
    if (
      centre.x + upper.x <= other.centre.x + other.lower.x ||
      other.centre.x + other.upper.x <= centre.x + lower.x ||
      centre.y + upper.y <= other.centre.y + other.lower.y ||
      other.centre.y + other.upper.y <= centre.y + lower.y
    ) {
      continue;
    }
    const offset = { x: other.centre.x - centre.x, y: other.centre.y - centre.y };
    for (const a of pieces) {
      for (const b of other.pieces) if (convexOverlap(a, b, offset)) return false;
    }
  }
  return true;
}

/** Evenly spaced positions from `from` to `to`, both included, about `step` apart. */
function positions(from: number, to: number, step: number): number[] {
  if (to < from) return [];
  const count = Math.max(1, Math.ceil((to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

/**
 * Footprint centres packing the items onto the plate as close to its centre as they go:
 * largest first, each at the free spot nearest the centre, tried on a grid `step` apart,
 * clear of the `obstacles` where they are. Items keep their current turn. Null for an item
 * that finds no free spot.
 */
export function packAroundCentre(
  items: PackItem[],
  width: number,
  height: number,
  step: number,
  obstacles: PackItem[] = [],
): Array<Vec2Like | null> {
  const bounds = items.map((item) => piecesBounds(item.pieces));
  const area = (i: number) =>
    (bounds[i].upper.x - bounds[i].lower.x) * (bounds[i].upper.y - bounds[i].lower.y);
  const order = items.map((_, i) => i).sort((a, b) => area(b) - area(a));

  const placed: Placed[] = obstacles.map(({ centre, pieces }) => ({
    centre,
    pieces,
    ...piecesBounds(pieces),
  }));
  const targets: Array<Vec2Like | null> = items.map(() => null);
  for (const i of order) {
    const { half, pieces } = items[i];
    const { lower, upper } = bounds[i];
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    for (const x of positions(half.x, width - half.x, step)) {
      for (const y of positions(half.y, height - half.y, step)) {
        candidates.push({ x, y, score: Math.hypot(x - width / 2, y - height / 2) });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    const spot = candidates.find((c) => fits(c, pieces, lower, upper, placed));
    if (!spot) continue;
    targets[i] = { x: spot.x, y: spot.y };
    placed.push({ centre: targets[i]!, pieces, lower, upper });
  }
  return targets;
}
