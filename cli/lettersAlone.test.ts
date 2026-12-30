import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { describeCheck } from '../src/api'
import type { CheckReport, FactoryProblemInfo } from '../src/api'
import { showLines } from '../src/api/fields'
import { toFixText } from './commands/diagrams'
import { jsonSaid } from './format'
import type { Io } from './io'
import { COMMANDS, run } from './run'

/**
 * A drawing that a person was sent may hold, in a label, a name or a fact, a mark that turns the order of a
 * line, a mark of no width or a letter that no person sees. Whatever the command line writes as text it writes
 * in letters alone (`showLines`): an answer, a warning, a refusal, and a sentence that a command writes to a
 * stream itself. A drawing with no such mark is answered to the letter as its commands say it.
 */

const mark = (point: number): string => String.fromCodePoint(point)

/** Turns the order of the letters after it; ends that turn; takes no width. */
const [TURN, TURN_ENDS, NO_WIDTH] = [mark(0x202e), mark(0x202c), mark(0x200b)]

/** Those three, a filler that reads as a blank, and a letter that no person sees: a tag, which is written with two halves. */
const UNSEEN = `${TURN}${TURN_ENDS}${NO_WIDTH}${mark(0x3164)}${mark(0xe0100)}`

/** A control after DEL, which a terminal obeys: the reader of a file refuses a fact of such a name, and its warning says the name back. */
const CONTROL = mark(0x9b)

/** A walk runs each command on a drawing with three layers and a scenario, some of them twice. */
const LONG_WALK = 120_000

const folders: string[] = []

async function ownFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'letters-alone-'))
  folders.push(folder)
  return folder
}

/** What a command line writes on its two streams, as text and as bytes, in a folder of its own with no server to ask. */
async function said(args: string[], folder: string): Promise<{ out: string; err: string; bytes: Buffer }> {
  const out: string[] = []
  const err: string[] = []
  const bytes: Uint8Array[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: (some) => bytes.push(some), readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: folder, home: folder }
  await run(args, io)
  return { out: out.join('\n'), err: err.join('\n'), bytes: Buffer.concat(bytes) }
}

/** A diagram file with one shape, as a person is sent one: the label stands in the file as it is given. */
async function drawingOf(label: string): Promise<string> {
  const folder = await ownFolder()
  const file = path.join(folder, 'sent.superglass.json')
  await said(['new', 'Sent', '--file', file], folder)
  // An agent: by it the drawing says how work runs, and what is left to fix as a factory is listed.
  await said(['add-shape', file, '--concept', 'agent', '--label', 'Payments'], folder)
  await writeFile(file, (await readFile(file, 'utf8')).replace('"Payments"', JSON.stringify(label)))
  return file
}

afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

describe('"check" without --json', () => {
  it('writes a mark that turns the order of a line and a mark of no width of a label as escapes where it says what is left to fix as a factory', async () => {
    const file = await drawingOf(`RLO${TURN}evil${TURN_ENDS} ZWSP${NO_WIDTH} end`)
    const { out } = await said(['check', file], path.dirname(file))
    const toFix = out.slice(out.indexOf('As a factory, to fix'))
    expect(toFix).toContain('Nothing starts work. RLO\\u202eevil\\u202c ZWSP\\u200b end is standing in as the start.')
    expect(toFix).toContain('"Add a trigger in front of RLO\\u202eevil\\u202c ZWSP\\u200b end"')
    expect(showLines(out)).toBe(out)
  })

  it('answers for a drawing with no such mark to the letter as the check and the factory say it: an emoji of several parts and Persian words stay', async () => {
    const label = `Team ${[0x1f469, 0x200d, 0x1f4bb].map(mark).join('')} ${mark(0x2764)}${mark(0xfe0f)} ${[0x633, 0x644, 0x627, 0x645].map(mark).join('')}`
    const file = await drawingOf(label)
    const report = JSON.parse((await said(['check', file, '--json'], path.dirname(file))).out) as CheckReport & { factory: FactoryProblemInfo[] }
    const { out } = await said(['check', file], path.dirname(file))
    expect(out).toBe(`${describeCheck(report).trimEnd()}${toFixText(report.factory)}`)
    expect(out).toContain(`Nothing starts work. ${label} is standing in as the start.`)
  })
})

