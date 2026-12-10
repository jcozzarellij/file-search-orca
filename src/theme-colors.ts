// `themeColors`: the syntax colours of Orca's current theme for the Vista
// previa. Frames get only the --orca-* tokens, not the theme's tokenColors, so
// the worker finds the theme among the installed ones:
//
// 1. Orca's settings (profiles/<active>/profile-state.db, document `settings`:
//    pluginAppThemeDark / pluginAppThemeLight / pluginAppTheme, ids like
//    `plugin:<publisher.plugin>/<theme>`) name it. Read-only and internal to
//    Orca, so the theme it names is used only if its colours are the frame's.
// 2. Otherwise the installed theme whose --background, --foreground and
//    --primary (when it sets one) are the frame's, preferring its base
//    (dark/light) when several match.
// 3. Otherwise (Orca's built-in themes have no file) a palette like VS Code's
//    Dark+ or Light+, by the frame's colour scheme.
//
// Scopes resolve as in VS Code: the selector that matches more of the scope
// wins, colour and font style apart. Descendant selectors (`source.css
// entity.name.tag`) are skipped: the tokenizer gives one scope, no stack.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { SCOPES } from './shared/highlight.ts'
import type { ScopeStyle, ThemeColorsInput, ThemeColorsResult } from './shared/protocol.ts'

let dataDirOverride: string | null = null

/** Tests point the handler at a temp folder laid out as Orca's data folder (null: the real one). */
export function setOrcaDataDir(dir: string | null): void {
  dataDirOverride = dir
  cache.clear()
}

