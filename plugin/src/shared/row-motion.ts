// Which rows of the results tree animate when they appear: the ones not drawn
// before (new results, or a file just expanded), each staggered by its order,
// and no more than ANIMATED_ROWS so a big list never waits on its animation.
// Pure: the frame puts the index in a CSS variable (`--i`, 12 ms each).

/** Most rows that animate in at once (design: "máximo de 20 filas animadas"). */
export const ANIMATED_ROWS = 20

/** The keys in `keys` missing from `before`, with their stagger index (0, 1, …), at most ANIMATED_ROWS. */
export function enteringRows(before: ReadonlySet<string>, keys: readonly string[]): Map<string, number> {
  const entering = new Map<string, number>()
  for (const key of keys) {
    if (entering.size >= ANIMATED_ROWS) break
    if (!before.has(key)) entering.set(key, entering.size)
  }
  return entering
}
