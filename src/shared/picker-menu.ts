// The menu of the selector de tipos as pure data: its entries in order
// (Todos, the tipos de archivo, «Más tipos…», Excluir, Recientes and
// Personalizada…), what each choice does to the selection, and the arrows.
// Pure: no DOM; editor/type-picker.ts draws it. Rules: "Menú del selector" in
// docs/superpowers/specs/2026-12-10-ui-nativa-busqueda-design.md.
import { isFilterActive, MENU_VISIBLE_TYPES, MINIFIED_GLOB, type MenuType, type TypeSelection } from './type-filter.ts'

/** One line of the menu. `key` is stable between redraws (to keep the hot entry). */
export type PickerEntry =
  | { kind: 'all'; key: string; checked: boolean }
  | { kind: 'type'; key: string; row: MenuType }
  /** «Más tipos…»: `hidden` types are not shown until it is chosen. */
  | { kind: 'more'; key: string; hidden: number }
  | { kind: 'minified'; key: string; checked: boolean; glob: string }
  | { kind: 'recent'; key: string; text: string; checked: boolean }
  /** «Personalizada…»: the field inside the menu. */
  | { kind: 'custom'; key: string }
  | { kind: 'label'; key: string; text: string }
  | { kind: 'sep'; key: string }

/** Entries the arrows stop on (labels and separators are skipped). */
export const isActionable = (e: PickerEntry) => e.kind !== 'label' && e.kind !== 'sep'

export function pickerEntries(args: {
  /** menuTypes(...) of type-filter.ts. */
  types: readonly MenuType[]
  /** «Más tipos…» was chosen: every type shows. */
  showAll: boolean
  selection: TypeSelection
  /** Recents of Personalizada, newest first. */
  recents: readonly string[]
}): PickerEntry[] {
  const { types, showAll, selection, recents } = args
  let n = 0
  const sep = (): PickerEntry => ({ kind: 'sep', key: `sep${n++}` })
  const label = (text: string): PickerEntry => ({ kind: 'label', key: `label:${text}`, text })

  const entries: PickerEntry[] = [{ kind: 'all', key: 'all', checked: !isFilterActive(selection) }]
  if (types.length) {
    const shown = showAll ? types : types.filter((t, i) => i < MENU_VISIBLE_TYPES || t.checked)
    entries.push(sep(), label('Tipos de archivo'))
    for (const t of shown) entries.push({ kind: 'type', key: `type:${t.type.id}`, row: t })
    const hidden = types.length - shown.length
    if (hidden > 0) entries.push({ kind: 'more', key: 'more', hidden })
  }
  entries.push(sep(), label('Excluir'), { kind: 'minified', key: 'minified', checked: selection.excludeMinified, glob: MINIFIED_GLOB })
  if (recents.length) {
    entries.push(sep(), label('Recientes'))
    const custom = selection.custom.trim()
    for (const text of recents) entries.push({ kind: 'recent', key: `recent:${text}`, text, checked: text === custom })
  }
  entries.push(sep(), { kind: 'custom', key: 'custom' })
  return entries
}

/** Checks a type (at the end, so the button shows the first one checked) or unchecks it. */
export function toggleType(selection: TypeSelection, id: string): TypeSelection {
  const types = selection.types.includes(id) ? selection.types.filter((t) => t !== id) : [...selection.types, id]
  return { ...selection, types }
}

/** «Todos los archivos»: no types and no Personalizada; «Excluir minificados» stays as it is. */
export function clearFilter(selection: TypeSelection): TypeSelection {
  return { ...selection, types: [], custom: '' }
}

export function toggleMinified(selection: TypeSelection): TypeSelection {
  return { ...selection, excludeMinified: !selection.excludeMinified }
}

/** A recent becomes Personalizada; the one already active is cleared. */
export function pickRecent(selection: TypeSelection, text: string): TypeSelection {
  return { ...selection, custom: selection.custom.trim() === text ? '' : text }
}

/** The next actionable entry from `from` (-1: none yet) going `step`, wrapping around; -1 when there is none. */
export function moveHot(entries: readonly PickerEntry[], from: number, step: 1 | -1): number {
  const count = entries.length
  if (!count) return -1
  let i = from < 0 ? (step === 1 ? -1 : count) : from
  for (let tries = 0; tries < count; tries++) {
    i = (i + step + count) % count
    if (isActionable(entries[i])) return i
  }
  return -1
}
