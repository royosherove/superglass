import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The one reader of what a source file imports, for the tests that hold a rule by it: which folder may import
 * which (`src/layering.test.ts`), and the few that hold more of a file than a folder's rule (the whole closures
 * of the two pure faces in `src/factory/lucks/index.test.ts` and `src/factory/simulate/index.test.ts`, the
 * traces' own list in `src/factory/traces/words.test.ts`). It reads the text and loads nothing, so it reads more
 * than the compiler does: a line of a comment or of a string that holds an import is read as one, and a type
 * that is asked for with `import(…)` (`typeof import(…)`, `import(…).Kind`) as a lazy import that runs. The one
 * statement it does not read names by a string what it takes (`{ 'a b' as c }`). Every path it takes or gives is
 * from the repository's root (`src/factory/lucks/index.ts`).
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

// The pieces of a statement, as texts of regular expressions. A comment ends where it first can, so that no text
// is read in two ways: a list of fifty names with a comment each is read as fast as one without.
const LINE_COMMENT = String.raw`//[^\n]*$`
const BLOCK_COMMENT = String.raw`/\*(?:[^*]|\*(?!/))*\*/`
const COMMENT = `${LINE_COMMENT}|${BLOCK_COMMENT}`
/** Where a statement may be broken: white space or a comment. */
const GAP = `(?:\\s|${COMMENT})`
/** Where a statement begins: at the start of its line or behind the statement before it, comments before it apart. */
const BEGINS = `(?:^|[;}])[ \\t]*(?:${BLOCK_COMMENT}[ \\t]*)*`
/** The word that makes a line one of types alone; a default import named `type` is none (`import type, { a }`). */
const TYPES_ALONE = `(type(?:${GAP}+|(?=[{*])))?`
const FROM = String.raw`['"]([^'"]+)['"]`

const IMPORT = new RegExp(String.raw`${BEGINS}import\b${GAP}*${TYPES_ALONE}(?:((?:[\w*{},$]|${GAP})+?)${GAP}*\bfrom\b${GAP}*)?${FROM}`, 'gm')
const PASSED_ON = new RegExp(String.raw`${BEGINS}export\b${GAP}*${TYPES_ALONE}(\*(?:${GAP}*as${GAP}+\w+)?|\{(?:${COMMENT}|[^}/]|/(?![/*]))*\})${GAP}*\bfrom\b${GAP}*${FROM}`, 'gm')
const LAZY = new RegExp(String.raw`\bimport\(${GAP}*${FROM}${GAP}*\)`, 'gm')

/** One line of a file that imports, or passes on, from elsewhere. */
export interface Import {
  /** As it is written: `../engine`, `react`. */
  from: string
  /** False for a line of types alone (`import type`, `export type`): nothing of it is there when the code runs. */
  runs: boolean
  /** What the line takes, as it is written but for its comments: `{ FactoryLens }`, `* as face`; nothing where it only loads. */
  takes: string
}

/** What a file imports and exports from elsewhere, a lazy `import()` among it. */
export function importsOf(file: string): Import[] {
  return importsIn(readFileSync(resolve(ROOT, file), 'utf8'))
}

/** The same of a source text: every statement that begins with `import` or `export … from`, and every `import()`. */
export function importsIn(text: string): Import[] {
  const found: Import[] = []
  for (const match of text.matchAll(IMPORT)) found.push({ from: match[3], runs: !match[1], takes: asWritten(match[2]) })
  for (const match of text.matchAll(PASSED_ON)) found.push({ from: match[3], runs: !match[1], takes: asWritten(match[2]) })
  for (const match of text.matchAll(LAZY)) found.push({ from: match[1], runs: true, takes: '' })
  return found
}

/** The file a relative specifier names; null for a package. */
export function fileOf(from: string, importer: string): string | null {
  if (!from.startsWith('.')) return null
  const base = resolve(ROOT, dirname(importer), from)
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts'), resolve(base, 'index.tsx')]) {
    if (existsSync(candidate) && /\.[a-z]+$/.test(candidate)) return fromRoot(candidate)
  }
  return fromRoot(base)
}

/** What is loaded when a file is. Beside each thing that is no TypeScript stands one file that names it. */
export interface Loaded {
  /** The files of TypeScript, the entry among them, sorted. */
  files: string[]
  /** The packages, each by the name it is imported under. */
  packages: Map<string, string>
  /** The other files (a stylesheet, a picture, JSON), each by its path. */
  others: Map<string, string>
}

/** Everything that is loaded when the entry is: what it imports and what those import, lines of types alone apart. */
export function loadedWith(entry: string): Loaded {
  const files = new Set<string>([entry])
  const packages = new Map<string, string>()
  const others = new Map<string, string>()
  const queue = [entry]
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    for (const { from, runs } of importsOf(file)) {
      if (!runs) continue
      const next = fileOf(from, file)
      if (next === null) packages.set(from, file)
      else if (!isTypeScript(next)) others.set(next, file)
      else if (!files.has(next)) {
        files.add(next)
        queue.push(next)
      }
    }
  }
  return { files: [...files].sort(), packages, others }
}

/** The source files under a folder, its subfolders' too, sorted: TypeScript that is no test. */
export function sourcesOf(folder: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(resolve(ROOT, folder), { withFileTypes: true })) {
    const path = `${folder}/${entry.name}`
    if (entry.isDirectory()) found.push(...sourcesOf(path))
    else if (isTypeScript(path) && !/\.test\.tsx?$/.test(path)) found.push(path)
  }
  return found.sort()
}

/** A clause of names on one line, however it was broken over several, without the comments among the names. */
function asWritten(clause: string | undefined): string {
  return (clause ?? '').replace(new RegExp(COMMENT, 'gm'), ' ').replace(/\s+/g, ' ').trim()
}

function isTypeScript(path: string): boolean {
  return /\.tsx?$/.test(path)
}

function fromRoot(path: string): string {
  return relative(ROOT, path).replace(/\\/g, '/')
}
