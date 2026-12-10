// The status line of the search tab, under the field: the total (numbers in
// bold), «Filtrado por: …», the «Buscando…» spinner, and Expandir todo /
// Contraer todo on the right. What it says comes from shared/status-line.ts.
import type { StatusLine } from '../src/shared/status-line.ts'

export type StatusView = {
  show: (line: StatusLine) => void
  /** A failure outside the search (opening a file, the worker): shown as an error until the next state. */
  error: (text: string) => void
}

export function statusView(root: HTMLElement, actions: { expandAll: () => void; collapseAll: () => void }): StatusView {
  const text = root.querySelector<HTMLElement>('#status-text')!
  const filter = root.querySelector<HTMLElement>('#status-filter')!
  const busy = root.querySelector<HTMLElement>('#status-busy')!
  const expand = root.querySelector<HTMLButtonElement>('#expand')!
  const collapse = root.querySelector<HTMLButtonElement>('#collapse')!
  expand.addEventListener('click', actions.expandAll)
  collapse.addEventListener('click', actions.collapseAll)

  /** «20 coincidencias en 6 archivos» with the numbers in <b>. */
  const fillTotal = (s: string) => {
    text.replaceChildren(
      ...s.split(/(\d+\+?)/).map((part, i) => {
        if (i % 2 === 0) return document.createTextNode(part)
        const b = document.createElement('b')
        b.textContent = part
        return b
      })
    )
  }

  return {
    show(line) {
      text.classList.toggle('err', line.error)
      if (line.error) text.textContent = line.text
      else fillTotal(line.text)
      filter.textContent = line.filter
      filter.title = line.filter
      filter.hidden = !line.filter
      busy.hidden = !line.busy
      expand.disabled = collapse.disabled = !line.hasRows
    },
    error(message) {
      text.classList.add('err')
      text.textContent = message
    }
  }
}
