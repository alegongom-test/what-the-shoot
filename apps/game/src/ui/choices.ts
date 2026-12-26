/** The option `by` places away, or null at the ends. */
export function step<T extends { id: unknown }>(options: readonly T[], id: unknown, by: number): T | null {
  const i = options.findIndex((o) => o.id === id);
  return i < 0 ? (options[0] ?? null) : (options[i + by] ?? null);
}

/** Where to open a list next to what opens it: below, or above if there's more room, always inside the screen. */
export function beside(b: { left: number; right: number; top: number; bottom: number }, w: number, h: number, want: number): Record<string, string> {
  const GAP = 5;
  const EDGE = 8;
  const below = h - b.bottom - GAP - EDGE;
  const above = b.top - GAP - EDGE;
  const down = want <= below || below >= above;
  const width = Math.min(w - 2 * EDGE, Math.max(180, b.right - b.left));
  const left = Math.max(EDGE, Math.min(b.left, w - EDGE - width));
  return {
    left: `${left}px`,
    minWidth: `${width}px`,
    maxWidth: `${w - EDGE - left}px`,
    maxHeight: `${Math.max(90, down ? below : above)}px`,
    ...(down ? { top: `${b.bottom + GAP}px` } : { bottom: `${h - b.top + GAP}px` }),
  };
}
