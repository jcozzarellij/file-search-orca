// The selector de tipos: the button at the end of the consulta field and its
// menu, drawn like Orca's context menu and kept inside the frame. The menu
// lists Todos los archivos, the tipos de archivo of the workspace with their
// counts, «Más tipos…», Excluir minificados, Recientes and Personalizada… (a
// field inside the menu). Checking a type does not close it; Esc, a click
// outside or the button close it. Arrows move, Space or Enter check.
//
// What the menu holds and what each choice does: src/shared/picker-menu.ts
// and src/shared/type-filter.ts. The selection is global (orca.storage,
// src/shared/type-prefs.ts) and goes to the live search on every change.
// Built from DOM nodes; innerHTML only for static icons.
import type { LiveSearch } from '../src/shared/live-search.ts'
import {
  clearFilter,
  isActionable,
  moveHot,
  pickerEntries,
  pickRecent,
  toggleMinified,
  toggleType,
  type PickerEntry
} from '../src/shared/picker-menu.ts'
import { isFilterActive, menuTypes, pickerButton, type TypeCounts, type TypeSelection, type WorkspaceTypes } from '../src/shared/type-filter.ts'
import {
  CUSTOM_RECENTS_KEY,
  loadTypePrefs,
  rememberCustom,
  saveTypeSelection,
  TYPES_KEY,
  type TypePrefs,
  type TypePrefsStorage
} from '../src/shared/type-prefs.ts'
import { fileIcon, iconMarkup, iconSpan, type IconName } from './icons.ts'
import { hideTooltip } from './tooltip.ts'

export type TypePicker = {
  /** The tipos de archivo of the workspace (fileTypes), null until they answer. */
  setWorkspace: (types: WorkspaceTypes | null) => void
  /** The counts of the current Consulta (menuCounts), null without one. */
  setCounts: (counts: TypeCounts | null) => void
  /** «Quitar filtro» of the empty list: as «Todos los archivos». */
  clearFilter: () => void
  /** Reads the stored selection again (changed from a tab in another workspace). */
  reload: () => void
}

/** The entries that can be chosen (not labels nor separators). */
type ActionKind = Exclude<PickerEntry['kind'], 'sep' | 'label'>
type EntryOf<K extends ActionKind> = Extract<PickerEntry, { kind: K }>
type EntryKind<K extends ActionKind> = {
  /** Fills the entry's `.mi` row; `check` makes it a checkbox and returns its tick. */
  render: (e: EntryOf<K>, mi: HTMLElement, check: (on: boolean) => HTMLElement) => void
  activate: (e: EntryOf<K>) => void
}
type EntryKinds = { [K in ActionKind]: EntryKind<K> }

const isAction = (e: PickerEntry): e is EntryOf<ActionKind> => isActionable(e)

const MARGIN = 4
const GAP = 4

function span(cls: string, text = ''): HTMLSpanElement {
  const s = document.createElement('span')
  s.className = cls
  s.textContent = text
  return s
}

function icon(name: IconName | null, size = 14): HTMLSpanElement {
  const s = span('mico')
  if (name) s.innerHTML = iconMarkup(name, size) // static markup
  return s
}

