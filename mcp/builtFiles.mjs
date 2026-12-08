// What a built folder of the Node side (dist-server/, or a release's copy of it) imports of its own files.
// Pure reading: nothing is run and nothing is written. Read by mcp/built.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** A file named when the file that names it is read: `from "./x.js"`, `import "./x.js"`. */
const AT_START = /(?:\bfrom|\bimport)\s*["'](\.\.?\/[^"']+)["']/g
// Before the name in a call: white space and the comments a bundler keeps there (`@vite-ignore`).
const BEFORE_NAME = /\s*(?:\/\*[\s\S]*?\*\/\s*)*/.source
// A relative name, in either quote or in backticks.
const RELATIVE = /["'`](\.\.?\/[^"'`]+)["'`]/.source
const lateBy = (opens, closes = '') => new RegExp(opens + BEFORE_NAME + RELATIVE + closes, 'g')
/** A file of the folder named LATE, by each of the three ways a running process can ask for one. */
const LATE = [
  lateBy(/\bimport\(/.source, /\s*\)/.source),
  lateBy(/\bnew Worker\(/.source),
  lateBy(/\bnew URL\(/.source, /\s*,\s*import\.meta\.url\s*\)/.source),
]

function named(text, pattern) {
  return [...text.matchAll(pattern)].map((match) => match[1])
}

/**
 * Every relative name in the folder's JavaScript, as `<file> -> <name>`: `imports` all of them, `missing` those
 * that name a file that is not there, `late` those a process asks for after it has started.
 */
export function builtImports(folder) {
  const imports = []
  const missing = []
  const late = []
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.js')).sort()) {
    const text = readFileSync(path.join(folder, file), 'utf8')
    const lateNames = LATE.flatMap((pattern) => named(text, pattern))
    for (const name of [...named(text, AT_START), ...lateNames]) {
      const line = `${file} -> ${name}`
      imports.push(line)
      if (!existsSync(path.resolve(folder, name))) missing.push(line)
    }
    late.push(...lateNames.map((name) => `${file} -> ${name}`))
  }
  return { imports, missing, late }
}
