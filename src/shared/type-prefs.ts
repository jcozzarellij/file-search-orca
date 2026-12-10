// What the selector de tipos remembers in orca.storage: the checked types,
// «Excluir minificados», the «Personalizada…» text and its recents. Global,
// not per workspace (the checked types apply in every workspace, as in
// PyCharm). Also migrates, once, the old máscara de archivos keys (`mask`,
// `maskRecents`). Pure over a minimal storage interface (orca.storage fits it).
import { fileTypeById } from './file-types.ts'
import { MAX_RECENT_MASKS, parseMask, rememberMask } from './masks.ts'
import type { PrefsStorage } from './search-prefs.ts'
import type { TypeSelection } from './type-filter.ts'

export type TypePrefsStorage = PrefsStorage & { delete: (key: string) => Promise<unknown> }

/** The selection plus the «Recientes» of Personalizada (newest first, at most MAX_RECENT_MASKS). */
export type TypePrefs = TypeSelection & { recents: string[] }

export const TYPES_KEY = 'search.types'
export const CUSTOM_RECENTS_KEY = 'search.customRecents'
/** Keys of the old máscara de archivos (editor/mask.ts): `{ enabled, text }` and `string[]`. */
export const OLD_MASK_KEY = 'mask'
export const OLD_MASK_RECENTS_KEY = 'maskRecents'

const strings = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : [])

function readSelection(raw: unknown): TypeSelection | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<Record<keyof TypeSelection, unknown>>
  return {
    types: [...new Set(strings(r.types).filter((id) => fileTypeById(id) !== null))],
    excludeMinified: r.excludeMinified !== false,
    custom: typeof r.custom === 'string' ? r.custom : ''
  }
}

function readRecents(raw: unknown): string[] {
  return strings(raw).filter((t) => parseMask(t) !== null).slice(0, MAX_RECENT_MASKS)
}

/**
 * The old máscara, once: if it was on, its text becomes Personalizada (unless
 * a selection is already stored); if off, its text only joins the recents.
 * Its recents carry over. Then the old keys are deleted.
 */
async function migrate(storage: TypePrefsStorage): Promise<void> {
  const [oldMask, oldRecents] = await Promise.all([storage.get(OLD_MASK_KEY), storage.get(OLD_MASK_RECENTS_KEY)])
  if (oldMask == null && oldRecents == null) return
  const mask = oldMask && typeof oldMask === 'object' ? (oldMask as { enabled?: unknown; text?: unknown }) : {}
  const text = typeof mask.text === 'string' ? mask.text.trim() : ''
  const stored = readSelection(await storage.get(TYPES_KEY))
  let recents = readRecents(await storage.get(CUSTOM_RECENTS_KEY))
  for (const r of [...strings(oldRecents)].reverse()) recents = rememberMask(recents, r)
  if (mask.enabled === true && parseMask(text)) {
    if (!stored) await storage.set(TYPES_KEY, { types: [], excludeMinified: true, custom: text })
  } else {
    recents = rememberMask(recents, text)
  }
  await storage.set(CUSTOM_RECENTS_KEY, recents)
  await storage.delete(OLD_MASK_KEY)
  await storage.delete(OLD_MASK_RECENTS_KEY)
}

/** The stored preferences (defaults: no types, minified files excluded, no Personalizada); migrates the old keys first. */
export async function loadTypePrefs(storage: TypePrefsStorage): Promise<TypePrefs> {
  await migrate(storage)
  const selection = readSelection(await storage.get(TYPES_KEY)) ?? { types: [], excludeMinified: true, custom: '' }
  return { ...selection, recents: readRecents(await storage.get(CUSTOM_RECENTS_KEY)) }
}

/** Stores the selection as it is now (call on every change). */
export async function saveTypeSelection(storage: PrefsStorage, selection: TypeSelection): Promise<void> {
  await storage.set(TYPES_KEY, { types: [...selection.types], excludeMinified: selection.excludeMinified, custom: selection.custom })
}

/** Puts a Personalizada text first in the recents (when the user is done typing it); answers the new recents. */
export async function rememberCustom(storage: PrefsStorage, text: string): Promise<string[]> {
  const recents = rememberMask(readRecents(await storage.get(CUSTOM_RECENTS_KEY)), text)
  await storage.set(CUSTOM_RECENTS_KEY, recents)
  return recents
}
