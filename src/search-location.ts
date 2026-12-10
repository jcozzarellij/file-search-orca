// Where the search document lives, relative to the workspace root. Orca opens
// only paths inside the workspace (`.git/...` included), and the document must
// never show in `git status`:
// - inside `.git/` when the workspace root holds the repository's .git folder;
// - else in a hidden folder, added to the repository's info/exclude when the
//   workspace is in a repo (linked worktree, folder inside a repo);
// - in a folder that is no repo, the same hidden folder.
// Read from the file system, without starting git: Ctrl+Shift+F must answer
// well under 2 s.
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

/** Folder of the search document when the workspace root holds the repository's .git folder. */
export const GIT_DOCUMENT_FOLDER = '.git/file-search'

/** Folder of the search document everywhere else. */
export const HIDDEN_DOCUMENT_FOLDER = '.file-search'

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

function readTrimmed(p: string): string | null {
  try {
    return readFileSync(p, 'utf8').trim()
  } catch {
    return null
  }
}

/**
 * The repository's common git folder (where info/exclude lives) for `dir` or
 * the nearest parent holding a `.git`; null outside a repository.
 */
export function gitCommonDir(dir: string): string | null {
  for (let at = resolve(dir); ; at = dirname(at)) {
    const dotGit = join(at, '.git')
    if (isDir(dotGit)) return dotGit
    const pointer = existsSync(dotGit) ? readTrimmed(dotGit) : null
    const match = pointer?.match(/^gitdir:\s*(.+)$/m)
    if (match) {
      const gitDir = resolve(at, match[1].trim())
      const common = readTrimmed(join(gitDir, 'commondir'))
      return common ? (isAbsolute(common) ? common : resolve(gitDir, common)) : gitDir
    }
    if (dirname(at) === at) return null
  }
}

/** Adds `.file-search/` to the repository's info/exclude, once. */
function excludeHiddenFolder(commonDir: string): void {
  const exclude = join(commonDir, 'info', 'exclude')
  const entry = `${HIDDEN_DOCUMENT_FOLDER}/`
  const current = existsSync(exclude) ? readFileSync(exclude, 'utf8') : ''
  if (current.split(/\r?\n/).includes(entry)) return
  mkdirSync(dirname(exclude), { recursive: true })
  appendFileSync(exclude, `${current && !current.endsWith('\n') ? '\n' : ''}# file-search: documento de búsqueda de Orca\n${entry}\n`)
}

/** The folder for the search document under the workspace `root` (with `/`). */
export function searchDocumentFolder(root: string): string {
  return isDir(join(root, '.git')) ? GIT_DOCUMENT_FOLDER : HIDDEN_DOCUMENT_FOLDER
}

/** searchDocumentFolder, after making sure git ignores that folder. */
export function ignoredSearchDocumentFolder(root: string): string {
  const folder = searchDocumentFolder(root)
  if (folder === HIDDEN_DOCUMENT_FOLDER) {
    const common = gitCommonDir(root)
    if (common) excludeHiddenFolder(common)
  }
  return folder
}
