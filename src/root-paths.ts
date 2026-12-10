// Paths against the workspace root, for the handlers that take a path from the
// tab (open, preview) or write under the root (Ctrl+Shift+F, closeSearch).
import { realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'

/** The real absolute form of a path, so short (8.3) names and links compare equal; the path itself when it does not exist. */
export function realRoot(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

/** `path` (relative to `root`) names something inside the root: not absolute, not the root itself, never climbing out with `..`. */
export function insideRoot(root: string, path: string): boolean {
  if (!path || isAbsolute(path) || /^[a-zA-Z]:/.test(path)) return false
  const rel = relative(root, resolve(root, path))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}
