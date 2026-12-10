// The consulta field of the search tab. Each keystroke feeds the live search,
// which waits briefly and cancels the previous search. Inside the field, after
// the text: the Modos (Aa / ab / .*) in `#modes`, then the selector de tipos
// (editor/type-picker.ts); each calls `live.set(...)` with its part.
import type { LiveSearch } from '../src/shared/live-search.ts'
import { closedHistory, historyKey, type HistoryMenu } from '../src/shared/history-menu.ts'
import { loadPrefs, rememberQuery, saveLastQuery, saveModes, type Modes, type PrefsStorage } from '../src/shared/search-prefs.ts'

export type QueryField = {
  /** Puts a consulta in the field (from the search document) and searches it. */
  setQuery: (text: string) => void
  /** Focus on the field with its text selected, ready for a new consulta. */
  focus: () => void
}

const MODE_BUTTONS: { key: keyof Modes; label: string; title: string }[] = [
  { key: 'caseSensitive', label: 'Aa', title: 'Distinguir mayúsculas' },
  { key: 'wholeWord', label: 'ab', title: 'Palabra completa' },
  { key: 'regex', label: '.*', title: 'Expresión regular' }
]

/**
 * The Aa / ab / .* toggle buttons (Cc, W and regex) in `#modes`, and the history of consultas
 * under the field. Modes and history live in orca.storage, so they outlive the
 * tab and Orca; each change searches again.
 */
export async function modesAndHistory(
  container: HTMLElement,
  input: HTMLInputElement,
  field: QueryField,
  live: LiveSearch,
  storage: PrefsStorage
): Promise<void> {
  const prefs = await loadPrefs(storage).catch(() => null)
  const modes: Modes = {
    caseSensitive: prefs?.caseSensitive ?? false,
    wholeWord: prefs?.wholeWord ?? false,
    regex: prefs?.regex ?? false
  }

  for (const def of MODE_BUTTONS) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'mode'
    button.textContent = def.label
    button.title = def.title
    button.setAttribute('aria-label', def.title)
    const paint = () => button.setAttribute('aria-pressed', String(modes[def.key]))
    paint()
    button.addEventListener('click', () => {
      modes[def.key] = !modes[def.key]
      paint()
      live.set({ [def.key]: modes[def.key] })
      saveModes(storage, modes).catch(() => undefined)
      input.focus()
    })
    container.append(button)
  }
  live.set({ ...modes })

  historyMenu(input, field, storage, prefs?.history ?? [])
}

/**
 * The history of consultas, a small list under the field: Alt+↓ opens it, the
 * arrows move in it, Enter or a click searches the option, Esc closes only it
 * (shared/history-menu.ts). The plain arrows stay with the coincidencias.
 */
function historyMenu(input: HTMLInputElement, field: QueryField, storage: PrefsStorage, initial: string[]): void {
  let items = initial
  let state: HistoryMenu = closedHistory
  const box = document.createElement('div')
  box.className = 'history-menu'
  box.setAttribute('role', 'listbox')
  box.setAttribute('aria-label', 'Historial de consultas')
  box.hidden = true
  input.after(box)
  input.title = 'Alt+↓: historial de consultas'

  const paint = (next: HistoryMenu) => {
    const opening = next.open && !state.open
    state = next
    box.hidden = !state.open
    input.setAttribute('aria-expanded', String(state.open))
    if (!state.open) return
    if (opening) {
      box.replaceChildren(
        ...items.map((q, i) => {
          const option = document.createElement('div')
          option.className = 'history-item'
          option.setAttribute('role', 'option')
          option.dataset.index = String(i)
          option.textContent = q
          return option
        })
      )
    }
    box.querySelectorAll<HTMLElement>('.history-item').forEach((n, i) => {
      n.classList.toggle('selected', i === state.index)
      if (i === state.index) n.scrollIntoView({ block: 'nearest' })
    })
  }
  const pick = (query: string) => {
    paint(closedHistory)
    field.setQuery(query)
    field.focus()
    remember(query)
  }
  const remember = (query: string) => {
    rememberQuery(storage, query)
      .then(() => loadPrefs(storage))
      .then((p) => (items = p.history), () => undefined)
  }

  // Capture: while open, the history's keys must not reach the results (Enter opens, Esc closes the tab).
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.target !== input) return
      const res = historyKey(state, e, items)
      paint(res.menu)
      if (!res.handled) return
      e.preventDefault()
      e.stopPropagation()
      if (res.pick !== undefined) pick(res.pick)
    },
    true
  )
  // mousedown, not click: the field must not lose the focus first (it would close the list).
  box.addEventListener('mousedown', (e) => {
    e.preventDefault()
    const option = (e.target as Element).closest<HTMLElement>('.history-item')
    if (option) pick(items[Number(option.dataset.index)])
  })
  input.addEventListener('blur', () => paint(closedHistory))
  // `change` fires on Enter and when the field loses the focus: partial words typed on the way are not kept.
  input.addEventListener('change', () => remember(input.value))
}

export function queryField(input: HTMLInputElement, live: LiveSearch, storage: PrefsStorage): QueryField {
  const keep = (text: string) => saveLastQuery(storage, text).catch(() => undefined)
  input.addEventListener('input', () => {
    live.set({ query: input.value })
    keep(input.value)
  })
  return {
    setQuery(text) {
      input.value = text
      live.set({ query: text })
      keep(text)
    },
    focus() {
      input.focus()
      input.select()
    }
  }
}