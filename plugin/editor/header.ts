// The header zone of the search tab: the consulta field. Each keystroke feeds
// the live search, which waits briefly and cancels the previous search. The
// mode buttons (Cc, W, .*, #6) go in `#modes` beside the field and the
// máscara de archivos (#7) in `#mask`; each calls `live.set(...)` with its part.
import type { LiveSearch } from '../src/shared/live-search.ts'

export type QueryField = {
  /** Puts a consulta in the field (from the search document) and searches it. */
  setQuery: (text: string) => void
  /** Focus on the field with its text selected, ready for a new consulta. */
  focus: () => void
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
