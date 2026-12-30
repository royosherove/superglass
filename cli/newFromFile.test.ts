import { execFileSync } from 'node:child_process'
import { mkdtemp, open, readdir, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { diagramFile } from '../server'
import { arrow, box, drawn, file as pages, page } from '../src/drawio/testing/file'
import { drawio } from '../src/import/drawio/format'
import type { ImportSample } from '../src/import/format'
import { FORMATS } from '../src/import/formats'
import { sample as markdownSample } from '../src/import/markdown/testing/sample'
import { opensAPath, readsSaid } from '../src/import/door'
import { NONE_MADE } from '../src/api/refusedEnds'
import { chart, CHART_BYTES, CHART_REFUSALS, chartImporter, chartOf } from '../src/import/testing/chart'
import { parseDocument } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass new --from <file>`: a file of any format of the list is told by the one teller and converted into a
 * new diagram. The rows run over the list by itself: each format's sample is found by its folder. A format of the
 * rows' own, "Chart", and a file that is never read stand in the lists beside the app's, so that every road and
 * every refusal is held before a second format is laid.
 */

vi.mock('../src/drop/tell', async (original) => {
  const real = await original<typeof import('../src/drop/tell')>()
  const own = await import('../src/import/testing/chart')
  return { ...real, LISTS: { formats: [...real.LISTS.formats, own.chart], neverRead: [...real.LISTS.neverRead, own.oldChart] } }
})

const chartRead = vi.spyOn(chartImporter, 'read')
beforeEach(() => {
  chartRead.mockClear()
})

const FOUND = import.meta.glob<{ sample: ImportSample }>('../src/import/*/testing/sample.ts', { eager: true })
/** The rows whose files the command reads: a row with an ending of its own. */
const READ = FORMATS.filter(opensAPath)
const SAMPLES = READ.map((row) => ({ row, sample: FOUND[`../src/import/${row.word}/testing/sample.ts`].sample }))

const folders: string[] = []
afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

/** A file in a folder of its own, with the bytes that its row wrote. */
async function fileOf(bytes: string | Uint8Array, name: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'new-from-file-'))
  folders.push(folder)
  const file = path.join(folder, name)
  await writeFile(file, bytes)
  return file
}

interface Answer {
  exit: number
  out: string
  err: string
}

/** What `new` with these arguments prints on each stream, run in the folder of the file with no server to ask. `pipeWithin`: how long it reads a pipe for. */
async function said(file: string, args: string[], pipeWithin?: number): Promise<Answer> {
  const out: string[] = []
  const err: string[] = []
  const cwd = path.dirname(file)
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd, home: cwd, pipeWithin }
  const exit = await run(['new', ...args], io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

const workspaceOf = (file: string): string => path.join(path.dirname(file), 'workspace')
/** `new --from <the file>` into a workspace folder beside the file. */
const from = (file: string, ...more: string[]): Promise<Answer> => said(file, ['--from', path.basename(file), '--dir', workspaceOf(file), ...more])
const everyFile = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()

/** A command that makes nothing: its exit code and its one sentence. Nothing is printed on standard output and the folder holds what it held. */
async function refused(file: string, ...more: string[]): Promise<[number, string]> {
  const before = await everyFile(path.dirname(file))
  const answer = await from(file, ...more)
  expect(answer.out).toBe('')
  expect(await everyFile(path.dirname(file))).toEqual(before)
  return [answer.exit, answer.err]
}

const sentence = (words: string): string => `${NAME.command}: ${words}`
const usage = (words: string): string => `${sentence(words)}\nRun "${commandName()} new --help" for its options.`
const NOTHING_WAS_MADE = 'Nothing was made: --dry-run reads the file and writes nothing.'
const NO_SERVER = `No server is running: start one with "${commandName()} serve --background" to open it in the app.`
const shapesOf = async (workspace: string, id: string): Promise<string[]> => Object.values(parseDocument(JSON.parse(await readFile(diagramFile(workspace, id), 'utf8'))).doc.nodes).map((node) => node.label)

describe('superglass new --from: every format of the list, by its own sample', () => {
  it('finds a sample for every row of the list', () => {
    expect(SAMPLES.map(({ sample }) => sample !== undefined)).toEqual(READ.map(() => true))
  })

  it.each(SAMPLES)('$row.name: makes a diagram of the sample with its counts, says that the file was not changed, and says no word of the file', async ({ row, sample }) => {
    const file = await fileOf(sample.bytes, sample.name)
    const made = await from(file, '--json')
    expect(made.err).toBe('')
    const json = JSON.parse(made.out) as { format: string; from: string; made: boolean; partsNotRead: number; id: string; summary: { shapes: number; connectors: number } }
    expect(json).toMatchObject({ format: row.word, from: file, made: true, partsNotRead: 0, summary: { shapes: sample.shapes, connectors: sample.connectors } })
    expect(await shapesOf(workspaceOf(file), json.id)).toHaveLength(sample.shapes)
    expect((await readFile(file)).equals(Buffer.from(sample.bytes))).toBe(true)

    const again = await from(file)
    expect(again.out.split('\n').at(-1)).toBe(`“${sample.name}” was not changed.`)
    expect(`${made.out}${again.out}`).not.toContain(sample.word)
  })

  it.each(SAMPLES)('$row.name: with --dry-run says what the sample holds and makes nothing', async ({ row, sample }) => {
    const file = await fileOf(sample.bytes, sample.name)
    const looked = await from(file, '--dry-run')
    expect(looked).toMatchObject({ exit: EXIT.ok, err: '' })
    expect(looked.out.split('\n').at(-1)).toBe(NOTHING_WAS_MADE)
    expect(looked.out).not.toContain(sample.word)
    expect(await everyFile(path.dirname(file))).toEqual([sample.name])
    expect(JSON.parse((await from(file, '--dry-run', '--json')).out)).toMatchObject({ format: row.word, made: false })
  })

  it('Mermaid: makes of a file that is a Sankey a diagram of its bars and bands and counts a row left out; one with no row that reads makes nothing (exit 4)', async () => {
    const file = await fileOf('sankey-beta\nOrchard,Press,120\nOrchard,Market,45\nPress,Press,5\n', 'flows.mmd')
    const made = await from(file)
    expect(made).toMatchObject({ exit: EXIT.ok, err: '' })
    expect(made.out.split('\n').slice(0, 2)).toEqual(['Read “flows.mmd”: 1 diagram, 3 shapes, 2 connectors.', 'Left out: 1 row that could not be read.'])
    expect(await shapesOf(workspaceOf(file), 'flows')).toEqual(['Orchard', 'Press', 'Market'])
    const none = await fileOf('sankey-beta\nPress,Press,5\n', 'flows.mmd')
    expect(await refused(none)).toEqual([EXIT.refused, sentence(`“flows.mmd” has nothing drawn on it that ${NAME.display} can open, so nothing was made.`)])
  })

  it('Mermaid: makes of a file that is a sequence diagram a diagram with its messages as a story, and says how many steps it has in a line and under the key "story"', async () => {
    const file = await fileOf('sequenceDiagram\nNurse->>Ward: Zinnia\nWard-->>Nurse: Quince\nNurse->>Store: Yarrow\n', 'rounds.mmd')
    const made = await from(file)
    expect(made).toMatchObject({ exit: EXIT.ok, err: '' })
    expect(made.out.split('\n').slice(0, 2)).toEqual(['Read “rounds.mmd”: 1 diagram, 3 shapes, 3 connectors.', 'Its 3 steps are a story.'])
    expect(made.out).not.toContain('Zinnia')
    expect(await shapesOf(workspaceOf(file), 'rounds')).toEqual(['Nurse', 'Ward', 'Store'])
    const again = await fileOf('sequenceDiagram\nNurse->>Ward: Zinnia\nWard-->>Nurse: Quince\n', 'again.mmd')
    expect(JSON.parse((await from(again, '--dry-run', '--json')).out)).toMatchObject({ made: false, story: { steps: 2 } })
  })

  it('PlantUML: makes of a file that is a sequence diagram a diagram with its messages as a story, and says how many steps it has in a line and under the key "story"', async () => {
    const file = await fileOf('@startuml\nparticipant Nurse\nNurse -> Ward: Zinnia\nWard --> Nurse: Quince\nNurse -> Store: Yarrow\n@enduml\n', 'calls.puml')
    const made = await from(file)
    expect(made).toMatchObject({ exit: EXIT.ok, err: '' })
    expect(made.out.split('\n').slice(0, 2)).toEqual(['Read “calls.puml”: 1 diagram, 3 shapes, 3 connectors.', 'Its 3 steps are a story.'])
    expect(made.out).not.toContain('Zinnia')
    expect(await shapesOf(workspaceOf(file), 'calls')).toEqual(['Nurse', 'Ward', 'Store'])
    const again = await fileOf('@startuml\nNurse -> Ward: Zinnia\nWard --> Nurse: Quince\n@enduml\n', 'twice.puml')
    expect(JSON.parse((await from(again, '--dry-run', '--json')).out)).toMatchObject({ made: false, story: { steps: 2 } })
  })

  it('PlantUML: makes of a file that declares an actor and no participant a diagram with its story, and refuses a class diagram with a line of a sequence in one sentence', async () => {
    const file = await fileOf('@startuml\nactor Nurse\nNurse -> Ward: Zinnia\nWard --> Nurse: Quince\n@enduml\n', 'rounds.puml')
    expect((await from(file)).out.split('\n').slice(0, 2)).toEqual(['Read “rounds.puml”: 1 diagram, 2 shapes, 2 connectors.', 'Its 2 steps are a story.'])
    const mixed = await fileOf('@startuml\nclass Zinnia\nclass Quince\nZinnia --> Quince\n== Later ==\n@enduml\n', 'wards.puml')
    expect(await refused(mixed)).toEqual([EXIT.refused, sentence('“wards.puml” holds lines of a sequence diagram among those of another kind of diagram, so nothing was made.')])
  })
})

describe('superglass new --from: a draw.io file goes the road of --from-drawio', () => {
  const TWO_PAGES = pages(page(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b')), page(box('d', 'Delta', 0, 0)))

  it.each([
    ['one page', drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b')), 1],
    ['two pages, a diagram for each', TWO_PAGES, 2],
  ])('says of a file of %s what --from-drawio says, line for line, and the keys under the names of every format', async (_, text, diagrams) => {
    const one = await fileOf(text, 'plan.drawio')
    const other = await fileOf(text, 'plan.drawio')
    const byFrom = await from(one)
    const byDrawio = await said(other, ['--from-drawio', 'plan.drawio', '--dir', workspaceOf(other)])
    expect(byFrom).toEqual({ ...byDrawio, out: byDrawio.out.replaceAll(workspaceOf(other), workspaceOf(one)) })
    expect(byFrom.exit).toBe(EXIT.ok)
    expect(byFrom.out.split('\n').filter((line) => line.startsWith('Created '))).toHaveLength(diagrams)

    const keys = JSON.parse((await from(one, '--dry-run', '--json')).out) as Record<string, unknown>
    const theirs = JSON.parse((await said(other, ['--from-drawio', 'plan.drawio', '--dry-run', '--json'])).out) as Record<string, unknown>
    expect(keys).toEqual({ from: one, format: 'drawio', parts: theirs.pages, partsNotRead: theirs.pagesNotRead, leftOut: theirs.leftOut, made: false })
  })

  it('is read under a name that ends otherwise, and where its name ends as another format ends: the head wins', async () => {
    const text = drawn(box('a', 'Alpha', 0, 0))
    for (const name of ['plan.xml', 'plan.chart', 'plan']) {
      const made = await from(await fileOf(text, name), '--dry-run')
      expect(made.out.split('\n')[0]).toBe(`Read “${name}”: 1 page, 1 shape, 0 connectors.`)
    }
    expect(chartRead).not.toHaveBeenCalled()
  })

  it('refuses a draw.io file in the sentences of --from-drawio: a file with nothing drawn, and a text under its ending', async () => {
    expect(await refused(await fileOf(drawn(), 'plan.drawio'))).toEqual([EXIT.refused, sentence(`“plan.drawio” has nothing drawn on it that ${NAME.display} can open, so nothing was made.`)])
    expect(await refused(await fileOf('some words', 'plan.drawio'))).toEqual([EXIT.refused, sentence('“plan.drawio” is not a draw.io diagram, so nothing was made.')])
  })
})

describe('superglass new --from: a format that is read by a reader of the list', () => {
  it('makes one diagram, named after the file, and says what was read, what was left out and that the file was not changed', async () => {
    const file = await fileOf(chartOf('box Alpha', 'box Beta', 'three pages', 'leaves out'), 'plan.chart')
    const workspace = workspaceOf(file)
    expect(await from(file)).toEqual({
      exit: EXIT.ok,
      err: '',
      out: [
        'Read page 1 of 3 of “plan.chart”: 2 shapes, 0 connectors. The other 2 pages were not read.',
        'Left out: 2 pictures, now plain boxes.',
        'Left out: 1 row of a table.',
        `Created "plan" in ${workspace} (1 layer, 2 shapes, 0 connectors)`,
        NO_SERVER,
        '“plan.chart” was not changed.',
      ].join('\n'),
    })
    expect(await shapesOf(workspace, 'plan')).toEqual(['Alpha', 'Beta'])
    expect(chartRead).toHaveBeenCalledTimes(1)
  })

  it('takes a name, --id and --file as every new diagram does, and answers --json with the keys of the file before those of the diagram', async () => {
    const file = await fileOf(chartOf('box Alpha'), 'plan.chart')
    const named = JSON.parse((await from(file, 'Release plan', '--id', 'release', '--json')).out) as Record<string, unknown>
    expect(named).toMatchObject({ from: file, format: 'chart', parts: [{ number: 1, shapes: 1, connectors: 0 }], partsNotRead: 0, leftOut: [], made: true, id: 'release', name: 'Release plan' })
    const toFile = await said(file, ['--from', 'plan.chart', '--file', 'out/plan.json'])
    expect(toFile.out.split('\n')[1]).toBe('Created out/plan.json (1 layer, 1 shape, 0 connectors)')
  })

  it('is told by its first line under any name, and by its ending where the first line tells nothing', async () => {
    expect((await from(await fileOf(chartOf('box Alpha'), 'notes.txt'), '--dry-run')).out.split('\n')[0]).toBe('Read “notes.txt”: 1 page, 1 shape, 0 connectors.')
    expect((await from(await fileOf('box Alpha\nbox Beta', 'plan.chart'), '--dry-run')).out.split('\n')[0]).toBe('Read “plan.chart”: 1 page, 1 shape, 0 connectors.')
  })

  it.each(Object.keys(CHART_REFUSALS))('a file that the reader refuses (%s) makes nothing, in one sentence that ends "so nothing was made" (exit 4)', async (word) => {
    const [exit, err] = await refused(await fileOf(chartOf(`refuse ${word}`), 'plan.chart'))
    expect(exit).toBe(EXIT.refused)
    expect(err).toMatch(/^superglass: “plan\.chart” .+, so nothing was made(: .+)?\.$/)
  })
})

describe('superglass new --from: a file of which nothing is made', () => {
  it('a file that is told and never read says its sentence; a file that nothing tells says what is read, with the endings (exit 4)', async () => {
    expect(await refused(await fileOf('anything', 'plan.cht'))).toEqual([EXIT.refused, sentence('“plan.cht” is a chart of the old kind, which is not read, so nothing was made: save it as a .chart file and open that.')])
    const reads = `${NAME.display} reads ${readsSaid()}`
    for (const [name, text] of [['notes.txt', 'some words'], ['plan.json', '{"superglass":1}'], ['empty.chart', '']] as const) {
      const [exit, err] = await refused(await fileOf(text, name))
      expect(exit).toBe(EXIT.refused)
      expect(err).toMatch(/, so nothing was made[:.]/)
      if (name === 'notes.txt') expect(err).toBe(sentence(`“notes.txt” is not a file that ${NAME.display} makes a diagram from, so nothing was made: ${reads}.`))
    }
    expect(chartRead).not.toHaveBeenCalled()
  })

  it('a Markdown file with a diagram in a fenced block is no file that the command reads, under either ending, and the sentence names no Markdown (exit 4)', async () => {
    const reads = `${NAME.display} reads ${readsSaid()}`
    expect(reads).not.toContain('Markdown')
    for (const name of ['README.md', 'plan.markdown']) {
      expect(await refused(await fileOf(markdownSample.bytes, name))).toEqual([EXIT.refused, sentence(`“${name}” is not a file that ${NAME.display} makes a diagram from, so nothing was made: ${reads}.`)])
    }
  })

  it('a path with no file and a folder are refused in the sentences of every file that is read (exit 3)', async () => {
    const file = await fileOf('x', 'plan.chart')
    const none = await said(file, ['--from', 'missing.chart'])
    expect([none.exit, none.err]).toEqual([EXIT.notFound, sentence(`There is no file at ${path.join(path.dirname(file), 'missing.chart')}. ${NONE_MADE}`)])
    const folder = await said(file, ['--from', '.'])
    expect([folder.exit, folder.err]).toEqual([EXIT.notFound, sentence(`${path.dirname(file)} is a folder, not a file. ${NONE_MADE}`)])
  })

  it('refuses a second source, --page, --leave-out, the option with an empty file and what names a diagram beside --dry-run (exit 2)', async () => {
    const file = await fileOf(chartOf('box Alpha'), 'plan.chart')
    const told = async (...args: string[]): Promise<string> => {
      const answer = await said(file, args)
      expect(answer).toMatchObject({ exit: EXIT.usage, out: '' })
      return answer.err
    }
    expect(await told('--from', 'plan.chart', '--from-ops', 'ops.json')).toBe(usage('Give either --from-ops or --from, not both.'))
    expect(await told('--from', 'plan.chart', '--from-open-factory', 'factory')).toBe(usage('Give either --from-open-factory or --from, not both.'))
    expect(await told('--from', 'plan.chart', '--from-drawio', 'plan.drawio')).toBe(usage('Give either --from or --from-drawio, not both.'))
    expect(await told('--from', 'plan.chart', '--page', '2')).toBe(usage('--page names a page of a draw.io file: it goes with --from-drawio <file>.'))
    expect(await told('--from', 'plan.chart', '--leave-out', 'a')).toBe(usage('--leave-out goes with --from-open-factory <folder>: it names a file of the factory folder to leave unread.'))
    expect(await told('--from', ' ')).toBe(usage('--from needs a file: a file of another diagram tool.'))
    expect(await told('--from', 'plan.chart', '--dry-run', '--id', 'plan')).toBe(usage('--id does not go with --dry-run: it makes nothing.'))
    expect(await told('Plan', '--dry-run')).toBe(usage('--dry-run goes with --from-open-factory <folder>, --from-drawio <file> or --from <file>: it says what was read and makes nothing.'))
    expect(chartRead).not.toHaveBeenCalled()
  })

  it('never writes the file that it reads: a --file or a name that is the file itself is refused, with --force too (exit 2)', async () => {
    const file = await fileOf('{}', 'plan.json')
    const before = await readFile(file)
    for (const args of [['--from', 'plan.json', '--file', 'plan.json', '--force'], ['--from', 'plan.json', './plan.json']]) {
      const answer = await said(file, args)
      expect(answer).toEqual({ exit: EXIT.usage, out: '', err: sentence('--file names the file that --from reads. That file is read and never written: give another path.') })
    }
    expect((await readFile(file)).equals(before)).toBe(true)
  })
})

describe('superglass new --from: a file that means harm, in figures', () => {
  it('a file one byte over the bound of its format is refused before its reader is asked, and at the bound it is read', async () => {
    const atBound = chartOf('box Alpha').padEnd(CHART_BYTES, ' ')
    expect((await from(await fileOf(atBound, 'plan.chart'), '--dry-run')).exit).toBe(EXIT.ok)
    chartRead.mockClear()
    expect(await refused(await fileOf(`${atBound} `, 'plan.chart'))).toEqual([EXIT.refused, sentence('“plan.chart” is too large to open as a diagram (over 0.002 MB), so nothing was made.')])
    expect(chartRead).not.toHaveBeenCalled()
  })

  it('a file over the largest bound of the list is refused by its size alone: 32 MB and a byte of nothing', async () => {
    const file = await fileOf('', 'plan.chart')
    await truncate(file, chart.fileBytes > FORMATS[0].fileBytes ? chart.fileBytes + 1 : FORMATS[0].fileBytes + 1)
    expect(await refused(file)).toEqual([EXIT.refused, sentence('“plan.chart” is too large to open as a diagram (over 32 MB), so nothing was made.')])
  })

  it('a name of a megabyte is said in a sentence of a few hundred characters', async () => {
    const file = await fileOf('x', 'plan.chart')
    const answer = await said(file, ['--from', `${'a'.repeat(1024 * 1024)}.chart`])
    expect(answer.exit).not.toBe(EXIT.ok)
    expect(answer.out).toBe('')
    expect(answer.err.length).toBeLessThan(1000)
  })

  describe.skipIf(process.platform === 'win32')('from a pipe', () => {
    const pipeIn = async (): Promise<string> => {
      const file = await fileOf('', 'beside')
      const through = path.join(path.dirname(file), 'through')
      execFileSync('mkfifo', [through])
      return through
    }

    it('text is told by its first lines alone and read once', async () => {
      const through = await pipeIn()
      const writing = open(through, 'w').then(async (end) => {
        await end.write(chartOf('box Alpha', 'box Beta'))
        await end.close()
      })
      const looked = await said(through, ['--from', 'through', '--dry-run'], 5000)
      await writing
      expect(looked).toEqual({ exit: EXIT.ok, err: '', out: ['Read “through”: 1 page, 2 shapes, 0 connectors.', NOTHING_WAS_MADE].join('\n') })
      expect(chartRead).toHaveBeenCalledTimes(1)
    })

    it('one that nobody finishes writing to is given up within its time', async () => {
      const through = await pipeIn()
      const answer = await said(through, ['--from', 'through'], 50)
      expect([answer.exit, answer.out, answer.err]).toEqual([EXIT.notFound, '', sentence(`${through} is a pipe that nobody finished writing to within 0.05 seconds, not a file. ${NONE_MADE}`)])
    })

    it('more than the bound of the format that its first lines tell is refused, and its reader is not asked', async () => {
      const through = await pipeIn()
      const writing = open(through, 'w').then(async (end) => {
        await end.write(chartOf('box Alpha').padEnd(CHART_BYTES + 1, ' '))
        await end.close()
      })
      const answer = await said(through, ['--from', 'through'], 5000)
      await writing
      expect([answer.exit, answer.err]).toEqual([EXIT.refused, sentence('“through” is too large to open as a diagram (over 0.002 MB), so nothing was made.')])
      expect(chartRead).not.toHaveBeenCalled()
    })

    it('more than the largest bound of the list is refused once that much came, and is asked for no more', async () => {
      const through = await pipeIn()
      const chunk = Buffer.alloc(1024 * 1024, 'a')
      const chunks = FORMATS[0].fileBytes / chunk.length + 8
      let sent = 0
      const writing = open(through, 'w').then(async (end) => {
        try {
          for (; sent < chunks; sent += 1) await end.write(chunk)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EPIPE') throw error
        } finally {
          await end.close()
        }
      })
      const answer = await said(through, ['--from', 'through'], 20_000)
      await writing
      expect([answer.exit, answer.err]).toEqual([EXIT.refused, sentence('“through” is too large to open as a diagram (over 32 MB), so nothing was made.')])
      expect(sent).toBeLessThan(chunks)
    })
  })
})

describe('superglass new --help: --from among what a diagram is made from', () => {
  it('names the option on a usage line of its own, lists the formats from the list, and says what it is not', async () => {
    const file = await fileOf('x', 'plan.chart')
    const help = (await said(file, ['--help'])).out
    expect(help).toContain(`${NAME.command} new [<name>] --from <file> [--as-shapes|--as-sankey] [--dry-run] [options]`)
    const told = help.replace(/\s+/g, ' ')
    expect(readsSaid({ formats: [drawio, chart], neverRead: [] })).toBe('draw.io files (.drawio, .dio) and Chart files (.chart)')
    expect(readsSaid()).toBe(readsSaid({ formats: [...FORMATS, chart], neverRead: [] }))
    expect(told).toContain(`--from <file> make a new diagram from a file of another diagram tool: ${readsSaid()}. What the file is is told from its first bytes, and from the end of its name where they tell nothing; text from a pipe is told by its first lines alone.`)
    expect(told).toContain(`This is not --from-ops (a batch of operations) and not "${NAME.command} scenario --from" (the JSON of a scenario)`)
    expect(told).toContain('With --from-drawio: make nothing, and say what the file holds and what would be left out. With --from: the same')
    expect(help).toContain(`${NAME.command} new --from ./plan.drawio`)
  })

  it('docs/cli.md and the reference of the skill name the option, and the page every format that the command reads with what its files end in', async () => {
    const page = async (file: string): Promise<string> => (await readFile(new URL(`../${file}`, import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    const row = (await page('docs/cli.md')).split('| `superglass new [<name>] --from <file> [--as-shapes\\|--as-sankey] [--dry-run]` |')[1]?.split(' | ')[0] ?? ''
    for (const { name, endings } of READ) expect(row).toContain(`${name} files (${endings.map((ending) => `\`${ending}\``).join(', ')})`)
    expect(row).toContain('told from its first bytes')
    expect(await page('docs/cli.md')).toContain('| `new --from …` | `{ from, format, parts, partsNotRead, leftOut, made }`')
    expect(await page('skills/superglass/reference.md')).toContain('`new --from <file>` makes a new diagram from a file of another diagram tool')
  })
})
