import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * No two modules of one folder have names that differ only in capital letters.
 *
 * Linux keeps `AwsDoor.tsx` and `awsDoor.ts` apart; the filesystems of macOS and Windows do not tell capitals
 * apart. An import is written without its extension (`./AwsDoor`), and the bundler tries the script extensions
 * in turn: where capitals do not count, `./AwsDoor.ts` is answered by `awsDoor.ts`, the wrong module, and the
 * build fails there while it passes here (the owner met it on a Mac, 25 November 2026). So within a folder the
 * names of what an import can reach differ by more than their capitals: a module (its name without the script
 * extension), and a folder that has an index (an import of such a folder by its bare name reaches that index;
 * a folder without one is only ever a part of a longer path, so `Stage.tsx` beside `stage/` is safe).
 *
 * A component beside its own sheet (`Legend.tsx`, `legend.css`) is no such pair: a sheet is imported with its
 * extension. And no two entries of a folder are the same name but for capitals, whatever they are: git cannot
 * hold both on such a filesystem.
 */

const ROOT = path.resolve(__dirname, '..')
/** The folders that hold source. */
const SOURCE = ['src', 'server', 'cli', 'mcp', 'scripts', 'e2e']
/** What an import without an extension can be answered by. */
const SCRIPT = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|json)$/
const SKIPPED = new Set(['node_modules', 'dist', 'dist-server'])

/** The names in `taken` that differ from one another only in capital letters, as "a | b" for each such group. */
export function alikeButForCapitals(taken: readonly string[]): string[] {
  const groups = new Map<string, Set<string>>()
  for (const name of taken) {
    const key = name.toLowerCase()
    groups.set(key, (groups.get(key) ?? new Set()).add(name))
  }
  return [...groups.values()].filter((names) => names.size > 1).map((names) => [...names].sort().join(' | '))
}

interface Folder {
  folder: string
  files: string[]
  folders: string[]
}

/** Every folder under a source folder, with what it holds. */
function* folders(folder: string): Generator<Folder> {
  const entries = readdirSync(path.join(ROOT, folder), { withFileTypes: true }).filter((entry) => !SKIPPED.has(entry.name))
  const inside = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  yield { folder, files: entries.filter((entry) => entry.isFile()).map((entry) => entry.name), folders: inside }
  for (const name of inside) yield* folders(path.join(folder, name))
}

/** A module's name as an import writes it: without its script extension. Null for what no such import reaches. */
const moduleName = (file: string): string | null => (SCRIPT.test(file) ? file.replace(SCRIPT, '') : null)

/** True where an import of the folder by its bare name reaches something: it has an index. */
const hasIndex = (folder: string): boolean => readdirSync(path.join(ROOT, folder)).some((name) => moduleName(name) === 'index')

/** What an import without an extension can reach in a folder: its modules, and its folders that have an index. */
function reached({ folder, files, folders: inside }: Folder): string[] {
  const modules = files.map(moduleName).filter((name): name is string => name !== null)
  return [...new Set([...modules, ...inside.filter((name) => hasIndex(path.join(folder, name)))])]
}

describe('the names of modules, on a filesystem that does not tell capitals apart', () => {
  it('finds names that differ only in capital letters, and no others', () => {
    expect(alikeButForCapitals(['AwsDoor', 'awsDoor', 'aws', 'Legend'])).toEqual(['AwsDoor | awsDoor'])
    expect(alikeButForCapitals(['Legend', 'legends', 'legend.css'])).toEqual([])
  })

  it('no import without an extension can be answered by a second module of its folder', () => {
    const found: string[] = []
    for (const top of SOURCE) {
      for (const each of folders(top)) {
        for (const pair of alikeButForCapitals(reached(each))) found.push(`${each.folder}: ${pair}`)
      }
    }
    expect(found).toEqual([])
  })

  it('no two entries of a folder are one name but for capitals', () => {
    const found: string[] = []
    for (const top of SOURCE) {
      for (const { folder, files, folders: inside } of folders(top)) {
        for (const pair of alikeButForCapitals([...files, ...inside])) found.push(`${folder}: ${pair}`)
      }
    }
    expect(found).toEqual([])
  })
})