/** The keys under which a drawing keeps a text that a person wrote. */
const TEXTS = new Set(['name', 'about', 'label', 'title', 'say', 'notes', 'text'])

/** The same value, with the marks in every text that a person wrote. */
function withMarks(value: unknown, key = ''): unknown {
  if (typeof value === 'string') return TEXTS.has(key) ? `${value.slice(0, 3)}${UNSEEN}${value.slice(3)}` : value
  if (Array.isArray(value)) return value.map((one) => withMarks(one, key))
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([inner, one]) => [inner, withMarks(one, inner)]))
  return value
}

/** What the walk reads of a drawing to name its parts. */
interface Drawing {
  nodes: Record<string, { factory?: object }>
  edges: Record<string, unknown>
  layers: Array<{ id: string }>
  factory: { scenarios: Array<{ id: string }> }
}

/**
 * What each command is given of the hostile drawing, one line for each way it is asked: with what is there, so
 * that it says the drawing's texts, and with what is not, so that its refusal names what there is.
 */
const WALKED: Record<string, ReadonlyArray<readonly string[]>> = {
  list: [['--dir', '<folder>']],
  show: [['<file>']],
  outline: [['<file>']],
  check: [['<file>']],
  threats: [['<file>']],
  response: [['<file>']],
  embed: [['<file>']],
  undo: [['<file>']],
  brand: [['from', 'walked', '--as', 'crumb', '--dir', '<folder>'], ['--dir', '<folder>'], ['show', 'crumb', '--dir', '<folder>'], ['remove', '<shape>', '--dir', '<folder>'], ['remove', 'crumb', '--dir', '<folder>']],
  delete: [['walked', '--dir', '<folder>']],
  open: [['<file>', '--print']],
  'add-layer': [['<file>', 'Above']],
  'rename-layer': [
    ['<file>', '<layer>', 'Renamed'],
    ['<file>', 'no such layer', 'Renamed'],
  ],
  'add-shape': [
    ['<file>', '--concept', 'service', '--label', 'Added'],
    ['<file>', '--concept', 'service', '--layer', 'no such layer'],
  ],
  connect: [
    ['<file>', '<shape>', '<other shape>'],
    ['<file>', 'no such shape', '<shape>'],
  ],
  'update-connector': [
    ['<file>', '<connector>', '--label', 'Sent'],
    ['<file>', 'no such connector', '--label', 'Sent'],
  ],
  explode: [['<file>', '<shape>'], ['<file>', 'no such shape']],
  layout: [['<file>']],
  apply: [['<file>', '<operations>']],
  sankey: [['<file>', '<table>'], ['<file>', '<table>', '--layer', 'no such layer']],
  factory: [['<file>'], ['<file>', '--scenario', 'no such scenario']],
  scenarios: [['<file>']],
  scenario: [['<file>', '<scenario>'], ['<file>', 'no such scenario']],
  run: [['<file>'], ['<file>', 'no such scenario']],
  export: [['<file>', '--format', 'svg', '--out', '-']],
  scaffold: [['<file>', '--dry-run']],
  'connect-agent': [['<file>', '--prompt']],
}

/** The commands that the walk leaves out, each with why. */
const NOT_WALKED: Record<string, string> = {
  new: 'makes a drawing of what is typed',
  files: 'lists the files that a workspace stores',
  'draw-from': 'reads a file that is no drawing',
  describe: 'asks an agent of a running app',
  view: 'speaks to a running app',
  live: 'speaks to a running app',
  pattern: 'makes a drawing of its own questions',
  example: 'says the examples that the app ships',
  screenshot: 'draws with a browser',
  catalogue: 'says the shapes that the app ships',
  extension: 'says what is added to the app',
  extend: 'says what can be added to the app',
  pack: 'reads the folder of a pack, which is no drawing',
  start: 'starts the app',
  doctor: 'looks at this computer',
  serve: 'starts a server',
  status: 'asks for a server',
  stop: 'stops a server',
  version: 'says its own version',
  update: 'asks a registry for a version',
  mcp: 'starts a server for an agent',
  skill: 'writes the skill of an agent',
  agent: 'asks an agent',
}

