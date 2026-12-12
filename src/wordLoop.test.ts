import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { commentsOf } from '../scripts/name-guard.mjs'
import { LOOP_WORD } from './model/loopLogic'

/**
 * A connector from a shape to itself is not called a loop where a person or an agent reads: its button says
 * "Logic", and a sentence says "a connector from a shape to itself". The word "loop" belongs to the loop that a
 * person pulls out of a shape. Held by the sources: the word in a text of the app, the server, the command line,
 * the MCP process, a page or the skill is red, but in a file of the list below, which says what its word means.
 *
 * What is read: the texts between quotation marks of a source file (a .tsx file whole, for the text of its
 * elements), and every line of any other file. Not read: comments, tests, and a word that is part of an id
 * (`loop.while`, `agent-loop`, `'loop'`).
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WALKED = ['src', 'cli', 'mcp', 'server', 'skills', 'docs', 'README.md']
const SOURCE = /\.[cm]?[jt]sx?$/
const ELEMENTS = /\.[jt]sx$/
const TEST = /\.test\.[cm]?[jt]sx?$/
/** A page of docs/ itself: the design documents under it are history. */
const READ = (file: string) => !TEST.test(file) && (!file.startsWith('docs/') || /^docs\/[^/]+\.md$/.test(file))

/** The word as a sentence says it: not within an id, a path or a name of several words joined by a mark. */
const WORD = /(?<![\w.\-/$])loop(?:s|ed|ing)?(?![\w\-/]|\.[\w$]|:\S)/gi

/** A file that says the word of something else: why, and, where the file also speaks of connectors, the only phrases it may say it in. */
interface Kept {
  why: string
  only?: RegExp
}

const kept = (why: string, files: string[], only?: RegExp): [string, Kept][] => files.map((file) => [file, { why, only }])

