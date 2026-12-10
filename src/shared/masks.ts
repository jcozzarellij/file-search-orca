// The text of «Personalizada…» in the selector de tipos (the old máscara de
// archivos): globs separated by commas, `!` excludes. Its parsing and its
// recents. Pure: no DOM, no node:*.

/** Most recent Personalizada texts kept (the menu's «Recientes»). */
export const MAX_RECENT_MASKS = 5

/** The field's text as globs: split on commas, spaces trimmed, `!` kept. Null when there is none. */
export function parseMask(text: string): string[] | null {
  const globs = text
    .split(',')
    .map((g) => g.trim())
    .map((g) => (g.startsWith('!') ? '!' + g.slice(1).trim() : g))
    .filter((g) => g !== '' && g !== '!')
  return globs.length ? globs : null
}

/** The recents with `text` first, no duplicates, at most MAX_RECENT_MASKS. */
export function rememberMask(recents: readonly string[], text: string): string[] {
  const t = text.trim()
  if (!parseMask(t)) return [...recents]
  return [t, ...recents.filter((r) => r !== t)].slice(0, MAX_RECENT_MASKS)
}