/** The exports that need no browser and are the same bytes each time: a deck (pptx) holds the time of its making. */
const EXPORTED = [
  ['--format', 'svg'],
  ['--format', 'json'],
  ['--format', 'md', '--what', 'factory'],
]

describe('the commands, on a drawing whose every text holds marks that no person sees', () => {
  let hostile: { folder: string; file: string; text: string; words: Record<string, string> }

  beforeAll(async () => {
    const folder = await ownFolder()
    await said(['pattern', 'make', 'ticket-to-production', '--dir', folder, '--id', 'walked'], folder)
    const file = path.join(folder, 'walked.superglass.json')
    const drawing = withMarks(JSON.parse(await readFile(file, 'utf8'))) as Drawing
    const [shape, other] = Object.keys(drawing.nodes)
    drawing.nodes[shape].factory = { ...drawing.nodes[shape].factory, facts: { [`Kept${UNSEEN}`]: `yes${UNSEEN}`, [`Refused${CONTROL}${UNSEEN}`]: 'no' } }
    const operations = path.join(folder, 'operations.json')
    await writeFile(operations, JSON.stringify([{ op: 'updateShape', shape: 'no such shape', label: 'Renamed' }]))
    const table = path.join(folder, 'table.csv')
    await writeFile(table, 'Tea,Sales,40\nSales,Shop,40')
    const words = { '<file>': file, '<folder>': folder, '<shape>': shape, '<other shape>': other, '<connector>': Object.keys(drawing.edges)[0], '<layer>': drawing.layers[0].id, '<scenario>': drawing.factory.scenarios[0].id, '<operations>': operations, '<table>': table }
    hostile = { folder, file, text: JSON.stringify(drawing), words }
  })

  /** Each line of the walk, run on the drawing as it was laid: the line, and what it wrote. `more`: what each line is given besides. */
  async function walk(more: readonly string[] = []): Promise<Array<{ line: string; out: string; err: string }>> {
    const walked = []
    for (const [command, lines] of Object.entries(WALKED)) {
      for (const line of lines) {
        await writeFile(hostile.file, hostile.text)
        walked.push({ line: [command, ...line].join(' '), ...(await said([command, ...line.map((word) => hostile.words[word] ?? word), ...more], hostile.folder)) })
      }
    }
    return walked
  }

  it('each stand in the walk, or are named with why they are left out', () => {
    const names = COMMANDS.map((command) => command.name)
    expect(names.filter((name) => !(name in WALKED) && !(name in NOT_WALKED))).toEqual([])
    expect([...Object.keys(WALKED), ...Object.keys(NOT_WALKED)].filter((name) => !names.includes(name))).toEqual([])
  })

  it(
    'write no such mark raw, in an answer, a warning or a refusal: each is written as its escape',
    async () => {
      const walked = await walk()
      expect(walked.filter(({ out, err }) => showLines(out) !== out || showLines(err) !== err).map(({ line }) => line)).toEqual([])
      expect(walked.map(({ out, err }) => `${out}\n${err}`).join('\n')).toContain(showLines(UNSEEN))
    },
    LONG_WALK,
  )

  it(
    'answer with --json as JSON is written: read and written again as the command line writes it, an answer is the same text',
    async () => {
      const answers = (await walk(['--json'])).filter(({ out }) => out !== '')
      expect(answers.filter(({ out }) => jsonSaid(JSON.parse(out), 2) !== out).map(({ line }) => line)).toEqual([])
      expect(answers.length).toBeGreaterThan(Object.keys(WALKED).length / 2)
    },
    LONG_WALK,
  )

  it('export to standard output the bytes that they export to a file: the marks stay in the exported drawing', async () => {
    await writeFile(hostile.file, hostile.text)
    const target = path.join(hostile.folder, 'exported')
    for (const format of EXPORTED) {
      await said(['export', hostile.file, ...format, '--out', target], hostile.folder)
      const { bytes } = await said(['export', hostile.file, ...format, '--out', '-'], hostile.folder)
      expect(bytes.equals(await readFile(target)), format.join(' ')).toBe(true)
      if (format[1] === 'json') expect(bytes.toString('utf8')).toContain(UNSEEN)
    }
  })
})
