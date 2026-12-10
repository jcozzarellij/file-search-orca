// The search tab's icons: lucide glyphs, the set Orca's explorer, menus and
// toolbars draw, so the tab looks like the rest of Orca. Orca does not hand
// its icons to isolated frames, so they are copied here as static markup.
// Lucide is ISC licensed: https://lucide.dev/license (c) Lucide Contributors.

const PATHS = {
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  'folder-open': '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  'file-code': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 12.5 8 15l2 2.5"/><path d="m14 12.5 2 2.5-2 2.5"/>',
  search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  'external-link': '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  'circle-x': '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'
} as const

export type IconName = keyof typeof PATHS

/** The markup of one icon, `size` CSS px square, drawn with currentColor. */
export function iconMarkup(name: IconName, size = 14): string {
  return `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`
}

/** A `<span class="cls">` holding one icon (static markup only, never user text). */
export function iconSpan(cls: string, name: IconName, size = 14): HTMLSpanElement {
  const s = document.createElement('span')
  s.className = cls
  s.innerHTML = iconMarkup(name, size)
  return s
}

/** Fills every `[data-icon]` element of the page with its icon (`data-size` px, default 15). */
export function paintStaticIcons(root: ParentNode = document): void {
  for (const n of Array.from(root.querySelectorAll<HTMLElement>('[data-icon]'))) {
    const name = n.dataset.icon as IconName
    if (!(name in PATHS)) continue
    // Icon-only controls are named by their title (the tooltip moves it aside on hover).
    if (n.title && !n.textContent?.trim() && !n.hasAttribute('aria-label')) n.setAttribute('aria-label', n.title)
    n.insertAdjacentHTML('afterbegin', iconMarkup(name, Number(n.dataset.size) || 15))
  }
}
