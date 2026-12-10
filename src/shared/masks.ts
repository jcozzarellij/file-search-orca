// The máscara de archivos as pure text logic: the field's text -> globs, the
// recents list and the dropdown's entries. No DOM, no node:*: the tab uses it.

/** Most recent máscaras kept. */
export const MAX_RECENT_MASKS = 10

/** Frequent máscaras always offered in the dropdown, after the recents. */
export const COMMON_MASKS: readonly string[] = ['*.py', '*.html', '*.js, *.ts', '*.css', '*.md', '*.json', '!*.min.js']

/** The field's text as globs: split on commas, spaces trimmed, `!` kept. Null when there is none. */
export function parseMask(text: string): string[] | null {
  const globs = text
    .split(',')
    .map((g) => g.trim())
    .map((g) => (g.startsWith('!') ? '!' + g.slice(1).trim() : g))
    .filter((g) => g !== '' && g !== '!')
  return globs.length ? globs : null
}

/** The globs a search uses: none (every file) when the checkbox is off. */
export function effectiveMask(mask: { enabled: boolean; text: string }): string[] | null {
  return mask.enabled ? parseMask(mask.text) : null
}

/** The recents with `text` first, no duplicates, at most MAX_RECENT_MASKS. */
export function rememberMask(recents: readonly string[], text: string): string[] {
  const t = text.trim()
  if (!parseMask(t)) return [...recents]
  return [t, ...recents.filter((r) => r !== t)].slice(0, MAX_RECENT_MASKS)
}

/** The dropdown's entries: the recents, then the common máscaras not already there. */
export function dropdownMasks(recents: readonly string[]): string[] {
  return [...recents, ...COMMON_MASKS.filter((m) => !recents.includes(m))]
}
