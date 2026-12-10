// The history of consultas under the consulta field, by keyboard. The plain
// arrows in the field move the selected coincidencia (as in PyCharm), so the
// history opens with Alt+↓; while open it owns the arrows, Enter (searches the
// option, never opens a file) and Esc (closes only the history). Pure: the
// frame (editor/header.ts) draws it and feeds it the field's keys.

export type HistoryMenu = { open: boolean; index: number }

export const closedHistory: HistoryMenu = { open: false, index: -1 }

/** A modifier pressed alone (on its way to Alt+↑) leaves the history as it is. */
const MODIFIERS = new Set(['Alt', 'Shift', 'Control', 'Meta'])

export type HistoryKeyResult = {
  menu: HistoryMenu
  /** The key was used (the caller prevents its default and stops it there). */
  handled: boolean
  /** The consulta chosen with Enter. */
  pick?: string
}

export function historyKey(menu: HistoryMenu, e: { key: string; altKey?: boolean }, items: string[]): HistoryKeyResult {
  if (!menu.open) {
    if (e.altKey && e.key === 'ArrowDown' && items.length) return { menu: { open: true, index: 0 }, handled: true }
    return { menu, handled: false }
  }
  if (MODIFIERS.has(e.key)) return { menu, handled: false }
  const last = items.length - 1
  switch (e.key) {
    case 'ArrowDown':
      if (e.altKey) return { menu, handled: true }
      return { menu: { open: true, index: Math.min(menu.index + 1, last) }, handled: true }
    case 'ArrowUp':
      if (e.altKey) return { menu: closedHistory, handled: true }
      return { menu: { open: true, index: Math.max(menu.index - 1, 0) }, handled: true }
    case 'Enter': {
      const pick = items[menu.index]
      return pick === undefined ? { menu: closedHistory, handled: true } : { menu: closedHistory, handled: true, pick }
    }
    case 'Escape':
      return { menu: closedHistory, handled: true }
    default:
      return { menu: closedHistory, handled: false }
  }
}
