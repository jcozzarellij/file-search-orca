// Tipos de archivo: the known groups of the selector de tipos (design table in
// docs/superpowers/specs/2026-12-10-ui-nativa-busqueda-design.md), the type of
// any path, its icon and color, and a selection of types as ripgrep globs.
// Pure: no DOM, no node:*; used by the worker (fileTypes) and the tab.
//
// Type ids, as stored in orca.storage and sent around:
// - a known group: its id (`python`, `html`, `javascript`, ...);
// - an extension in no group: `.` + the extension in lower case (`.vue`);
// - `Dockerfile` (also `Dockerfile.*`) and `Makefile`: the file name, in any case.

/**
 * Lucide icon names (https://lucide.dev, ISC). The frame copies the glyphs it
 * needs into editor/icons.ts; this module only names them.
 */
export type FileTypeIcon =
  | 'file'
  | 'file-code'
  | 'code-xml'
  | 'palette'
  | 'braces'
  | 'file-text'
  | 'file-cog'
  | 'database'
  | 'container'
  | 'hammer'

/** A color per theme (`#rrggbb`), like the `--st-*` variables of worktree-git-orca. */
export type TypeColor = { light: string; dark: string }

export type FileType = {
  /** See the ids above. */
  id: string
  /** As the selector shows it: `Python`, `.vue`, `Dockerfile`. */
  name: string
  /** Lower case, without dot; empty for Dockerfile and Makefile. The first one is the main one (the selector button shows it). */
  extensions: string[]
  icon: FileTypeIcon
  color: TypeColor
  /** A group of the table, Dockerfile or Makefile (false: an extension in no group). */
  known: boolean
}

/** The look of a file row, Vista previa header or selector entry. */
export type FileLook = { icon: FileTypeIcon; color: TypeColor }

/** The look of a file without type or with an unknown extension. */
export const GENERIC_LOOK: FileLook = { icon: 'file', color: { light: '#6e6e6e', dark: '#9a9a9a' } }

export const FILE_TYPE_GROUPS: readonly FileType[] = [
  { id: 'python', name: 'Python', extensions: ['py', 'pyi'], icon: 'file-code', color: { light: '#3572a5', dark: '#5b9bd5' }, known: true },
  { id: 'html', name: 'HTML', extensions: ['html', 'htm'], icon: 'code-xml', color: { light: '#c2410c', dark: '#e8743b' }, known: true },
  { id: 'javascript', name: 'JavaScript / TS', extensions: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx'], icon: 'file-code', color: { light: '#a16207', dark: '#e5c07b' }, known: true },
  { id: 'css', name: 'CSS', extensions: ['css', 'scss', 'sass', 'less'], icon: 'palette', color: { light: '#7e3fbf', dark: '#b07cdf' }, known: true },
  { id: 'json', name: 'JSON', extensions: ['json'], icon: 'braces', color: { light: '#8a6d00', dark: '#d7ba7d' }, known: true },
  { id: 'markdown', name: 'Markdown', extensions: ['md'], icon: 'file-text', color: { light: '#2c62c9', dark: '#6f9fef' }, known: true },
  { id: 'text', name: 'Texto y config', extensions: ['txt', 'yml', 'yaml', 'ini', 'toml', 'cfg', 'conf', 'env'], icon: 'file-cog', color: { light: '#5f6b7a', dark: '#a0a9b5' }, known: true },
  { id: 'sql', name: 'SQL', extensions: ['sql'], icon: 'database', color: { light: '#b5482c', dark: '#d4785f' }, known: true }
]

/** File names that are a type of their own. */
const NAMED_TYPES: readonly FileType[] = [
  { id: 'Dockerfile', name: 'Dockerfile', extensions: [], icon: 'container', color: { light: '#1d63ed', dark: '#4c8eda' }, known: true },
  { id: 'Makefile', name: 'Makefile', extensions: [], icon: 'hammer', color: { light: '#6d5f00', dark: '#b8a75a' }, known: true }
]

/** Dot files without extension that belong to Texto y config (besides `.env` and `.env.*`). */
const TEXT_DOT_FILES = ['.editorconfig']

const BY_EXTENSION = new Map<string, FileType>()
for (const g of FILE_TYPE_GROUPS) for (const ext of g.extensions) BY_EXTENSION.set(ext, g)
const BY_ID = new Map<string, FileType>([...FILE_TYPE_GROUPS, ...NAMED_TYPES].map((t) => [t.id, t]))

/** Extensions that can be a type of their own (others are treated as files without type). */
const PLAIN_EXTENSION = /^[a-z0-9_+-]+$/

function unknownType(ext: string): FileType {
  return { id: `.${ext}`, name: `.${ext}`, extensions: [ext], icon: GENERIC_LOOK.icon, color: GENERIC_LOOK.color, known: false }
}

/**
 * The type of a path (relative or absolute, `/` or `\`); null for a file
 * without extension and no special name. Special names count in any case:
 * `dockerfile`, `Dockerfile.dev`, `makefile`, `.ENV`.
 */
export function fileTypeOf(path: string): FileType | null {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const lower = name.toLowerCase()
  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) return BY_ID.get('Dockerfile')!
  if (lower === 'makefile') return BY_ID.get('Makefile')!
  if (lower === '.env' || lower.startsWith('.env.') || TEXT_DOT_FILES.includes(lower)) return BY_ID.get('text')!
  const dot = lower.lastIndexOf('.')
  if (dot <= 0) return null // no dot, or a dot file like `.gitignore`
  const ext = lower.slice(dot + 1)
  if (!PLAIN_EXTENSION.test(ext)) return null
  return BY_EXTENSION.get(ext) ?? unknownType(ext)
}

/** A type from its id (as stored); null for an id that names no type. */
export function fileTypeById(id: string): FileType | null {
  const known = BY_ID.get(id)
  if (known) return known
  const m = /^\.([a-z0-9_+-]+)$/.exec(id)
  if (!m) return null
  return BY_EXTENSION.get(m[1]) ?? unknownType(m[1])
}

/** Icon and color of any path: its type's, or the generic ones. */
export function fileLook(path: string): FileLook {
  const type = fileTypeOf(path)
  return type ? { icon: type.icon, color: type.color } : GENERIC_LOOK
}

/** `py` -> `[pP][yY]`: ripgrep's globs are case-sensitive, the types are not. */
function anyCase(text: string): string {
  return [...text].map((c) => (c.toLowerCase() !== c.toUpperCase() ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c)).join('')
}

/**
 * The positive ripgrep globs that match the files of these types (an unknown
 * id adds none). Pass them as `--glob` values: `SearchInput.mask`.
 */
export function typeGlobs(ids: readonly string[]): string[] {
  const globs: string[] = []
  for (const id of ids) {
    const type = fileTypeById(id)
    if (!type) continue
    for (const ext of type.extensions) globs.push(`*.${anyCase(ext)}`)
    if (type.id === 'Dockerfile') globs.push(anyCase('Dockerfile'), `${anyCase('Dockerfile')}.*`)
    if (type.id === 'Makefile') globs.push(anyCase('Makefile'))
    if (type.id === 'text') globs.push(anyCase('.env'), `${anyCase('.env')}.*`, ...TEXT_DOT_FILES.map(anyCase))
  }
  return [...new Set(globs)]
}
