// Selection and keyboard of the results list: the selected coincidencia, arrows,
// Enter (open), Esc (close the tab), click and double click. Arrows and Enter
// count in the consulta field and the list only; Esc anywhere. Pure: no DOM; the
// frame feeds it key events and row indexes and reacts to its callbacks.

/**
 * Where a key was pressed: the consulta field, the list (or nothing focused),
 * or another control (the máscara field, a button), where only Esc counts.
 */
export type KeyOrigin = 'field' | 'list' | 'other'

export type SelectionKey = {
  key: string
  /** Default 'list'. */
  origin?: KeyOrigin
  ctrlKey?: boolean
  altKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
}

export type SelectionHandlers = {
  /** The selected row changed (-1 = none). */
  onChange: (index: number) => void
  /** Enter or double click on a row. */
  onOpen: (index: number) => void
  /** Esc. */
  onClose: () => void
}

export type Selection = {
  /** New list of `count` rows: selects the first one (none when empty). */
  setCount: (count: number) => void
  /** Selected row, -1 when none. */
  current: () => number
  click: (index: number) => void
  doubleClick: (index: number) => void
  /** True when the key was used (the caller then prevents its default). */
  handleKey: (e: SelectionKey) => boolean
}

export function createSelection(handlers: SelectionHandlers): Selection {
  let count = 0
  let index = -1

  const select = (next: number): void => {
    if (next < 0 || next >= count || next === index) return
    index = next
    handlers.onChange(index)
  }

  return {
    setCount(n) {
      count = n
      index = n > 0 ? 0 : -1
      handlers.onChange(index)
    },
    current: () => index,
    click: select,
    doubleClick(i) {
      if (i < 0 || i >= count) return
      select(i)
      handlers.onOpen(i)
    },
    handleKey(e) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false
      if (e.origin === 'other' && e.key !== 'Escape') return false
      switch (e.key) {
        case 'ArrowDown':
          if (count === 0) return false
          select(Math.min(index + 1, count - 1))
          return true
        case 'ArrowUp':
          if (count === 0) return false
          select(Math.max(index - 1, 0))
          return true
        case 'Enter':
          if (index < 0) return false
          handlers.onOpen(index)
          return true
        case 'Escape':
          handlers.onClose()
          return true
        default:
          return false
      }
    }
  }
}
