// Syntax colours in the Vista previa, as Orca's editor shows them with the
// current theme. Each line keeps ONE text node (Ctrl+click and the
// coincidencia's highlight need it), so the colours are CSS Custom
// Highlights over ranges of that node: one Highlight per style, named
// `syntax-<n>`, with its `::highlight()` rule in a <style> of its own. The
// coincidencia (`preview-hit`) and the Ctrl+click underline (`target-link`)
// have a higher priority, so they paint over the colours.
//
// The colours come from the worker (`themeColors`, which finds the theme from
// the frame's --orca-* colours) and are asked again when Orca changes theme.
// `::highlight()` takes colour and text-decoration only: a theme's italic or
// bold is not shown, its underline and strikethrough are.
import type { ScopeStyle, ThemeColorsResult } from '../src/shared/protocol.ts'
import type { Token } from '../src/shared/highlight.ts'
import { request } from './bridge.ts'

export type SyntaxColors = {
  /** Colours a line's text node with its tokens. */
  paint: (node: Text, tokens: readonly Token[]) => void
  /** Forgets every coloured range (the lines are gone). */
  clear: () => void
}

/** Highlight is setlike, but TypeScript's DOM types leave out its Set methods. */
type RangeSet = Highlight & { add: (range: AbstractRange) => void; clear: () => void }

/** Priority of the colours; the coincidencia and the Ctrl+click underline go above. */
export const SYNTAX_PRIORITY = 0

export function syntaxColors(): SyntaxColors {
  // CSS Custom Highlights (Chromium 105+); without them the preview stays in one colour.
  const registry = typeof Highlight === 'function' ? (CSS.highlights as unknown as Map<string, RangeSet>) : undefined
  if (!registry) return { paint() {}, clear() {} }

  const sheet = document.createElement('style')
  document.head.append(sheet)
  /** Ranges by scope, to regroup them when the theme changes. */
  const ranges = new Map<string, Range[]>()
  /** The Highlight each scope's ranges go to (scopes without colour have none). */
  let byScope = new Map<string, RangeSet>()
  let names: string[] = []
  let styles: Record<string, ScopeStyle> = {}
  let asked = 0

  function apply(next: Record<string, ScopeStyle>): void {
    styles = next
    for (const name of names) registry!.delete(name)
    names = []
    byScope = new Map()
    const byStyle = new Map<string, RangeSet>()
    const rules: string[] = []
    for (const [scope, style] of Object.entries(styles)) {
      const css = styleCss(style)
      if (!css) continue
      let highlight = byStyle.get(css)
      if (!highlight) {
        highlight = new Highlight() as RangeSet
        highlight.priority = SYNTAX_PRIORITY
        const name = `syntax-${byStyle.size}`
        byStyle.set(css, highlight)
        names.push(name)
        registry!.set(name, highlight)
        rules.push(`::highlight(${name}) { ${css} }`)
      }
      byScope.set(scope, highlight)
      for (const r of ranges.get(scope) ?? []) highlight.add(r)
    }
    sheet.textContent = rules.join('\n')
  }

  async function load(): Promise<void> {
    const mine = ++asked
    try {
      const res = await request<ThemeColorsResult>('themeColors', { scheme: scheme(), colors: frameColors() }, { timeoutMs: 15_000 })
      if (mine === asked && res.ok) apply(res.styles)
    } catch (err) {
      // Without colours the preview still works; say why in the plugin's log.
      console.warn('themeColors failed', err)
    }
  }

  void load()
  // Orca updates the --orca-* values in place and then says so; read them on the next frame.
  orca.on('theme', () => requestAnimationFrame(() => void load()))

  return {
    paint(node, tokens) {
      const length = node.length
      for (const t of tokens) {
        if (t.start >= length) break
        const r = new Range()
        r.setStart(node, t.start)
        r.setEnd(node, Math.min(t.end, length))
        let list = ranges.get(t.scope)
        if (!list) ranges.set(t.scope, (list = []))
        list.push(r)
        byScope.get(t.scope)?.add(r)
      }
    },
    clear() {
      ranges.clear()
      for (const name of names) registry.get(name)?.clear()
    }
  }
}

function scheme(): 'dark' | 'light' {
  return document.documentElement.classList.contains('light') ? 'light' : 'dark'
}

/** The frame's background, foreground and primary as computed colours (`rgb(...)`). */
function frameColors(): { background: string; foreground: string; primary: string } {
  const probe = document.createElement('span')
  probe.style.display = 'none'
  document.body.append(probe)
  const read = (token: string) => {
    probe.style.color = `var(--orca-${token})`
    return getComputedStyle(probe).color
  }
  const colors = { background: read('background'), foreground: read('foreground'), primary: read('primary') }
  probe.remove()
  return colors
}

/** The declarations of a style; only `#hex` colours reach the style sheet. */
function styleCss(style: ScopeStyle): string {
  const parts: string[] = []
  if (style.foreground && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(style.foreground)) parts.push(`color: ${style.foreground};`)
  const decorations = (style.fontStyle ?? '').split(' ').filter((w) => w === 'underline' || w === 'strikethrough')
  if (decorations.length) parts.push(`text-decoration: ${decorations.map((w) => (w === 'strikethrough' ? 'line-through' : w)).join(' ')};`)
  return parts.join(' ')
}
