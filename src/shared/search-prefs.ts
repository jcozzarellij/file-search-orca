// What the search tab remembers in orca.storage between searches and sessions:
// the modes Cc, W and .*, the history of recent consultas and the last consulta. Pure over a
// minimal storage interface (orca.storage fits it), used by the tab.

export type PrefsStorage = {
  get: (key: string) => Promise<unknown>
  set: (key: string, value: any) => Promise<unknown>
}

export type Modes = { caseSensitive: boolean; wholeWord: boolean; regex: boolean }
export type Prefs = Modes & { history: string[] }

export const MODES_KEY = 'search.modes'
export const HISTORY_KEY = 'search.history'
export const LAST_QUERY_KEY = 'search.lastQuery'
/** Most recent consultas kept. */
export const HISTORY_LIMIT = 20

async function readHistory(storage: PrefsStorage): Promise<string[]> {
  const raw = await storage.get(HISTORY_KEY)
  return Array.isArray(raw) ? raw.filter((q): q is string => typeof q === 'string' && q.trim() !== '') : []
}

export async function loadPrefs(storage: PrefsStorage): Promise<Prefs> {
  const raw = (await storage.get(MODES_KEY)) as Partial<Record<keyof Modes, unknown>> | null | undefined
  const modes = raw && typeof raw === 'object' ? raw : {}
  return {
    caseSensitive: modes.caseSensitive === true,
    wholeWord: modes.wholeWord === true,
    regex: modes.regex === true,
    history: (await readHistory(storage)).slice(0, HISTORY_LIMIT)
  }
}

export async function saveModes(storage: PrefsStorage, modes: Modes): Promise<void> {
  await storage.set(MODES_KEY, { caseSensitive: modes.caseSensitive, wholeWord: modes.wholeWord, regex: modes.regex })
}

/** Puts a consulta first in the history (blank ones are not kept, repeats move up). */
export async function rememberQuery(storage: PrefsStorage, query: string): Promise<void> {
  if (!query.trim()) return
  const rest = (await readHistory(storage)).filter((q) => q !== query)
  await storage.set(HISTORY_KEY, [query, ...rest].slice(0, HISTORY_LIMIT))
}

/** The consulta in the field, kept as typed (blank included) so a reopened tab starts with it. */
export async function saveLastQuery(storage: PrefsStorage, query: string): Promise<void> {
  await storage.set(LAST_QUERY_KEY, query)
}

export async function loadLastQuery(storage: PrefsStorage): Promise<string> {
  const raw = await storage.get(LAST_QUERY_KEY)
  return typeof raw === 'string' ? raw : ''
}