const KEPT: Record<string, Kept> = Object.fromEntries([
  ...kept('a word that is typed to find a command, not shown', ['src/commands/defs/loop.ts', 'src/commands/defs/insert.ts'], /keywords: 'loop /),
  ...kept('a word that is typed to find a command, not shown', ['src/ui/connectTo/words.ts'], /^export const KEYWORDS = /),
  ...kept('a line that doubles back on itself: the kind "loop" of the check', ['src/api/check.ts', 'src/scene/handles/bendRemoval.ts']),
  ...kept('a line that doubles back on itself: the kind "loop" of the check', ['docs/mcp.md'], /loops over itself/),
  ...kept('a line that doubles back on itself, and a ranking that leaves aside the connectors that lead back', ['docs/api.md'], /loops? over (?:itself|themselves)|loops aside/),
  ...kept('a ranking that leaves aside the connectors that lead back', ['skills/superglass/reference.md'], /loops aside/),
  ...kept('a line that doubles back on itself, and work that comes back for ever in a run', ['cli/commands/diagrams.ts', 'mcp/server.ts'], /connectors that loop|loops over itself|a loop without a limit/),
  ...kept('work that comes back in a run', ['src/factory/engine/simulate.ts', 'src/sim/bar/readout.ts']),
  ...kept('the names of shapes and of diagrams, and what an example says of an agent that goes round', [
    'skills/superglass/examples/ai-software-factory.md',
    'skills/superglass/examples/ai-software-factory.ops.json',
    'skills/superglass/examples/software-factory.md',
    'src/art/signs.json',
    'src/definition/map.json',
    'src/export/flat/testDiagrams.ts',
    'src/model/kept/shape-names.txt',
    'src/persistence/testing/old/dev-workflow.arch3d.json',
    'src/samples/factory/agentPlatformScenarios.ts',
  ]),
  ...kept('a film or a GIF that plays again', ['docs/ui-kit.md', 'src/commands/defs/file.ts', 'src/export/dialog/OptionsPanel.tsx', 'src/export/dialog/formats.ts', 'src/export/dialog/settings.ts', 'src/ui/tutorials/Clip.tsx']),
  ...kept('a closed outline, as three.js and an STL file say it', ['src/scene/nodes/NodeHighlight.tsx', 'src/solid/model/testing/figures.ts']),
  ...kept('the map of the code: the check, a run, outlines, films and the loops of a program', ['docs/ARCHITECTURE.md']),
  ...kept('the record of what changed: it says which word a connector from a shape to itself gave up', ['docs/changelog.md']),
  ...kept('the loop itself, the line from a shape out to another and back: its reader, its view, its testing sample and the checks of its fixtures', [
    'src/model/validate.ts',
    'src/persistence/testing/documents.ts',
    'src/samples/index.ts',
    'src/scene/homeLoops/HomeLoopsView.tsx',
  ]),
])

/** The source with every comment made blank, line breaks kept: a place in it is the same place in the file. */
function withoutComments(file: string, text: string): string {
  let code = text
  for (const [start, end] of commentsOf(text, { elements: ELEMENTS.test(file) }).comments) code = code.slice(0, start) + code.slice(start, end).replace(/[^\n]/g, ' ') + code.slice(end)
  return code
}

/**
 * Whether each letter of a source without comments stands between quotation marks. A text between ' or " ends
 * with its line; a template goes on over lines, and what stands in its `${}` is code again.
 */
function quoted(code: string): boolean[] {
  const inText: boolean[] = new Array(code.length).fill(false)
  // What the reader is inside of, innermost last: a quotation mark, or the depth of braces of a template's code.
  const inside: (string | number)[] = []
  for (let at = 0; at < code.length; at++) {
    const char = code[at]
    const top = inside.at(-1)
    if (typeof top === 'string') {
      if (char === '\\') at++
      else if (char === top || (char === '\n' && top !== '`')) inside.pop()
      else if (top === '`' && char === '$' && code[at + 1] === '{') {
        inside.push(0)
        at++
      } else inText[at] = true
    } else if (char === "'" || char === '"' || char === '`') inside.push(char)
    else if (typeof top === 'number' && char === '{') inside[inside.length - 1] = top + 1
    else if (top === 0 && char === '}') inside.pop()
    else if (typeof top === 'number' && char === '}') inside[inside.length - 1] = top - 1
  }
  return inText
}

/** Where a file says the word: the line's number and the line. */
function saidIn(file: string, text: string): { line: number; says: string }[] {
  const source = SOURCE.test(file)
  const read = source ? withoutComments(file, text) : text
  const inText = source && !ELEMENTS.test(file) ? quoted(read) : null
  const lines = new Map<number, string>()
  for (const found of read.matchAll(WORD)) {
    const alone = /['"`]/.test(read[found.index - 1] ?? '') && read[found.index - 1] === read[found.index + found[0].length]
    if (alone || (inText && !inText[found.index])) continue
    const line = read.slice(0, found.index).split('\n').length
    lines.set(line, text.split('\n')[line - 1].trim())
  }
  return [...lines].map(([line, says]) => ({ line, says }))
}

/** The files that are read, each with where it says the word: by git's own list, with the files that git does not hold yet and does not leave out. */
function walked(): Map<string, { line: number; says: string }[]> {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...WALKED], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const files = listed.split('\0').filter((file) => file !== '' && READ(file) && existsSync(join(ROOT, file)))
  return new Map(files.sort().map((file) => [file, saidIn(file, readFileSync(join(ROOT, file), 'utf8'))]))
}

describe('the word loop', () => {
  const SAID = walked()

  it('reads a text between quotation marks and not a comment, an id or code', () => {
    expect(saidIn('a.ts', "const loop = 'a loop' // the loop\nrun('loop.while', 'loop', `Loops ${loop.id} of an agent-loop`)")).toEqual([
      { line: 1, says: "const loop = 'a loop' // the loop" },
      { line: 2, says: "run('loop.while', 'loop', `Loops ${loop.id} of an agent-loop`)" },
    ])
    expect(saidIn('a.ts', "const loop = loops[0] // a loop\nrun('loop.while', 'loop', loop)")).toEqual([])
    expect(saidIn('a.md', 'Call `loop.while`, not a loop.')).toEqual([{ line: 1, says: 'Call `loop.while`, not a loop.' }])
  })

  it('no sentence that a person or an agent reads calls a connector from a shape to itself a loop: a file that says the word of something else is in the list with what it means', () => {
    // Reading nothing is no pass: the walk holds the app, the server, the command line, the MCP process, a page and the skill.
    expect([...SAID.keys()]).toEqual(expect.arrayContaining(['src/api/ops.ts', 'server/agent/context.ts', 'cli/vocabulary.ts', 'mcp/server.ts', 'docs/api.md', 'README.md', 'skills/superglass/reference.md']))
    const red = [...SAID].flatMap(([file, said]) => said.filter(({ says }) => !(file in KEPT) || KEPT[file].only?.test(says) === false).map(({ line, says }) => `${file}:${line}: ${says.slice(0, 200)}`))
    expect(red).toEqual([])
  })

  it('the button of a connector from a shape to itself does not say the word', () => {
    expect(LOOP_WORD).not.toMatch(/loop/i)
  })

  it('every file of the list still says the word: a file that has left it leaves the list', () => {
    expect(Object.keys(KEPT).filter((file) => (SAID.get(file) ?? []).length === 0)).toEqual([])
  })
})
