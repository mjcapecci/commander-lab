/** Moves `index` by `delta` within `count` items, wrapping at both ends. */
export function wrapIndex(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}

/** Index of the tab to focus for an arrow, Home or End key, or null for other keys. */
export function tabKeyTarget(key: string, index: number, count: number): number | null {
  if (key === "ArrowRight" || key === "ArrowDown") return wrapIndex(index, 1, count);
  if (key === "ArrowLeft" || key === "ArrowUp") return wrapIndex(index, -1, count);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
