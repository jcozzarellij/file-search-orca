// The header zone of the search tab: the consulta field. Each keystroke feeds
// the live search, which waits briefly and cancels the previous search. The
// mode buttons (Cc, W, .*, #6) go in `#modes` beside the field and the
// máscara de archivos (#7) in `#mask`; each calls `live.set(...)` with its part.
import type { LiveSearch } from '../src/shared/live-search.ts'
import { loadPrefs, rememberQuery, saveModes, type Modes, type PrefsStorage } from '../src/shared/search-prefs.ts'

export type QueryField = {
  /** Puts a consulta in the field (from the search document) and searches it. */
  setQuery: (text: string) => void
  /** Focus on the field with its text selected, ready for a new consulta. */
  focus: () => void
}

const MODE_BUTTONS: { key: keyof Modes; label: string; title: string }[] = [
  { key: 'caseSensitive', label: 'Cc', title: 'Distinguir mayúsculas' },
  { key: 'wholeWord', label: 'W', title: 'Palabra completa' },
  { key: 'regex', label: '.*', title: 'Expresión regular' }
]

/**
 * The Cc / W / .* toggle buttons in `#modes`, and the history of consultas as a
 * `<datalist>` on the field. Modes and history live in orca.storage, so they
 * outlive the tab and Orca; each change searches again.
 */
export async function modesAndHistory(
  container: HTMLElement,
  input: HTMLInputElement,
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

  const datalist = document.createElement('datalist')
  datalist.id = 'query-history'
  const fill = (history: string[]) => {
    datalist.replaceChildren(
      ...history.map((q) => {
        const option = document.createElement('option')
        option.value = q
        return option
      })
    )
  }
  fill(prefs?.history ?? [])
  input.setAttribute('list', datalist.id)
  input.after(datalist)
  // `change` fires on Enter and when the field loses the focus: partial words typed on the way are not kept.
  input.addEventListener('change', () => {
    rememberQuery(storage, input.value)
      .then(() => loadPrefs(storage))
      .then((p) => fill(p.history), () => undefined)
  })
}

export function queryField(input: HTMLInputElement, live: LiveSearch): QueryField {
  input.addEventListener('input', () => live.set({ query: input.value }))
  return {
    setQuery(text) {
      input.value = text
      live.set({ query: text })
    },
    focus() {
      input.focus()
      input.select()
    }
  }
}