function orcaDataDir(): string {
  if (dataDirOverride) return dataDirOverride
  const candidates = [
    process.env.ORCA_USER_DATA_PATH,
    process.env.APPDATA && join(process.env.APPDATA, 'orca'),
    join(homedir(), '.config', 'orca'),
    join(homedir(), 'Library', 'Application Support', 'orca')
  ].filter((d): d is string => !!d)
  return candidates.find((d) => isDir(join(d, 'plugins'))) ?? candidates[0]
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

type TokenColor = { scope?: string | string[]; settings?: { foreground?: string; fontStyle?: string } }
type Theme = { id: string; base: string; tokens: Record<string, string>; tokenColors: TokenColor[] }

/** Resolved styles by theme file and its modification time. */
const cache = new Map<string, Record<string, ScopeStyle>>()

export async function themeColorsHandler(input: ThemeColorsInput): Promise<ThemeColorsResult> {
  const scheme = input?.scheme === 'light' ? 'light' : 'dark'
  const frame = {
    background: canonicalColor(input?.colors?.background),
    foreground: canonicalColor(input?.colors?.foreground),
    primary: canonicalColor(input?.colors?.primary)
  }
  const dir = orcaDataDir()
  const themes = installedThemes(dir)
  const named = await settingsThemeIds(dir, scheme)
  const agrees = (t: Theme) => matchScore(t, frame) > 0
  let theme = named.map((id) => themes.find((t) => t.id === id)).find((t): t is Theme => !!t && agrees(t))
  if (!theme) {
    const ranked = themes
      .map((t) => ({ t, score: matchScore(t, frame) + (t.base === scheme ? 0.5 : 0) }))
      .filter((r) => r.score >= 1)
      .sort((a, b) => b.score - a.score)
    theme = ranked[0]?.t
  }
  if (!theme) return { ok: true, theme: null, styles: scheme === 'light' ? defaultStyles('light') : defaultStyles('dark') }
  return { ok: true, theme: theme.id, styles: resolveStyles(theme.tokenColors) }
}

/** 0 when a token the theme sets differs from the frame's; else how many matched. */
function matchScore(theme: Theme, frame: Record<'background' | 'foreground' | 'primary', string | null>): number {
  let score = 0
  for (const key of ['background', 'foreground', 'primary'] as const) {
    const own = canonicalColor(theme.tokens[`--${key}`])
    if (!own) {
      if (key !== 'primary') return 0
      continue
    }
    if (own !== frame[key]) return 0
    score++
  }
  return score
}

/** `plugin:<plugin folder>/<theme id>` of every theme of every installed plugin. */
function installedThemes(dir: string): Theme[] {
  const themes: Theme[] = []
  const pluginsDir = join(dir, 'plugins')
  for (const key of safeList(pluginsDir).sort()) {
    // One folder per installed version; the file `current` names the one in use.
    const root = currentVersion(join(pluginsDir, key))
    if (!root) continue
    const manifest = readJson(join(root, 'orca-plugin.json'))
    const declared = manifest?.contributes?.themes
    if (!Array.isArray(declared)) continue
    for (const entry of declared) {
      if (typeof entry?.id !== 'string' || typeof entry?.path !== 'string') continue
      const file = join(root, entry.path)
      const data = readJson(file)
      if (!data || typeof data.tokens !== 'object') continue
      themes.push({
        id: `plugin:${key}/${entry.id}`,
        base: data.base === 'light' ? 'light' : 'dark',
        tokens: data.tokens ?? {},
        tokenColors: Array.isArray(data.tokenColors) ? data.tokenColors : []
      })
    }
  }
  return themes
}

/** The version folder `current` names; without it, the newest folder that holds a manifest. */
function currentVersion(pluginDir: string): string | undefined {
  try {
    const name = readFileSync(join(pluginDir, 'current'), 'utf8').trim()
    if (name && !/[\\/]|\.\./.test(name) && isDir(join(pluginDir, name))) return join(pluginDir, name)
  } catch {
    // No `current`: fall through.
  }
  return safeList(pluginDir)
    .filter((v) => !v.startsWith('.'))
    .map((v) => join(pluginDir, v))
    .filter((v) => isDir(v) && mtime(join(v, 'orca-plugin.json')) > 0)
    .sort((a, b) => mtime(b) - mtime(a))[0]
}

function safeList(dir: string): string[] {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

function mtime(path: string): number {
  try {
    return statSync(path).mtimeMs
  } catch {
    return 0
  }
}

function readJson(file: string): any {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

/** The theme ids Orca's settings give for the scheme, most specific first. */
async function settingsThemeIds(dir: string, scheme: 'dark' | 'light'): Promise<string[]> {
  const profile = readJson(join(dir, 'orca-profile-index.json'))?.activeProfileId
  if (typeof profile !== 'string' || /[\\/]|\.\./.test(profile)) return []
  const file = join(dir, 'profiles', profile, 'profile-state.db')
  if (!isDir(join(dir, 'profiles', profile))) return []
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      const row = db.prepare("SELECT payload FROM profile_state_documents WHERE domain = 'settings'").get() as { payload?: string } | undefined
      const settings = row?.payload ? JSON.parse(row.payload) : {}
      const own = scheme === 'light' ? settings.pluginAppThemeLight : settings.pluginAppThemeDark
      return [own, settings.pluginAppTheme].filter((id): id is string => typeof id === 'string' && id.startsWith('plugin:'))
    } finally {
      db.close()
    }
  } catch {
    return []
  }
}

/** The style of every scope the tokenizer emits, from a theme's tokenColors. */
function resolveStyles(tokenColors: TokenColor[]): Record<string, ScopeStyle> {
  const key = JSON.stringify(tokenColors)
  const cached = cache.get(key)
  if (cached) return cached
  const rules: { selector: string; foreground?: string; fontStyle?: string }[] = []
  for (const rule of tokenColors) {
    const foreground = canonicalColor(rule?.settings?.foreground) ?? undefined
    const fontStyle = typeof rule?.settings?.fontStyle === 'string' ? cleanFontStyle(rule.settings.fontStyle) : undefined
    if (!foreground && fontStyle === undefined) continue
    const scopes = Array.isArray(rule.scope) ? rule.scope : typeof rule.scope === 'string' ? rule.scope.split(',') : []
    for (const raw of scopes) {
      if (typeof raw !== 'string') continue
      const selector = raw.split(' - ')[0].trim()
      if (!selector || /\s/.test(selector)) continue
      rules.push({ selector, foreground, fontStyle })
    }
  }
  const styles: Record<string, ScopeStyle> = {}
  for (const scope of SCOPES) {
    let fg: { len: number; value: string } | null = null
    let fs: { len: number; value: string } | null = null
    for (const r of rules) {
      if (scope !== r.selector && !scope.startsWith(r.selector + '.')) continue
      const len = r.selector.length
      // Equal length: the later rule wins, as in VS Code.
      if (r.foreground && (!fg || len >= fg.len)) fg = { len, value: r.foreground }
      if (r.fontStyle !== undefined && (!fs || len >= fs.len)) fs = { len, value: r.fontStyle }
    }
    const style: ScopeStyle = {}
    if (fg) style.foreground = fg.value
    if (fs?.value) style.fontStyle = fs.value
    if (style.foreground || style.fontStyle) styles[scope] = style
  }
  cache.set(key, styles)
  return styles
}

function cleanFontStyle(value: string): string {
  return value
    .split(/\s+/)
    .filter((w) => w === 'italic' || w === 'bold' || w === 'underline' || w === 'strikethrough')
    .join(' ')
}

/** `#rrggbb` (or `#rrggbbaa` when not opaque), lowercase, from hex or rgb(); null if neither. */
export function canonicalColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v)
  if (hex) {
    let h = hex[1]
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    return h.length === 8 && h.endsWith('ff') ? `#${h.slice(0, 6)}` : `#${h}`
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v)
  if (!rgb) return null
  const byte = (n: string) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0')
  let alpha = ''
  if (rgb[4] !== undefined) {
    const a = rgb[4].endsWith('%') ? Number(rgb[4].slice(0, -1)) / 100 : Number(rgb[4])
    if (a < 1) alpha = byte(String(a * 255))
  }
  return `#${byte(rgb[1])}${byte(rgb[2])}${byte(rgb[3])}${alpha}`
}

