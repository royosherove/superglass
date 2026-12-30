import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LOOP_WORD } from './model/loopLogic'
import { ELEMENTS, quoted, withoutComments } from './testing/quotedTexts'

/**
 * A connector from a shape to itself is not called a loop where a person or an agent reads: its button says
 * "Logic", and a sentence says "a connector from a shape to itself". The word "loop" belongs to the loop that a
 * person pulls out of a shape. Held by the sources: the word in a text of the app, the server, the command line,
 * the MCP process, a page or the skill is red, but in a file of the list below, which says what its word means,
 * and in an example of the loops, which says it of the loop itself.
 *
 * What is read: the texts between quotation marks of a source file (a .tsx file whole, for the text of its
 * elements), and every line of any other file. Not read: comments, tests, and a word that is part of an id
 * (`loop.while`, `agent-loop`, `'loop'`).
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WALKED = ['src', 'cli', 'mcp', 'server', 'skills', 'docs', 'README.md']
const SOURCE = /\.[cm]?[jt]sx?$/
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

/** The page that a release writes anew: it may say the word and it may leave it, and it stays in the list. */
const WRITTEN_ANEW = 'docs/changelog.md'

const KEPT: Record<string, Kept> = Object.fromEntries([
  ...kept('a word that is typed to find a command, not shown', ['src/commands/defs/loop.ts', 'src/commands/defs/insert.ts'], /keywords: 'loop /),
  ...kept('a word that is typed to find a command, not shown', ['src/ui/connectTo/words.ts'], /^export const KEYWORDS = /),
  ...kept('a line that doubles back on itself: the kind "loop" of the check', ['src/api/check.ts', 'src/scene/handles/bendRemoval.ts']),
  ...kept('a line that doubles back on itself: the kind "loop" of the check', ['docs/mcp.md'], /loops over itself|a loop from one shape out to another and back|names the row Loops/),
  ...kept('a line that doubles back on itself', ['docs/api.md'], /the row Loops is shown|layer or a loop of the id|layer or loop takes the id|loops? over (?:itself|themselves)|A \*\*loop\*\* is named|`h1…` loops|connectors and loops that go with them|a `removeLoop`'s loop|[Tt]heir connectors and their loops|where a loop went|A loop is a thing of its own|no other loop$|Added a loop from|a second loop from the same home|loop to n4 "Orders" and back|one line per loop that starts|Updated the loop|loop by <|a loop has no room|has a loop picked|picks that one loop|\| a loop \||A loop whose home and end are both wrapped|a loop of which only one of the two is wrapped|`1 loop was let go|the loops of the diagram$|\(a loop at the$|a loop past the 2,000|A loop between two copied shapes|loops came with the copies|A loop whose home and end both move|a loop of which only one of the two moves|the loops that were let go/),
  ...kept('the loop itself: how an operation names one', ['skills/superglass/shape-operations.md', 'skills/superglass/connector-operations.md', 'skills/superglass/large-diagrams.md', 'skills/superglass/read-an-outline.md', 'skills/superglass/show-the-view.md'], /names the row Loops|A loop runs from one shape|`h1…` loops|A loop is a thing of its own|a loop that has no room|\| a loop \||a loop between two of them goes inside|the loops inside come out with their shapes|A loop between two copied shapes/),
  ...kept('the loop itself, the line from a shape out to another and back: how an agent names one and which operation adds it', ['skills/superglass/SKILL.md'], /arrowheads on loops moving|\*\*loops\*\* by id|`h1…` loops|A loop \(`addLoop` with `home` and `end`\) runs from one shape/),
  ...kept('the loop itself, the line from a shape out to another and back: the row Loops of the colour legend, named to keep its arrowheads moving', ['docs/cli.md', 'docs/live-feed.md'], /names the row Loops/),
  ...kept('the loop itself, the line from a shape out to another and back: the one that lit up under a resting pointer, as a video of a recording draws it', ['docs/record-videos.md'], /A loop that lit up while the pointer rested/),
  ...kept('the loop itself, the line from a shape out to another and back: the tip of the row Loops of the colour legend, and what a refusal calls that row', ['src/workMark/words.ts'], /Show only the loops/),
  ...kept('the loop itself, the line from a shape out to another and back: a finding of the check, said to a person', ['src/ui/connectors/arrange/foundSaid.ts'], /has no room/),
  ...kept('the loop itself, the line from a shape out to another and back: the tip of the row Loops of the colour legend, and what a refusal calls that row', ['src/sim/flowNamed.ts'], /'the loops'/),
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
  ...kept('what a pack that comes with the app says of itself: the cycle of an agent, and a person whom an agent waits on', ['src/extend/packs/shippedSmallFiles.kept.txt']),
  ...kept('the record of what changed: it may say which word a connector from a shape to itself gave up', [WRITTEN_ANEW]),
  ...kept('the loop itself, the line from a shape out to another and back: the picked one in the status line, why a hand makes none, and what is said while an end of one or a square of its width is dragged and after', ['src/ui/chrome/hints.ts'], /Loop from |a loop from |No more loops fit|No room for a loop |No loop between |to make the loop|makes a loop|the loop there|the loop at |of the loop is on |The loop no longer passes |a thinner loop/),
  ...kept('the loop itself, the line from a shape out to another and back: what the plate of a square that sets its width says where another one holds it', ['src/scene/handles/readoutText.ts'], /held by another loop/),
  ...kept('the loop itself, the line from a shape out to another and back: the words of the command that adds one', ['src/commands/defs/homeLoopWords.ts']),
  ...kept('the loop itself, the line from a shape out to another and back: what Play says where it has nothing to play', ['src/factory/words/nothingPlays.ts']),
  ...kept('the loop itself, the line from a shape out to another and back: the row of the sheet of shortcuts for the drag that makes one', ['src/commands/cheatsheet/model.ts'], /Makes a loop from |makes a loop|loop out back round/),
  ...kept('the loop itself, the line from a shape out to another and back: why the command that adds one stands where it does in the list', ['src/commands/palette/firstRows.ts', 'src/commands/palette/stepsAside.ts'], /adds a loop|the loop that runs from one shape/),
  ...kept('the loop itself, the line from a shape out to another and back: what Delete says of the picked one', ['src/factory/words/deleted.ts'], /'the loop'/),
  ...kept('the loop itself, the line from a shape out to another and back: what its three operations answer and why they lay none', ['src/api/homeLoopSaid.ts']),
  ...kept('the loop itself, the line from a shape out to another and back: how many of them a wrap or an Unwrap let go', ['src/model/homeLoopTravel.ts']),
  ...kept('the loop itself, the line from a shape out to another and back: which operation the agent of the chat lays one with', ['server/agent/context.ts'], /asks for a loop between two shapes/),
  ...kept('the loop itself, the line from a shape out to another and back: how a sentence of the flags names one that somebody else changed', ['src/flags/words.ts'], /the loop from /),
  ...kept('the loop itself, the line from a shape out to another and back: the rows of its three operations', ['cli/vocabulary.ts'], /(?:add|change|remove) a loop|loop at the home|loop! \(id/),
  ...kept('the loop itself, the line from a shape out to another and back: the line of an operation whose answer brings no sentence', ['cli/format.ts'], /(?:added|updated|removed) loop \$/),
  ...kept('the loop itself, the line from a shape out to another and back: its reader, its testing sample and the checks of its fixtures', [
    'src/model/validate.ts',
    'src/persistence/testing/documents.ts',
    'src/samples/index.ts',
    'src/samples/testing.ts',
  ]),
  ...kept('the loop itself, the line from a shape out to another and back: what it is called in a saved SVG, PDF or deck', ['src/export/flat/homeLoops.ts'], /Loop from /),
  ...kept('the loop itself, the line from a shape out to another and back: the tab that shows it', ['src/samples/categories.ts']),
  ...kept('the loop itself, the line from a shape out to another and back: which of its two trips stands as its arch in the 3D view', ['src/ui/settings/LoopArchPart.tsx']),
  ...kept('the loop itself, the line from a shape out to another and back: the field by which its operations name one', ['src/persistence/kept/operation-fields.txt'], /^(?:remove|update)Loop loop\b/),
])

/** The folder of the loop examples: a file there may say the word of the loop itself, and adds no line to the list above. Still red there: a line that also says "to itself" or "to themselves", the words of a connector from a shape to itself. */
const LOOP_EXAMPLES = { under: 'src/samples/loops/', why: 'the loop itself, the line from a shape out to another and back: the examples that show it, and their kit', never: /\bto (?:itself|themselves)\b/i }
const inLoopExamples = (file: string) => file.startsWith(LOOP_EXAMPLES.under)

/** Whether a line of a file that says the word is red. */
const isRed = (file: string, says: string): boolean => (file in KEPT ? KEPT[file].only?.test(says) === false : !inLoopExamples(file) || LOOP_EXAMPLES.never.test(says))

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
    expect([...SAID.keys()]).toEqual(expect.arrayContaining(['src/api/ops.ts', 'server/agent/context.ts', 'cli/vocabulary.ts', 'mcp/server.ts', 'docs/api.md', 'README.md', 'skills/superglass/connector-operations.md']))
    const red = [...SAID].flatMap(([file, said]) => said.filter(({ says }) => isRed(file, says)).map(({ line, says }) => `${file}:${line}: ${says.slice(0, 200)}`))
    expect(red).toEqual([])
  })

  it('an example of the loops may say the word with no line of the list, but not of a connector from a shape to itself, and not from one folder up', () => {
    const text = "export const title = 'The loop that runs the tests again'\nexport const wrong = 'a loop from a shape to itself'"
    const redLines = (file: string) => saidIn(file, text).filter(({ says }) => isRed(file, says)).map(({ line }) => line)
    expect(redLines('src/samples/loops/madeUp.ts')).toEqual([2])
    expect(redLines('src/samples/madeUp.ts')).toEqual([1, 2])
  })

  it('the button of a connector from a shape to itself does not say the word', () => {
    expect(LOOP_WORD).not.toMatch(/loop/i)
  })

  it('every file of the list but the record of what changed still says the word, and so does a file of the folder of the loop examples: what has left the word leaves the list', () => {
    const silent = (file: string) => (SAID.get(file) ?? []).length === 0
    expect(Object.keys(KEPT).filter((file) => file !== WRITTEN_ANEW && silent(file))).toEqual([])
    expect([...SAID.keys()].filter((file) => inLoopExamples(file) && !silent(file))).not.toEqual([])
  })
})
