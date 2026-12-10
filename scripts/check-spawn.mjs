// Only plugin/src/process.ts may start processes. On Windows a CLI may ship as
// a .cmd file that execFile/spawn cannot start (ENOENT/EINVAL); processExecutor
// falls back to cmd.exe. Every program (the orca CLI, ripgrep, git) goes
// through it.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const root = join(import.meta.dirname, '..', 'plugin')
const allowed = new Set(['src/process.ts'])
const scanned = ['src', 'editor']
const pattern = /\bfrom\s+['"](node:)?child_process['"]|\brequire\(\s*['"](node:)?child_process['"]\s*\)/

const offenders = []
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full)
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.\w+$/.test(name)) {
      const rel = relative(root, full).split(sep).join('/')
      if (!allowed.has(rel) && pattern.test(readFileSync(full, 'utf8'))) offenders.push(rel)
    }
  }
}
for (const dir of scanned) walk(join(root, dir))

if (offenders.length) {
  console.error(
    'child_process used outside plugin/src/process.ts:\n' +
      offenders.map((f) => `  plugin/${f}`).join('\n') +
      '\nStart programs with processExecutor() from src/process.ts (handles .cmd on Windows).'
  )
  process.exit(1)
}
console.log('check:spawn ok')
