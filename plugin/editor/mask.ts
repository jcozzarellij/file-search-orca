// The máscara de archivos zone of the search tab (`#mask`): a checkbox, the
// editable field (several máscaras separated by commas, `!` to exclude) and a
// dropdown of recent and common máscaras. The active mask (checkbox + text)
// and the recents live in orca.storage, so they survive between sessions.
// Each change calls `live.set({ mask })`. Built from DOM nodes only.
import type { LiveSearch } from '../src/shared/live-search.ts'
import { rememberMask } from '../src/shared/masks.ts'

// Left over until the selector de tipos replaces this zone (see type-filter.ts).
const effectiveMask = (m: { enabled: boolean; text: string }) => ({ types: [] as string[], excludeMinified: false, custom: m.enabled ? m.text : '' })
const dropdownMasks = (recents: readonly string[]) => [...recents]
import { iconMarkup } from './icons.ts'

const MASK_KEY = 'mask'
const RECENTS_KEY = 'maskRecents'

export type MaskZone = {
  /** Takes the state from the search document, unless the user already changed it. */
  setMask: (mask: { enabled: boolean; text: string }) => void
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  return el
}

export function maskZone(host: HTMLElement, live: LiveSearch): MaskZone {
  let enabled = false
  let text = ''
  let recents: string[] = []

  const label = element('label', 'mask-check')
  const checkbox = element('input')
  checkbox.type = 'checkbox'
  checkbox.setAttribute('aria-label', 'Activar la máscara de archivos')
  label.append(checkbox, 'Máscara de archivos')

  const field = element('input', 'mask-field')
  field.type = 'text'
  field.spellcheck = false
  field.autocomplete = 'off'
  field.placeholder = '*.py, *.html, !*.min.js'
  field.setAttribute('aria-label', 'Máscara de archivos')

  const toggle = element('button', 'mask-toggle')
  toggle.type = 'button'
  toggle.title = 'Máscaras recientes y frecuentes'
  toggle.setAttribute('aria-label', 'Máscaras recientes y frecuentes')
  toggle.setAttribute('aria-haspopup', 'listbox')
  toggle.innerHTML = iconMarkup('chevron-down', 14)

  const menu = element('div', 'mask-menu')
  menu.setAttribute('role', 'listbox')
  menu.hidden = true

  const wrap = element('div', 'mask-box')
  wrap.append(field, toggle, menu)
  host.append(label, wrap)

  const save = () => {
    orca.storage.set(MASK_KEY, { enabled, text }).catch(() => undefined)
  }
  const saveRecents = () => {
    orca.storage.set(RECENTS_KEY, recents).catch(() => undefined)
  }

  /** Puts the state in the controls and searches with it. */
  const apply = (next: { enabled: boolean; text: string }) => {
    enabled = next.enabled
    text = next.text
    checkbox.checked = enabled
    field.value = text
    field.disabled = !enabled
    live.set({ selection: effectiveMask({ enabled, text }) })
  }

  const closeMenu = () => {
    menu.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
  }
  const openMenu = () => {
    menu.replaceChildren()
    for (const mask of dropdownMasks(recents)) {
      const item = element('div', 'mask-item')
      item.setAttribute('role', 'option')
      item.textContent = mask
      // mousedown, not click: the field must not lose focus first (it would close the menu).
      item.addEventListener('mousedown', (e) => {
        e.preventDefault()
        closeMenu()
        choose(mask)
      })
      menu.append(item)
    }
    menu.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
  }
  /** Picking a máscara turns the mask on and remembers it. */
  const choose = (mask: string) => {
    recents = rememberMask(recents, mask)
    saveRecents()
    apply({ enabled: true, text: mask })
    save()
  }

  checkbox.addEventListener('change', () => {
    apply({ enabled: checkbox.checked, text })
    save()
    if (enabled) field.focus()
  })
  field.addEventListener('input', () => {
    text = field.value
    live.set({ selection: effectiveMask({ enabled, text }) })
    save()
  })
  // The máscara joins the recents once the user is done typing it.
  const remember = () => {
    const next = rememberMask(recents, text)
    if (next.join('\n') === recents.join('\n')) return
    recents = next
    saveRecents()
  }
  field.addEventListener('change', remember)
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') remember()
  })
  // Esc with the menu open closes only the menu, wherever the focus is (the
  // field, the chevron, or nowhere when the field is disabled). Capture: before
  // the tab's Esc, which closes the tab.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || menu.hidden) return
      e.preventDefault()
      e.stopPropagation()
      closeMenu()
    },
    true
  )
  toggle.addEventListener('mousedown', (e) => e.preventDefault())
  toggle.addEventListener('click', () => (menu.hidden ? openMenu() : closeMenu()))
  document.addEventListener('mousedown', (e) => {
    if (!menu.hidden && !wrap.contains(e.target as Node)) closeMenu()
  })

  // Stored state first; the search document only fills in what was never stored.
  let touched = false
  const loaded = Promise.all([orca.storage.get(MASK_KEY), orca.storage.get(RECENTS_KEY)]).then(([stored, stoRecents]) => {
    const s = stored as { enabled?: unknown; text?: unknown } | undefined
    if (Array.isArray(stoRecents)) recents = stoRecents.filter((r): r is string => typeof r === 'string')
    if (s && typeof s === 'object') {
      touched = true
      apply({ enabled: s.enabled === true, text: typeof s.text === 'string' ? s.text : '' })
    }
  }, () => undefined)
  apply({ enabled, text })

  return {
    setMask(mask) {
      loaded.then(() => {
        if (!touched) {
          touched = true
          apply(mask)
        }
      })
    }
  }
}
