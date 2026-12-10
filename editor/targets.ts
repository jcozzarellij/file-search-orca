// Ctrl+click in the Vista previa: with Ctrl (or ⌘) held, the token under the
// pointer (shared/tokens.ts: a quoted path, or a Python identifier in a .py) is
// underlined; a click asks the worker for its Destinos (resolveTarget) and
// - one: opens it;
// - several: shows a small list (path and line) to pick from;
// - none: shows a brief notice next to the pointer.
// The underline is a CSS Custom Highlight over the line's single text node, so
// the preview's DOM is never touched (positionAt keeps working). Styles live in
// search.html (::highlight(target-link), .targets, .target-notice).
// Built from DOM nodes, never innerHTML with file content.
import type { ResolveTargetResult, Target } from '../src/shared/protocol.ts'
import { splitPath } from '../src/shared/paths.ts'
import { symbolsIn, tokenAt, type Token } from '../src/shared/tokens.ts'
import { failureText, request } from './bridge.ts'
import type { Preview } from './preview.ts'
import { SYNTAX_PRIORITY } from './syntax-colors.ts'

const HIGHLIGHT = 'target-link'
const NOTICE_MS = 2500
const MARGIN = 4

type Pointer = { clientX: number; clientY: number; target: EventTarget | null }

type Hovered = { token: Token; from: string; node: Text }

/** The token under the pointer in the preview, with the text node it lies in. */
function hoveredAt(preview: Preview, e: Pointer): Hovered | null {
  const pos = preview.positionAt(e)
  if (!pos) return null
  const row = (e.target as Element).closest('.pline')
  const node = row?.querySelector('.ptext')?.firstChild
  if (!(node instanceof Text)) return null
  const token = tokenAt(node.data, pos.column, { symbols: symbolsIn(pos.path) })
  return token ? { token, from: pos.path, node } : null
}

function ctrlOrCmdHeld(e: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return e.ctrlKey || e.metaKey
}

/** Places a floating element at (x, y), kept inside the frame by its layout size. */
function placeWithin(el: HTMLElement, x: number, y: number): void {
  const w = el.offsetWidth
  const h = el.offsetHeight
  const maxX = document.documentElement.clientWidth - w - MARGIN
  const maxY = document.documentElement.clientHeight - h - MARGIN
  el.style.left = `${Math.max(MARGIN, Math.min(x, maxX))}px`
  // Below the pointer, or above it when there is no room.
  const below = y + 16
  el.style.top = `${Math.max(MARGIN, below <= maxY ? below : Math.min(maxY, y - h - 4))}px`
}

