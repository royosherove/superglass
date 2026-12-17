import { parseAst } from 'vite'
import { describe, expect, it } from 'vitest'
import { goesBack } from './testing/goesBack'

/**
 * THE PATTERNS THAT A STRANGER'S LETTERS MEET BEFORE A FILE IS READ, HELD AS SOURCE. This row runs everywhere,
 * the check of the host too: it reads the patterns and runs none of them on a file. Every source file that a row of the two lists is made
 * of is read: the row of every folder, in the list or waiting for its line, the two lists, the teller, and every file that
 * one of them reaches by an import that is there when the page starts. The reader of a format, which its row
 * loads when the first file comes, is not a part of this: its own rows hold it.
 */

const SOURCES = import.meta.glob<string>(['/src/**/*.ts', '!/src/**/*.test.ts'], { query: '?raw', import: 'default' })
/** Where the reading begins: the row of every folder, the two lists, and the teller that asks them. */
const FROM = Object.keys(SOURCES).filter((path) => /^\/src\/(?:import\/(?:[^/]+\/format|formats|neverRead)|drop\/tell)\.ts$/.test(path))

/** The file that an import names, where it is a source file of the app. */
function named(from: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.')) return undefined
  const parts = from.split('/').slice(0, -1)
  for (const part of specifier.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.') parts.push(part)
  }
  const path = parts.join('/')
  return [`${path}.ts`, `${path}/index.ts`].find((file) => file in SOURCES)
}

interface Read {
  /** The files that a file names in an import or an export that brings code. */
  names: string[]
  /** Every pattern that is written in the file: its source and its flags. */
  patterns: Array<[source: string, flags: string]>
  /** How many patterns the file makes while it runs: such a pattern has no source to read. */
  made: number
}

/** A node of the parsed file, as far as this row reads one. */
interface Node {
  type: string
  regex?: { pattern: string; flags: string }
  callee?: { type: string; name?: string }
  source?: { value: string } | null
  importKind?: string
  exportKind?: string
}

/** What the parser of the build finds in a file. */
function readOf(path: string, text: string): Read {
  const read: Read = { names: [], patterns: [], made: 0 }
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk)
    if (typeof value !== 'object' || value === null) return
    const node = value as Node
    if (node.type === 'Literal' && node.regex) read.patterns.push([node.regex.pattern, node.regex.flags])
    if ((node.type === 'NewExpression' || node.type === 'CallExpression') && node.callee?.type === 'Identifier' && node.callee.name === 'RegExp') read.made += 1
    const brings = /^(?:ImportDeclaration|ExportAllDeclaration|ExportNamedDeclaration)$/.test(node.type) && node.importKind !== 'type' && node.exportKind !== 'type'
    const file = brings && node.source ? named(path, node.source.value) : undefined
    if (file) read.names.push(file)
    Object.values(node).forEach(walk)
  }
  walk(parseAst(text, { lang: 'ts' }, path))
  return read
}

/** Every file that the rows are made of, each read once. */
async function reached(): Promise<Map<string, Read>> {
  const read = new Map<string, Read>()
  const left = [...FROM]
  for (let path = left.pop(); path !== undefined; path = left.pop()) {
    if (read.has(path)) continue
    const one = readOf(path, await SOURCES[path]())
    read.set(path, one)
    left.push(...one.names)
  }
  return read
}

describe('the patterns of the rows of both lists, read as source', () => {
  it.each([
    ['^(a*)*b', 'a repeat without a bound holds a repeat without a bound'],
    ['(?:\\w+\\s?)+$', 'a repeat without a bound holds a repeat without a bound'],
    ['^(?:x(?:\\d{2,}|y))+z', 'a repeat without a bound holds a repeat without a bound'],
    ['^(?:a|ab)*c', 'a repeat without a bound holds a choice whose branches can begin alike'],
    ['(?:[a-f]|\\w|-)+!', 'a repeat without a bound holds a choice whose branches can begin alike'],
    ['^(?:graph|)*x', 'a repeat without a bound holds a choice whose branches can begin alike'],
    ['^(?=(?:a|a)*b)a', 'a repeat without a bound holds a choice whose branches can begin alike'],
    ['^(a', 'it cannot be read: a group is left open'],
    ['a)', 'it cannot be read: a bracket closes nothing'],
  ])('finds the form that goes back in a pattern of the row\'s own: %s', (source, why) => {
    expect(goesBack(source)).toBe(why)
  })

  it('finds a choice that begins alike only by the flag that folds the case', () => {
    expect([goesBack('^(?:a|A)*b'), goesBack('^(?:a|A)*b', 'i')]).toEqual([null, 'a repeat without a bound holds a choice whose branches can begin alike'])
  })

  it.each(['^\\s*(?:graph|flowchart)\\b', '^(?:ab|cd)*e', 'a*b+c{2,}', '^(?:a{1,3}b)*c', '^(?:<\\?xml[^>]*>)?\\s*<mxfile\\b', '^[\\]*+]+$', '(?<name>a|b)+\\k<name>', '^(?:\\\\.|[^\\\\"])*"'])(
    'finds neither form in a pattern that only walks: %s',
    (source) => {
      expect(goesBack(source)).toBeNull()
    },
  )

  it('hold no pattern that can go back without a bound, and make no pattern while they run', async () => {
    const read = await reached()
    const faults = [...read].flatMap(([path, { patterns, made }]) => [
      ...patterns.flatMap(([source, flags]) => {
        const why = goesBack(source, flags)
        return why ? [`${path}: /${source}/${flags}: ${why}`] : []
      }),
      // A file of the import folder writes its patterns out: one that is made while the file runs has no source to read.
      ...(made > 0 && path.startsWith('/src/import/') ? [`${path}: makes ${made} patterns while it runs`] : []),
    ])
    expect(faults).toEqual([])
    // Every row was read, and patterns were found to read.
    for (const path of FROM) expect(read.has(path), path).toBe(true)
    expect(FROM.length).toBeGreaterThan(2)
    expect([...read.values()].reduce((sum, { patterns }) => sum + patterns.length, 0)).toBeGreaterThan(20)
  })
})