export function typePicker(args: {
  button: HTMLButtonElement
  /** The consulta field's box: the menu aligns with its right edge. */
  anchor: HTMLElement
  /** Where the focus returns when the menu closes. */
  field: HTMLInputElement
  live: LiveSearch
  /** orca.storage: its onDidChange (if it reports changes from other tabs) reloads the selection. */
  storage: TypePrefsStorage & { onDidChange?: (listener: (change: { key: string }) => void) => unknown }
}): TypePicker {
  const { button, anchor, field, live, storage } = args
  let selection: TypeSelection = live.input().selection
  let recents: string[] = []
  let workspaceTypes: WorkspaceTypes | null = null
  let counts: TypeCounts | null = null
  let showAll = false
  let menu: HTMLDivElement | null = null
  /** The menu's entries but Personalizada, which stays in `customRow` (its field must never leave the DOM while typed in). */
  let listBox: HTMLDivElement | null = null
  let customRow: HTMLElement | null = null
  let entries: PickerEntry[] = []
  let hotKey: string | null = null

  // Personalizada's field lives across redraws (it may be focused while the counts change).
  const customField = document.createElement('input')
  customField.type = 'text'
  customField.className = 'mfield'
  customField.spellcheck = false
  customField.autocomplete = 'off'
  customField.placeholder = '*.py, urls.py, !tests/*'
  customField.setAttribute('aria-label', 'Máscara personalizada: globs separados por comas, ! excluye')

  // ---- the button ----
  const paintButton = () => {
    const b = pickerButton(selection)
    const parts: Node[] = []
    if (b.kind === 'types') {
      const m = /^(.*?)(?: (\+\d+))?$/.exec(b.text)!
      parts.push(fileIcon(b.first, 13), span('pt', m[1]))
      if (m[2]) parts.push(span('pmore', m[2]))
    } else {
      parts.push(span('pt', b.text))
    }
    parts.push(iconSpan('pchev', 'chevron-down', 13))
    button.replaceChildren(...parts)
    button.classList.toggle('on', isFilterActive(selection))
    button.title = b.kind === 'all' ? 'Tipos de archivo: todos' : `Filtrado por: ${b.tooltip}`
    button.setAttribute('aria-label', `Tipos de archivo: ${b.kind === 'all' ? 'todos' : b.tooltip}`)
  }

  /** Changes made here; a reload started before one of them is stale. */
  let edits = 0
  /** Saves still writing to orca.storage: what it holds may be older than `selection`. */
  let saving = 0

  /** A new selection: to the live search, to orca.storage, to the button and the menu. */
  const apply = (next: TypeSelection) => {
    edits++
    selection = next
    live.set({ selection })
    saving++
    saveTypeSelection(storage, selection)
      .catch(() => undefined)
      .finally(() => saving--)
    paintButton()
    renderMenu()
  }

  const remember = () => {
    rememberCustom(storage, customField.value).then((r) => {
      recents = r
      renderMenu()
    }, () => undefined)
  }

  customField.addEventListener('input', () => apply({ ...selection, custom: customField.value }))
  customField.addEventListener('change', remember)

  // ---- the menu ----
  /** How each kind of entry is drawn (on its `.mi` row) and what choosing it does. */
  const kinds: EntryKinds = {
    all: {
      render: (e, mi, check) => mi.append(check(e.checked), span('ml', 'Todos los archivos'), span('mc', 'sin filtro')),
      activate: () => {
        customField.value = ''
        apply(clearFilter(selection))
      }
    },
    type: {
      render: (e, mi, check) => {
        const t = e.row.type
        const exts = t.extensions.map((x) => `*.${x}`).join(', ')
        mi.append(check(e.row.checked), fileIcon(t), span('ml', t.name), span('ext', t.known && t.extensions.length ? exts : ''))
        if (e.row.count !== null) mi.append(span('mc', e.row.count))
        mi.classList.toggle('dim', e.row.dimmed)
        if (e.row.dimmed) mi.title = `Sin coincidencias de ${t.name} en esta búsqueda`
      },
      activate: (e) => apply(toggleType(selection, e.row.type.id))
    },
    more: {
      render: (e, mi) => mi.append(icon('chevron-down', 13), span('ml', 'Más tipos…'), span('mc', `${e.hidden}`)),
      activate: (e) => {
        showAll = true
        hotKey = entries[entries.indexOf(e) + 1]?.key ?? hotKey
        renderMenu()
      }
    },
    minified: {
      render: (e, mi, check) => mi.append(check(e.checked), span('ml', 'Archivos minificados'), span('ext', e.glob)),
      activate: () => apply(toggleMinified(selection))
    },
    recent: {
      render: (e, mi) => {
        mi.setAttribute('role', 'menuitemcheckbox')
        mi.setAttribute('aria-checked', String(e.checked))
        mi.append(icon(e.checked ? 'check' : 'history', 13), span('ml recent', e.text))
        mi.title = e.text
      },
      activate: (e) => {
        const next = pickRecent(selection, e.text)
        customField.value = next.custom
        apply(next)
        if (next.custom) remember()
      }
    },
    custom: {
      render: (_e, mi) => {
        mi.classList.add('custom')
        mi.append(icon(null), span('ml', 'Personalizada…'), customField)
      },
      activate: () => customField.focus()
    }
  }
  // TypeScript cannot tie kinds[e.kind] to e's own kind: the map's keys guarantee it.
  const kindOf = (e: EntryOf<ActionKind>) => kinds[e.kind] as unknown as EntryKind<ActionKind>
  const activate = (e: PickerEntry) => {
    if (isAction(e)) kindOf(e).activate(e)
  }

  const entryEl = (e: PickerEntry): HTMLElement => {
    if (e.kind === 'sep') {
      const sep = span('msep')
      sep.setAttribute('role', 'separator')
      return sep
    }
    if (!isAction(e)) return span('mlab', e.text)
    const mi = document.createElement('div')
    mi.className = 'mi'
    mi.dataset.key = e.key
    mi.setAttribute('role', 'menuitem')
    const check = (on: boolean) => {
      mi.setAttribute('role', 'menuitemcheckbox')
      mi.setAttribute('aria-checked', String(on))
      return icon(on ? 'check' : null)
    }
    kindOf(e).render(e, mi, check)
    mi.addEventListener('mouseenter', () => setHot(e.key))
    mi.addEventListener('click', (ev) => {
      if (ev.target === customField) return
      activate(e)
    })
    return mi
  }

  const setHot = (key: string | null) => {
    hotKey = key
    if (!menu) return
    for (const el of Array.from(menu.querySelectorAll<HTMLElement>('.mi'))) el.classList.toggle('hot', el.dataset.key === key)
  }

  function renderMenu(): void {
    if (!menu) return
    entries = pickerEntries({ types: menuTypes({ workspace: workspaceTypes, selection, counts }), showAll, selection, recents })
    const scroll = menu.scrollTop
    listBox!.replaceChildren(...entries.filter((e) => e.kind !== 'custom').map(entryEl))
    menu.scrollTop = scroll
    setHot(entries.some((e) => e.key === hotKey) ? hotKey : null)
  }

  /** Below the field (above when there is no room), its right edge on the field's; sized by layout, not the scaled entry. */
  const place = () => {
    if (!menu) return
    const a = anchor.getBoundingClientRect()
    menu.style.maxHeight = ''
    const width = menu.offsetWidth
    const below = innerHeight - a.bottom - GAP - MARGIN
    const above = a.top - GAP - MARGIN
    const down = menu.offsetHeight <= below || below >= above
    const room = Math.max(120, down ? below : above)
    menu.style.maxHeight = `${room}px`
    const height = Math.min(menu.offsetHeight, room)
    menu.style.left = `${Math.max(MARGIN, Math.min(a.right - width, innerWidth - width - MARGIN))}px`
    menu.style.top = `${down ? a.bottom + GAP : Math.max(MARGIN, a.top - GAP - height)}px`
    menu.style.transformOrigin = down ? 'top right' : 'bottom right'
  }

  const open = () => {
    if (menu) return
    hideTooltip()
    showAll = false
    customField.value = selection.custom
    menu = document.createElement('div')
    menu.className = 'menu picker-menu'
    menu.tabIndex = -1
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', 'Tipos de archivo')
    listBox = document.createElement('div')
    customRow ??= entryEl({ kind: 'custom', key: 'custom' })
    menu.append(listBox, customRow)
    document.body.append(menu)
    hotKey = null
    renderMenu()
    place()
    button.setAttribute('aria-expanded', 'true')
    menu.focus()
  }

  const close = (refocus = true) => {
    if (!menu) return
    const hadFocus = menu.contains(document.activeElement)
    menu.remove()
    menu = null
    button.setAttribute('aria-expanded', 'false')
    if (refocus && hadFocus) field.focus()
  }

  button.addEventListener('mousedown', (e) => e.preventDefault())
  button.addEventListener('click', () => (menu ? close() : open()))

  // Capture: while the menu is open its keys never reach the results (Enter opens, arrows move).
  window.addEventListener(
    'keydown',
    (e) => {
      if (!menu) return
      const inField = e.target === customField
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      let handled = true
      if (e.key === 'Escape') close()
      else if (step) {
        const next = moveHot(entries, entries.findIndex((x) => x.key === hotKey), step)
        if (next >= 0) {
          setHot(entries[next].key)
          if (inField) menu.focus()
          menu.querySelector<HTMLElement>(`.mi.hot`)?.scrollIntoView({ block: 'nearest' })
        }
      } else if (inField) {
        if (e.key === 'Enter') remember()
        else handled = false
      } else if (e.key === 'Enter' || e.key === ' ') {
        const hot = entries.find((x) => x.key === hotKey)
        if (hot && isActionable(hot)) activate(hot)
      } else if (e.key === 'Tab') {
        close()
      } else handled = false
      if (handled) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    true
  )
  document.addEventListener(
    'mousedown',
    (e) => {
      if (menu && !menu.contains(e.target as Node) && !button.contains(e.target as Node)) close(false)
    },
    true
  )
  window.addEventListener('blur', () => close(false))
  window.addEventListener('resize', () => close(false))

  /** The stored selection as it is now (the first time also migrates the old máscara), unless this tab changed it meanwhile. */
  const reload = () => {
    if (saving || menu) return
    const before = edits
    loadTypePrefs(storage).then((prefs: TypePrefs) => {
      if (before !== edits || saving) return
      recents = prefs.recents
      const { types, excludeMinified, custom } = prefs
      const next = { types, excludeMinified, custom }
      if (JSON.stringify(next) !== JSON.stringify(selection)) {
        selection = next
        live.set({ selection })
      }
      paintButton()
      renderMenu()
    }, () => undefined)
  }

  paintButton()
  // The stored selection, then search with it. It is global: a tab in another
  // workspace may change it, so read it again when orca.storage says so, when
  // the window gets the focus back and on each Ctrl+Shift+F (search.ts).
  reload()
  storage.onDidChange?.((change) => {
    if (change.key === TYPES_KEY || change.key === CUSTOM_RECENTS_KEY) reload()
  })
  window.addEventListener('focus', reload)

  return {
    setWorkspace(types) {
      workspaceTypes = types
      renderMenu()
    },
    setCounts(next) {
      counts = next
      renderMenu()
    },
    clearFilter() {
      customField.value = ''
      apply(clearFilter(selection))
    },
    reload
  }
}