export function ctrlClickTargets(preview: Preview, open: (target: Target) => void): void {
  const lines = preview.element
  // CSS Custom Highlights (Chromium 105+); without them there is no underline, the click still works.
  // HighlightRegistry is maplike, but TypeScript's DOM types leave out its Map methods.
  const highlights = typeof Highlight === 'function' ? (CSS.highlights as unknown as Map<string, Highlight>) : undefined
  let hovered: Hovered | null = null
  let last: Pointer | null = null
  let menu: HTMLDivElement | null = null
  let notice: HTMLDivElement | null = null
  let noticeTimer: number | undefined
  let pending: AbortController | null = null

  function underline(next: Hovered | null): void {
    hovered = next
    lines.classList.toggle('target-hover', next !== null)
    if (!highlights) return
    if (!next) return void highlights.delete(HIGHLIGHT)
    const range = document.createRange()
    range.setStart(next.node, next.token.start)
    range.setEnd(next.node, next.token.end)
    const link = new Highlight(range)
    link.priority = SYNTAX_PRIORITY + 2 // over the syntax colours and the coincidencia
    highlights.set(HIGHLIGHT, link)
  }

  function refresh(e: Pointer & { ctrlKey: boolean; metaKey: boolean }): void {
    const next = ctrlOrCmdHeld(e) ? hoveredAt(preview, e) : null
    if (next?.node === hovered?.node && next?.token.start === hovered?.token.start && next?.token.end === hovered?.token.end) return
    underline(next)
  }

  lines.addEventListener('mousemove', (e) => {
    last = e
    refresh(e)
  })
  lines.addEventListener('mouseleave', () => {
    last = null
    underline(null)
  })
  // Pressing or releasing Ctrl over a still pointer.
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'Control' || e.key === 'Meta') && last) refresh({ ...last, ctrlKey: true, metaKey: false })
  })
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Control' || e.key === 'Meta') underline(null)
  })
  window.addEventListener('blur', () => underline(null))

  function closeMenu(): void {
    menu?.remove()
    menu = null
  }

  function showNotice(text: string, x: number, y: number): void {
    notice?.remove()
    clearTimeout(noticeTimer)
    notice = document.createElement('div')
    notice.className = 'target-notice'
    notice.setAttribute('role', 'status')
    notice.textContent = text
    document.body.append(notice)
    placeWithin(notice, x, y)
    const mine = notice
    noticeTimer = window.setTimeout(() => {
      mine.remove()
      if (notice === mine) notice = null
    }, NOTICE_MS)
  }

  function showMenu(targets: Target[], x: number, y: number): void {
    closeMenu()
    const box = document.createElement('div')
    box.className = 'targets'
    box.setAttribute('role', 'listbox')
    box.setAttribute('aria-label', 'Destinos')
    targets.forEach((t, i) => {
      const item = document.createElement('div')
      item.className = 'target-item'
      item.setAttribute('role', 'option')
      item.dataset.index = String(i)
      const where = splitPath(t.path)
      const name = document.createElement('span')
      name.className = 'name'
      name.textContent = `${where.name}:${t.line}`
      const folder = document.createElement('span')
      folder.className = 'folder'
      folder.textContent = where.dir
      item.title = t.path
      item.append(name, folder)
      box.append(item)
    })
    box.addEventListener('mousedown', (e) => e.preventDefault())
    box.addEventListener('click', (e) => {
      const item = (e.target as Element).closest<HTMLElement>('.target-item')
      if (!item) return
      closeMenu()
      open(targets[Number(item.dataset.index)])
    })
    box.addEventListener('mousemove', (e) => {
      const item = (e.target as Element).closest<HTMLElement>('.target-item')
      if (item) select(Number(item.dataset.index))
    })
    document.body.append(box)
    menu = box
    select(0)
    placeWithin(box, x, y)
  }

  function selected(): number {
    const items = Array.from(menu?.querySelectorAll<HTMLElement>('.target-item') ?? [])
    return items.findIndex((n) => n.classList.contains('selected'))
  }

  function select(index: number): void {
    const items = Array.from(menu?.querySelectorAll<HTMLElement>('.target-item') ?? [])
    if (!items.length) return
    const i = (index + items.length) % items.length
    items.forEach((n, k) => n.classList.toggle('selected', k === i))
    items[i].scrollIntoView({ block: 'nearest' })
  }

  // The list owns arrows, Enter and Esc while open (before the tab's keys: Esc must not close the tab).
  window.addEventListener(
    'keydown',
    (e) => {
      if (!menu) return
      const keys: Record<string, () => void> = {
        Escape: closeMenu,
        ArrowDown: () => select(selected() + 1),
        ArrowUp: () => select(selected() - 1),
        Enter: () => {
          const item = menu?.querySelectorAll<HTMLElement>('.target-item')[selected()]
          item?.click()
        }
      }
      const run = keys[e.key]
      if (!run) return
      e.preventDefault()
      e.stopPropagation()
      run()
    },
    true
  )
  document.addEventListener('mousedown', (e) => {
    if (menu && !menu.contains(e.target as Node)) closeMenu()
  })
  window.addEventListener('blur', closeMenu)

  // Capture: a Ctrl+click on a token is ours, not the preview's (no selection, no dblclick open).
  lines.addEventListener(
    'mousedown',
    (e) => {
      if (e.button === 0 && ctrlOrCmdHeld(e) && hoveredAt(preview, e)) e.preventDefault()
    },
    true
  )
  // A fast double Ctrl+click must not also open the clicked line (preview's dblclick).
  lines.addEventListener(
    'dblclick',
    (e) => {
      if (ctrlOrCmdHeld(e)) e.stopImmediatePropagation()
    },
    true
  )
  lines.addEventListener('click', (e) => {
    if (e.button !== 0 || !ctrlOrCmdHeld(e)) return
    const at = hoveredAt(preview, e)
    if (!at) return
    e.preventDefault()
    e.stopPropagation()
    pending?.abort()
    const controller = new AbortController()
    pending = controller
    const { clientX: x, clientY: y } = e
    const { kind, text } = at.token
    request<ResolveTargetResult>('resolveTarget', { kind, text, from: at.from }, { signal: controller.signal, timeoutMs: 30_000 }).then(
      (res) => {
        if (pending !== controller) return
        pending = null
        if (!res.ok) return showNotice(res.error, x, y)
        if (res.targets.length === 1) return open(res.targets[0])
        if (res.targets.length === 0) return showNotice(`No se encontró ningún Destino para «${text}»`, x, y)
        showMenu(res.targets, x, y)
      },
      (err) => {
        if (pending !== controller) return
        pending = null
        showNotice(failureText(err), x, y)
      }
    )
  })
}
