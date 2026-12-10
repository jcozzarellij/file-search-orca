// Custom editor for .orcasearch files: the search tab. This is the minimal
// shell of ticket #2: it takes the font of Orca's file editor and shows that
// the worker answers. Later tickets draw the real UI. Built from DOM nodes,
// never innerHTML with file or search content.
import type { PingResult } from '../src/shared/protocol.ts'
import { lineHeightPx, type Typography } from '../src/shared/typography.ts'
import { failureText, request } from './bridge.ts'
import { paintStaticIcons } from './icons.ts'
import './tooltip.ts'

const status = document.getElementById('status') as HTMLDivElement

/** Uses the font of Orca's file editor for the preview. */
function applyTypography(t: Typography): void {
  const root = document.documentElement.style
  root.setProperty('--font-family', t.cssFontFamily)
  root.setProperty('--font-size', `${t.fontSize}px`)
  root.setProperty('--line-height', `${lineHeightPx(t)}px`)
  root.setProperty('--font-weight', t.fontWeight)
  root.setProperty('--ligatures', t.fontLigatures ? 'normal' : 'none')
}

paintStaticIcons()

if (orca.host.has('editor.readTypography')) {
  orca.host.call('editor.readTypography').then(applyTypography, () => undefined)
  orca.on('editor.typography.changed', applyTypography)
}

request<PingResult>('ping').then(
  (res) => {
    status.textContent = res.ok ? `Workspace: ${res.workspace.name}` : res.error
    status.classList.toggle('err', !res.ok)
  },
  (err) => {
    status.textContent = failureText(err)
    status.classList.add('err')
  }
)

// Esc closes the tab: handled by later tickets with the real UI.