// Palettes like VS Code's Dark+ and Light+, for Orca's built-in themes.
const DEFAULT_RULES: Record<'dark' | 'light', [string, string][]> = {
  dark: [
    ['comment', '#6a9955'],
    ['string', '#ce9178'],
    ['string.regexp', '#d16969'],
    ['constant.numeric', '#b5cea8'],
    ['keyword.other.unit', '#b5cea8'],
    ['constant.language', '#569cd6'],
    ['constant.character', '#569cd6'],
    ['constant.other.color', '#ce9178'],
    ['keyword', '#569cd6'],
    ['keyword.control', '#c586c0'],
    ['keyword.operator.logical', '#569cd6'],
    ['keyword.other.important', '#569cd6'],
    ['storage', '#569cd6'],
    ['entity.name.function', '#dcdcaa'],
    ['support.function', '#dcdcaa'],
    ['entity.name.type', '#4ec9b0'],
    ['support.class', '#4ec9b0'],
    ['support.type', '#4ec9b0'],
    ['support.type.property-name', '#9cdcfe'],
    ['support.constant.property-value', '#ce9178'],
    ['variable', '#9cdcfe'],
    ['variable.language', '#569cd6'],
    ['variable.other.constant', '#4fc1ff'],
    ['variable.parameter', '#9cdcfe'],
    ['entity.name.tag', '#569cd6'],
    ['entity.other.attribute-name', '#9cdcfe'],
    ['entity.other.attribute-name.class', '#d7ba7d'],
    ['entity.other.attribute-name.id', '#d7ba7d'],
    ['entity.other.attribute-name.pseudo-class', '#d7ba7d'],
    ['entity.other.attribute-name.pseudo-element', '#d7ba7d'],
    ['entity.other.attribute-name.parent-selector', '#d7ba7d'],
    ['punctuation.definition.tag', '#808080'],
    ['punctuation.section.embedded', '#569cd6'],
    ['punctuation.definition.template-expression', '#569cd6']
  ],
  light: [
    ['comment', '#008000'],
    ['string', '#a31515'],
    ['string.regexp', '#811f3f'],
    ['constant.numeric', '#098658'],
    ['keyword.other.unit', '#098658'],
    ['constant.language', '#0000ff'],
    ['constant.character', '#0000ff'],
    ['constant.other.color', '#0451a5'],
    ['keyword', '#0000ff'],
    ['keyword.control', '#af00db'],
    ['keyword.operator.logical', '#0000ff'],
    ['keyword.other.important', '#0000ff'],
    ['storage', '#0000ff'],
    ['entity.name.function', '#795e26'],
    ['support.function', '#795e26'],
    ['entity.name.type', '#267f99'],
    ['support.class', '#267f99'],
    ['support.type', '#267f99'],
    ['support.type.property-name', '#e50000'],
    ['support.constant.property-value', '#0451a5'],
    ['variable', '#001080'],
    ['variable.language', '#0000ff'],
    ['variable.other.constant', '#0070c1'],
    ['variable.parameter', '#001080'],
    ['entity.name.tag', '#800000'],
    ['entity.other.attribute-name', '#e50000'],
    ['entity.other.attribute-name.class', '#800000'],
    ['entity.other.attribute-name.id', '#800000'],
    ['entity.other.attribute-name.pseudo-class', '#800000'],
    ['entity.other.attribute-name.pseudo-element', '#800000'],
    ['entity.other.attribute-name.parent-selector', '#800000'],
    ['punctuation.definition.tag', '#800000'],
    ['punctuation.section.embedded', '#0000ff'],
    ['punctuation.definition.template-expression', '#0000ff']
  ]
}

function defaultStyles(scheme: 'dark' | 'light'): Record<string, ScopeStyle> {
  return resolveStyles(DEFAULT_RULES[scheme].map(([scope, foreground]) => ({ scope, settings: { foreground } })))
}
