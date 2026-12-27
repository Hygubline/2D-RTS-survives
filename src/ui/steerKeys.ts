/** Which direction the held keys point to. Uses key codes, so shift and input methods don't matter. */
import type { Point } from '../sim/types';

const ARROWS: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};
const LETTERS: Record<string, Point> = { KeyW: ARROWS.ArrowUp, KeyS: ARROWS.ArrowDown, KeyA: ARROWS.ArrowLeft, KeyD: ARROWS.ArrowRight };

export class SteerKeys {
  private readonly held = new Set<string>();

  has(code: string): boolean {
    return this.held.has(code);
  }

  /** Returns true when the key is a direction. `letters`: W A S D count too. */
  press(code: string, letters: boolean): boolean {
    if (!(code in ARROWS) && !(letters && code in LETTERS)) return false;
    this.held.add(code);
    return true;
  }

  release(code: string): void {
    this.held.delete(code);
  }

  clear(): void {
    this.held.clear();
  }

  /** -1, 0 or 1 on each axis; opposite keys cancel out. */
  direction(): Point {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const d = ARROWS[code] ?? LETTERS[code];
      x += d.x;
      y += d.y;
    }
    return { x: Math.sign(x), y: Math.sign(y) };
  }
}
