import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { madeFromRows } from '../../src/commands/defs/sankeyWords'
import { bandsOf, barsOf, sankeysOf } from '../../src/model/sankey'
import { SANKEY_TABLE_LIMITS } from '../../src/model/sankeyTable'
import type { RowLeftOut } from '../../src/model/sankeyTable'
import { BUDGET_BETWEEN_COMMAS, BUDGET_IN_BOX_LINES, BUDGET_IN_SIGNS, BUDGET_ROWS } from '../../src/model/testing/budgetTables'
import type { ArchDocument } from '../../src/model/types'
import { parseDocument } from '../../src/model/validate'
import { STAND_INS_ALONE } from '../../server/agent/fromFile/testing'
import { startServer } from '../../server/app'
import type { RunningServer } from '../../server/app'
import { EXIT } from '../errors'
import { PIPE_WITHIN } from '../files'
import { textUpTo } from '../io'
import type { Io } from '../io'
import { run } from '../run'
import { TABLE_BYTES } from './sankey'

/**
 * `superglass sankey <diagram> <table | ->`, end to end and in process: a table as a file or on the standard
 * input becomes a Sankey of the diagram. The diagram of a case is a file of its own; the one server of these
 * cases offers the stand-in alone and is never asked a question.
 */
let root: string
let running: RunningServer
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'sankey-table-'))
  const diagrams = path.join(root, 'server', 'diagrams')
  await mkdir(path.join(root, 'app'), { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(root, 'app', 'index.html'), '<!doctype html><title>Superglass test app</title>')
  await writeFile(path.join(root, 'agents.json'), JSON.stringify(STAND_INS_ALONE))
  running = await startServer({ dir: diagrams, port: 0, appDir: path.join(root, 'app'), agentConfig: path.join(root, 'agents.json'), watch: false })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** How many bytes one read of the standard input hands on. */
const CHUNK = 64 * 1024

/** The standard input of a case, and how many bytes of it were asked for. */
interface Input {
  bytes: Buffer
  asked: number
}

const input = (written: string | Buffer): Input => ({ bytes: typeof written === 'string' ? Buffer.from(written, 'utf8') : written, asked: 0 })

async function* chunksOf(given: Input): AsyncGenerator<Buffer> {
  for (let at = 0; at < given.bytes.length; at += CHUNK) {
    const chunk = given.bytes.subarray(at, at + CHUNK)
    given.asked += chunk.length
    yield chunk
  }
}

/** Runs one command line. Nothing listens on port 1, so a case finds no server it was not pointed at. The standard input is read as the program reads it: through the reader that counts. `pipeWithin`: how long a pipe with a name is read for. */
async function superglass(args: string[], options: { cwd?: string; stdin?: Input; pipeWithin?: number } = {}): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: (most) => textUpTo(chunksOf(options.stdin ?? input('')), most),
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: options.cwd ?? root,
    home: path.join(root, 'home'),
    pipeWithin: options.pipeWithin,
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

let cases = 0

/** A folder of a case's own with an empty diagram in it, as a file. */
async function drawing(): Promise<{ dir: string; file: string }> {
  cases += 1
  const dir = path.join(root, `case-${cases}`)
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, 'month.superglass.json')
  expect((await superglass(['new', 'Month', '--file', file])).code).toBe(EXIT.ok)
  return { dir, file }
}

/** A table as a file of the case's folder. */
async function tableIn(dir: string, written: string | Buffer, name = 'month.csv'): Promise<string> {
  const file = path.join(dir, name)
  await writeFile(file, written)
  return file
}

const documentOf = async (file: string): Promise<ArchDocument> => parseDocument(JSON.parse(await readFile(file, 'utf8'))).doc

/** The bands of a Sankey as rows of a table: the names of the two bars and the amount. */
function rowsOf(doc: ArchDocument, sankey: string): Array<{ from: string; to: string; value: number }> {
  const named = new Map(barsOf(doc, sankey).map((bar) => [bar.id, bar.label]))
  return bandsOf(doc, sankey).map((band) => ({ from: named.get(band.source.nodeId) ?? '', to: named.get(band.target.nodeId) ?? '', value: band.value }))
}

const byPair = (a: { from: string; to: string }, b: { from: string; to: string }): number => `${a.from}>${a.to}`.localeCompare(`${b.from}>${b.to}`)
const BUDGET = [...BUDGET_ROWS].sort(byPair)

/** The twelve rows between tabs under a heading, as a sheet copies them. */
const BUDGET_BETWEEN_TABS = ['From\tTo\tAmount', ...BUDGET_ROWS.map((row) => `${row.from}\t${row.to}\t${row.value}`)].join('\n')

/** A table under a line that says what it is: a row of it that fails is left out. Lines 3 and 5 fail. */
const WITH_TWO_LEFT_OUT = ['sankey', 'Tea,Sales,40', 'Coffee,Sales,', 'Sales,Rent,30', 'Sales,Sales,5'].join('\n')
const TWO_LEFT_OUT: RowLeftOut[] = [
  { line: 3, fault: 'number' },
  { line: 5, fault: 'itself' },
]

/** Marks that a terminal obeys, by their numbers: an escape, a bell and a nought. No text of a diagram keeps one. */
const CONTROLS = [0x1b, 0x07, 0x00]
/** The mark that turns a line to run from the right: a label keeps it, as a person may write with it, and no answer writes it raw. */
const TURNS_THE_LINE = 0x202e
const HOSTILE = [...CONTROLS, TURNS_THE_LINE]
const hostile = (): string => String.fromCodePoint(...HOSTILE)
const holds = (marks: readonly number[]) => (text: string): boolean => marks.some((mark) => text.includes(String.fromCodePoint(mark)))
const holdsHostile = holds(HOSTILE)

describe('superglass sankey', () => {
  it.each([
    ['between commas', BUDGET_BETWEEN_COMMAS],
    ['drawn with plus and minus signs', BUDGET_IN_SIGNS],
    ['drawn with box lines', BUDGET_IN_BOX_LINES],
    ['between tabs under a heading', BUDGET_BETWEEN_TABS],
  ])('makes a Sankey from a table %s: every row is a band with its amount', async (_form, written) => {
    const { dir, file } = await drawing()
    const ran = await superglass(['sankey', file, await tableIn(dir, written)])
    expect(ran).toMatchObject({ code: EXIT.ok, err: '' })
    expect(ran.out.split('\n')[0]).toBe(madeFromRows(BUDGET_ROWS.length))
    const doc = await documentOf(file)
    expect(sankeysOf(doc).map((sankey) => sankey.id)).toEqual(['sk1'])
    expect(rowsOf(doc, 'sk1').sort(byPair)).toEqual(BUDGET)
  })

  it('reads the table on the standard input where the file is "-"', async () => {
    const { file } = await drawing()
    const ran = await superglass(['sankey', file, '-'], { stdin: input(BUDGET_BETWEEN_COMMAS) })
    expect(ran).toMatchObject({ code: EXIT.ok, err: '' })
    expect(rowsOf(await documentOf(file), 'sk1').sort(byPair)).toEqual(BUDGET)
  })

  it('says the lines that were left out and why, as a paste in the app says them', async () => {
    const { file } = await drawing()
    const ran = await superglass(['sankey', file, '-'], { stdin: input(WITH_TWO_LEFT_OUT) })
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.split('\n')[0]).toBe(madeFromRows(2, TWO_LEFT_OUT))
    expect(rowsOf(await documentOf(file), 'sk1')).toHaveLength(2)
  })

  it('names every line that was left out where the sentence names only the first', async () => {
    const { file } = await drawing()
    const table = ['sankey', 'Tea,Sales,40', 'Coffee,Sales,', 'Sales,Rent,30', 'Sales,Sales,5', ',Rent,4', 'Juice,Sales,-2'].join('\n')
    const ran = await superglass(['sankey', file, '-'], { stdin: input(table) })
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.split('\n').slice(1, 5)).toEqual(['Line 3: no amount.', 'Line 5: from a bar to itself.', 'Line 6: no name.', 'Line 7: an amount below 0.'])
  })

  it('says that the text outside the table was left out where the table stood inside a longer text, of a new Sankey and of one that stood', async () => {
    const { file } = await drawing()
    const among = ['Here is what was paid:', 'Tea,Sales,40', 'Coffee,Sales,25', 'Sales,Rent,30', 'Ask for more.'].join('\n')
    const made = await superglass(['sankey', file, '-'], { stdin: input(among) })
    expect(made.code).toBe(EXIT.ok)
    expect(made.out.split('\n')[0]).toBe(madeFromRows(3, [], true))
    const laid = await superglass(['sankey', file, '-', '--into', 'sk1'], { stdin: input(among) })
    expect(laid.code).toBe(EXIT.ok)
    expect(laid.out.split('\n')[0]).toBe('Laid 3 rows onto the Sankey sk1; the text outside the table was left out.')
  })

  it('makes one Sankey more where the diagram holds one, and with --into lays the rows onto the one that is named', async () => {
    const { dir, file } = await drawing()
    const table = await tableIn(dir, BUDGET_BETWEEN_COMMAS)
    expect((await superglass(['sankey', file, table])).code).toBe(EXIT.ok)
    const more = await tableIn(dir, 'Income,Rent,950\nIncome,Insurance,120', 'more.csv')

    const laid = await superglass(['sankey', file, more, '--into', 'sk1'])
    expect(laid).toMatchObject({ code: EXIT.ok, err: '' })
    expect(laid.out.split('\n')[0]).toBe('Laid 2 rows onto the Sankey sk1.')
    const changed = rowsOf(await documentOf(file), 'sk1').sort(byPair)
    const expected = [...BUDGET_ROWS.map((row) => (row.to === 'Rent' ? { ...row, value: 950 } : row)), { from: 'Income', to: 'Insurance', value: 120 }].sort(byPair)
    expect(changed).toEqual(expected)

    expect((await superglass(['sankey', file, more])).code).toBe(EXIT.ok)
    expect(sankeysOf(await documentOf(file)).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2'])
  })

  it('with --into and --replace leaves the Sankey with the rows of the table alone; --replace alone is refused before anything is read', async () => {
    const { dir, file } = await drawing()
    expect((await superglass(['sankey', file, await tableIn(dir, BUDGET_BETWEEN_COMMAS)])).code).toBe(EXIT.ok)
    const fewer = await tableIn(dir, 'Retail,Income,4300\nIncome,Rent,800', 'fewer.csv')
    expect((await superglass(['sankey', file, fewer, '--into', 'sk1', '--replace'])).code).toBe(EXIT.ok)
    expect(rowsOf(await documentOf(file), 'sk1').sort(byPair)).toEqual([
      { from: 'Income', to: 'Rent', value: 800 },
      { from: 'Retail', to: 'Income', value: 4300 },
    ])
    const alone = await superglass(['sankey', file, path.join(dir, 'not-there.csv'), '--replace'])
    expect(alone.code).toBe(EXIT.usage)
    expect(alone.err).toContain('--replace needs --into')
  })

  it('a refusal of the operation is said with the flag that was typed, and nothing is changed: exit 4', async () => {
    const { dir, file } = await drawing()
    const before = await readFile(file, 'utf8')
    const ran = await superglass(['sankey', file, await tableIn(dir, BUDGET_BETWEEN_COMMAS), '--into', 'sk7'])
    expect(ran).toMatchObject({ code: EXIT.refused, out: '' })
    expect(ran.err).toMatch(/--into "sk7" is not the id of a Sankey in the diagram/)
    expect(ran.err).not.toContain('"sankey"')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('takes --unit, and else the unit that every amount of the table is written with', async () => {
    const { dir, file } = await drawing()
    expect((await superglass(['sankey', file, await tableIn(dir, 'Tea,Sales,40 kg\nCoffee,Sales,25 kg\nSales,Shop,65 kg')])).code).toBe(EXIT.ok)
    expect((await superglass(['sankey', file, await tableIn(dir, 'Tea,Sales,40\nCoffee,Sales,25\nSales,Shop,65'), '--unit', 'cups'])).code).toBe(EXIT.ok)
    expect(sankeysOf(await documentOf(file)).map((sankey) => sankey.unit)).toEqual(['kg', 'cups'])
  })

  describe('a text that is not taken changes nothing', () => {
    async function refused(args: (dir: string) => string[], stdin?: Input): Promise<{ code: number; out: string; err: string }> {
      const { dir, file } = await drawing()
      const before = await readFile(file, 'utf8')
      const ran = await superglass(['sankey', file, ...args(dir)], { stdin })
      expect(ran.out).toBe('')
      expect(await readFile(file, 'utf8')).toBe(before)
      return ran
    }

    it('a path at which nothing stands, and a folder: exit 3', async () => {
      const missing = await refused((dir) => [path.join(dir, 'not-there.csv')])
      expect(missing.code).toBe(EXIT.notFound)
      expect(missing.err).toMatch(/There is no file at .*not-there\.csv\./)
      const folder = await refused((dir) => [dir])
      expect(folder.code).toBe(EXIT.notFound)
      expect(folder.err).toMatch(/is a folder, not a table\.$/)
    })

    it('a file of 5 MB is refused by its size, with the bound: exit 4', async () => {
      const { dir } = await drawing()
      const large = await tableIn(dir, Buffer.alloc(5 * 1024 * 1024, 'Tea,Sales,40\n'), 'large.csv')
      const ran = await refused(() => [large])
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain(`${SANKEY_TABLE_LIMITS.characters.toLocaleString('en')} characters at the most`)
      expect(ran.err.split('\n')).toHaveLength(1)
    })

    it('the standard input is read no further than the bound and one read, never whole', async () => {
      const stdin = input(Buffer.alloc(5 * 1024 * 1024, 'Tea,Sales,40\n'))
      const ran = await refused(() => ['-'], stdin)
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain(`${SANKEY_TABLE_LIMITS.characters.toLocaleString('en')} characters at the most`)
      expect(stdin.asked).toBeGreaterThan(TABLE_BYTES)
      expect(stdin.asked).toBeLessThanOrEqual(TABLE_BYTES + CHUNK)
    })

    it('a text within the bound of bytes that is longer than a table may be: exit 4, in the same sentence', async () => {
      const long = `${'Tea,Sales,40\n'.repeat(Math.ceil(SANKEY_TABLE_LIMITS.characters / 13))}Tea,Shop,1`
      expect(Buffer.byteLength(long)).toBeLessThan(TABLE_BYTES)
      const ran = await refused(() => ['-'], input(long))
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain(`${SANKEY_TABLE_LIMITS.characters.toLocaleString('en')} characters at the most`)
    })

    it('more rows than a table may have: exit 4, with the bound of rows', async () => {
      const rows = Array.from({ length: SANKEY_TABLE_LIMITS.rows + 1 }, (_, at) => `A${at},B,1`).join('\n')
      const ran = await refused(() => ['-'], input(rows))
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain(`${SANKEY_TABLE_LIMITS.rows.toLocaleString('en')} rows at the most`)
    })

    it('the standard input closed at once: one sentence and exit 1', async () => {
      const ran = await refused(() => ['-'], input(''))
      expect(ran.code).toBe(EXIT.failed)
      expect(ran.err).toMatch(/^[^\n]*Standard input is empty[^\n]*\.$/)
    })

    it('a text that is no table: one sentence and exit 1, with the line that fails where one does', async () => {
      const prose = await refused(() => ['-'], input('The month went well.\nNothing more to say.'))
      expect(prose.code).toBe(EXIT.failed)
      expect(prose.err).toMatch(/^[^\n]*Standard input is no table of from, to and amount[^\n]*\.$/)
      const row = await refused(() => ['-'], input('Tea,Sales,40\nCoffee,Sales,many\nSales,Shop,65'))
      expect(row.code).toBe(EXIT.failed)
      expect(row.err).toContain('(line 2: no amount)')
    })

    it('a text of marks that no person sees and no table: nothing of the text is in the answer', async () => {
      const ran = await refused(() => ['-'], input(`${hostile()}one ${hostile()}two\n${hostile()}`))
      expect(ran.code).toBe(EXIT.failed)
      expect(holdsHostile(ran.err)).toBe(false)
      expect(ran.err).not.toMatch(/one|two/)
    })
  })

  it('a table whose names hold marks that no person sees: the bars wear the names as every label is kept, and no mark is in the answer', async () => {
    const { dir, file } = await drawing()
    const table = Buffer.from([`Te${hostile()}a,Sales,40`, 'Coffee,Sales,25', `Sales,Sho${hostile()}p,65`].join('\n'), 'utf8')
    const ran = await superglass(['sankey', file, await tableIn(dir, table)])
    expect(ran.code).toBe(EXIT.ok)
    expect(holdsHostile(ran.out + ran.err)).toBe(false)
    const labels = barsOf(await documentOf(file), 'sk1').map((bar) => bar.label)
    expect(labels.some(holds(CONTROLS))).toBe(false)
    expect(labels.map((label) => label.replaceAll(String.fromCodePoint(TURNS_THE_LINE), ''))).toEqual(['Tea', 'Sales', 'Coffee', 'Shop'])
  })

  it('reads a table at any path that whoever runs the command names: against the folder it was started in, and under the home with ~', async () => {
    const { dir, file } = await drawing()
    const elsewhere = path.join(root, 'elsewhere')
    await mkdir(path.join(root, 'home'), { recursive: true })
    await mkdir(elsewhere, { recursive: true })
    await tableIn(elsewhere, BUDGET_BETWEEN_COMMAS)
    await tableIn(path.join(root, 'home'), BUDGET_BETWEEN_COMMAS)
    expect((await superglass(['sankey', file, '../elsewhere/month.csv'], { cwd: dir })).code).toBe(EXIT.ok)
    expect((await superglass(['sankey', file, '~/month.csv'], { cwd: dir })).code).toBe(EXIT.ok)
    expect(sankeysOf(await documentOf(file))).toHaveLength(2)
  })

  it('reads the unit of a table without a mark that turns the line, and leaves out a row whose number a sign that shows nothing parts', async () => {
    const [turn, noWidth] = [String.fromCodePoint(0x2066), String.fromCodePoint(0x200b)]
    const table = ['sankey', `Well,Tank,40 k${turn}g`, `Field,Tank,1e${noWidth}3 kg`, `Tank,Barn,30 kg${noWidth}`].join('\n')
    const said = await drawing()
    const ran = await superglass(['sankey', said.file, '-'], { stdin: input(table) })
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.split('\n')[0]).toBe(madeFromRows(2, [{ line: 3, fault: 'number' }]))
    expect(sankeysOf(await documentOf(said.file)).map((sankey) => sankey.unit)).toEqual(['kg'])
    const asJson = await superglass(['sankey', (await drawing()).file, '-', '--json'], { stdin: input(table) })
    expect(JSON.parse(asJson.out)).toMatchObject({ rows: 2, leftOut: [{ line: 3, why: 'no amount' }] })
    for (const mark of [turn, noWidth]) expect(`${ran.out}${ran.err}${asJson.out}${asJson.err}`).not.toContain(mark)
  })

  it('--json: the Sankey, how many rows were read, each line that was left out with why, and what the operation answered', async () => {
    const { file } = await drawing()
    const ran = await superglass(['sankey', file, '-', '--json'], { stdin: input(WITH_TWO_LEFT_OUT) })
    expect(ran.code).toBe(EXIT.ok)
    const json = JSON.parse(ran.out) as Record<string, unknown>
    expect(json).toMatchObject({
      file,
      sankey: 'sk1',
      created: true,
      rows: 2,
      leftOut: [
        { line: 3, why: 'no amount' },
        { line: 5, why: 'from a bar to itself' },
      ],
      results: [{ op: 'setSankey', id: 'sk1' }],
    })
    const refused = await superglass(['sankey', file, '-', '--json'], { stdin: input('no table') })
    expect(JSON.parse(refused.err)).toMatchObject({ exit: EXIT.failed })
  })

  it('with --server the rows go to the server as one operation, and the table is read on this side', async () => {
    const server = ['--server', running.url]
    expect((await superglass(['new', 'Month', '--id', 'month', ...server])).code).toBe(EXIT.ok)
    const ran = await superglass(['sankey', 'month', '-', ...server], { stdin: input(BUDGET_IN_SIGNS) })
    expect(ran).toMatchObject({ code: EXIT.ok, err: '' })
    expect(ran.out.split('\n')[0]).toBe(madeFromRows(BUDGET_ROWS.length))
    const doc = await documentOf(path.join(root, 'server', 'diagrams', 'month.superglass.json'))
    expect(rowsOf(doc, 'sk1').sort(byPair)).toEqual(BUDGET)
  })

  describe.skipIf(process.platform === 'win32')('a table through a pipe with a name', () => {
    const pipeIn = (dir: string): string => {
      const pipe = path.join(dir, 'month.pipe')
      execFileSync('mkfifo', [pipe])
      return pipe
    }

    it('one that nobody finishes writing to is given up within its time, and nothing is changed: exit 3', async () => {
      const { dir, file } = await drawing()
      const before = await readFile(file, 'utf8')
      const pipe = pipeIn(dir)
      const ran = await superglass(['sankey', file, pipe], { pipeWithin: 50 })
      expect(ran).toMatchObject({ code: EXIT.notFound, out: '' })
      expect(ran.err).toContain(`${pipe} is a pipe that nobody finished writing to within 0.05 seconds, not a table.`)
      expect(await readFile(file, 'utf8')).toBe(before)
    })

    it('one that is written to its end is read as a file is', async () => {
      const { dir, file } = await drawing()
      const pipe = pipeIn(dir)
      const writing = open(pipe, 'w').then(async (end) => {
        await end.write(BUDGET_BETWEEN_COMMAS)
        await end.close()
      })
      const ran = await superglass(['sankey', file, pipe], { pipeWithin: 5000 })
      await writing
      expect(ran).toMatchObject({ code: EXIT.ok, err: '' })
      expect(rowsOf(await documentOf(file), 'sk1').sort(byPair)).toEqual(BUDGET)
    })

    /** A pipe without a name is reached through a process of the row's own that holds one whose writer has gone, as a shell leaves it behind `|`. */
    it.skipIf(process.platform !== 'linux')('one without a name whose writer wrote nothing and went is said to be empty at once: exit 1', async () => {
      const { file } = await drawing()
      const before = await readFile(file, 'utf8')
      const holder = spawn('sh', ['-c', ": | sh -c 'echo $$; exec sleep 5'"], { stdio: ['ignore', 'pipe', 'ignore'] })
      const [said] = (await once(holder.stdout, 'data')) as [Buffer]
      const holding = Number(said.toString('utf8'))
      try {
        const ran = await superglass(['sankey', file, `/proc/${holding}/fd/0`], { pipeWithin: 900 })
        expect(ran).toMatchObject({ code: EXIT.failed, out: '' })
        expect(ran.err).toContain(`/proc/${holding}/fd/0 is empty, so nothing was changed`)
        expect(await readFile(file, 'utf8')).toBe(before)
      } finally {
        process.kill(holding)
      }
    })
  })

  describe('a refusal of the operation is said in the words of the command, and nothing is changed: exit 4', () => {
    /** What the operation calls its fields and how it is sent: no word of that is the command's. */
    const WORDS_OF_THE_OPERATION = /"op"|setSankey|addLayer|"[a-z]+\.[a-z]+"|"(sankey|unit|at|size|layer|links)"/

    async function refusedWith(table: string, ...flags: string[]): Promise<string> {
      const { dir, file } = await drawing()
      const before = await readFile(file, 'utf8')
      const ran = await superglass(['sankey', file, await tableIn(dir, table), ...flags])
      expect(ran).toMatchObject({ code: EXIT.refused, out: '' })
      expect(ran.err).not.toMatch(WORDS_OF_THE_OPERATION)
      expect(await readFile(file, 'utf8')).toBe(before)
      return ran.err
    }

    /** A unit that no Sankey takes: a mark that turns the line stands in it. */
    const NO_UNIT = `k${String.fromCodePoint(0x2066)}g`

    it('a unit that was typed is said as --unit', async () => {
      expect(await refusedWith(BUDGET_BETWEEN_COMMAS, '--unit', NO_UNIT)).toContain('--unit must be one line of 1 to 12 characters')
    })

    it.each([
      ['--at', '1e15,0', '--at (x) must be'],
      ['--at', '0,-1e15', '--at (z) must be'],
      ['--size', '79x500', '--size (width) must be'],
      ['--size', '500x40001', '--size (depth) must be'],
    ])('%s %s past its bounds is said as the flag and its part', async (flag, written, says) => {
      expect(await refusedWith(BUDGET_BETWEEN_COMMAS, flag, written)).toContain(says)
    })

    it('--into where the diagram holds no Sankey: the way to make one is to leave --into out', async () => {
      expect(await refusedWith(BUDGET_BETWEEN_COMMAS, '--into', 'sk7')).toContain('leave --into out to make one')
    })

    it('--layer that names no layer: the way to add one is the command add-layer', async () => {
      expect(await refusedWith(BUDGET_BETWEEN_COMMAS, '--layer', 'nowhere')).toContain('superglass add-layer')
    })

    /** The words by which the operation names its fields: a person may name a Sankey or a layer by one of them. */
    const NAMES_LIKE_FIELDS = ['unit', 'sankey', 'layer', 'at.x', 'size.width']

    it.each(NAMES_LIKE_FIELDS)('--into %s, a name that is a word of the operation, is said as it was typed', async (name) => {
      const { dir, file } = await drawing()
      const table = await tableIn(dir, BUDGET_BETWEEN_COMMAS)
      expect((await superglass(['sankey', file, table])).code).toBe(EXIT.ok)
      const ran = await superglass(['sankey', file, table, '--into', name])
      expect(ran).toMatchObject({ code: EXIT.refused, out: '' })
      expect(ran.err).toContain(`--into "${name}" is not the id of a Sankey`)
      expect(ran.err).toContain('Leave --into out to make a new one.')
    })

    it('--layer that names no layer where layers bear words of the operation: each layer is said by its name', async () => {
      const { dir, file } = await drawing()
      for (const name of NAMES_LIKE_FIELDS) expect((await superglass(['add-layer', file, name])).code).toBe(EXIT.ok)
      const ran = await superglass(['sankey', file, await tableIn(dir, BUDGET_BETWEEN_COMMAS), '--layer', 'nowhere'])
      expect(ran).toMatchObject({ code: EXIT.refused, out: '' })
      expect(ran.err).toContain('--layer "nowhere" is not the id or the name of a layer')
      for (const name of NAMES_LIKE_FIELDS) expect(ran.err).toContain(`"${name}" (`)
      expect(ran.err).toContain('superglass add-layer')
    })
  })

  it.each([
    [14, '4 more lines were left out.'],
    [11, '1 more line was left out.'],
  ])('of %i lines that were left out it names the first ten and says how many more there are', async (leftOut, more) => {
    const { file } = await drawing()
    const table = ['sankey', 'Tea,Sales,40', ...Array.from({ length: leftOut }, (_, at) => `Coffee ${at},Sales,`)].join('\n')
    const ran = await superglass(['sankey', file, '-'], { stdin: input(table) })
    expect(ran.code).toBe(EXIT.ok)
    const lines = ran.out.split('\n')
    expect(lines.filter((line) => line.startsWith('Line '))).toEqual(Array.from({ length: 10 }, (_, at) => `Line ${at + 3}: no amount.`))
    expect(lines[11]).toBe(more)
  })

  it('--json holds every line that was left out', async () => {
    const { file } = await drawing()
    const table = ['sankey', 'Tea,Sales,40', ...Array.from({ length: 14 }, (_, at) => `Coffee ${at},Sales,`)].join('\n')
    const ran = await superglass(['sankey', file, '-', '--json'], { stdin: input(table) })
    expect((JSON.parse(ran.out) as { leftOut: unknown[] }).leftOut).toHaveLength(14)
  })

  it('one row is a table only under a first line that says sankey, and the help says so', async () => {
    const { file } = await drawing()
    const one = await superglass(['sankey', file, '-'], { stdin: input('Tea,Sales,40') })
    expect(one.code).toBe(EXIT.failed)
    const said = await superglass(['sankey', file, '-'], { stdin: input('sankey\nTea,Sales,40') })
    expect(said.code).toBe(EXIT.ok)
    expect(rowsOf(await documentOf(file), 'sk1')).toEqual([{ from: 'Tea', to: 'Sales', value: 40 }])
    const help = (await superglass(['sankey', '--help'])).out.replace(/\s+/g, ' ')
    expect(help).toContain('under it one row is enough and a row that fails is left out')
  })

  it('the least table of each form is what the help says: two rows, three lines with an arrow, and sankey above rows of cells alone', async () => {
    const taken = async (...lines: string[]): Promise<number> => (await superglass(['sankey', (await drawing()).file, '-'], { stdin: input(lines.join('\n')) })).code
    const ARROWS = ['Salary -> Budget: 80', 'Budget -> Rent: 30', 'Budget -> Food: 25']
    const AS_JSON = JSON.stringify([
      { from: 'Salary', to: 'Budget', value: 80 },
      { from: 'Budget', to: 'Rent', value: 30 },
    ])
    expect(await taken(...ARROWS.slice(0, 2))).toBe(EXIT.failed)
    expect(await taken(...ARROWS)).toBe(EXIT.ok)
    expect(await taken(...ARROWS, 'Budget -> Fun:')).toBe(EXIT.failed)
    expect(await taken('sankey', ...ARROWS)).toBe(EXIT.failed)
    expect(await taken('| From | To | Amount |', '|---|---|---|', '| Salary | Budget | 80 |', '| Budget | Rent | 30 |')).toBe(EXIT.ok)
    expect(await taken('┌────────┬────────┬────────┐', '│ From   │ To     │ Amount │', '├────────┼────────┼────────┤', '│ Salary │ Budget │ 80     │', '│ Budget │ Rent   │ 30     │', '└────────┴────────┴────────┘')).toBe(EXIT.ok)
    expect(await taken(AS_JSON)).toBe(EXIT.ok)
    expect(await taken('sankey', AS_JSON)).toBe(EXIT.failed)
    const help = (await superglass(['sankey', '--help'])).out.replace(/\s+/g, ' ')
    expect(help).toContain('enough of its rows read: two, or three where they are lines like "Salary -> Budget: 80"')
    expect(help).toContain('so does a line with an arrow that fails')
    expect(help).toContain('Above lines with an arrow or a JSON list it makes the text no table')
  })

  it('the help says for how long a pipe with a name is read', async () => {
    const help = (await superglass(['sankey', '--help'])).out.replace(/\s+/g, ' ')
    expect(help).toContain(`A pipe with a name is read for ${PIPE_WITHIN / 1000} seconds at the most (exit 3)`)
  })

  it('with --into a name of the table that is the id of a bar is that bar, and the help says so', async () => {
    const { dir, file } = await drawing()
    expect((await superglass(['sankey', file, await tableIn(dir, 'Tea,Sales,40\nCoffee,Sales,25')])).code).toBe(EXIT.ok)
    const bars = barsOf(await documentOf(file), 'sk1')
    const tea = bars.find((bar) => bar.label === 'Tea')
    const laid = await superglass(['sankey', file, await tableIn(dir, `sankey\n${tea?.id},Sales,70`, 'by-id.csv'), '--into', 'sk1'])
    expect(laid.code).toBe(EXIT.ok)
    const doc = await documentOf(file)
    expect(barsOf(doc, 'sk1').map((bar) => bar.label)).toEqual(bars.map((bar) => bar.label))
    expect(rowsOf(doc, 'sk1').sort(byPair)).toEqual([
      { from: 'Coffee', to: 'Sales', value: 25 },
      { from: 'Tea', to: 'Sales', value: 70 },
    ])
    expect((await superglass(['sankey', '--help'])).out).toContain('A name of the table that is the id of one of its bars is that bar')
  })

  it('the help names every option and holds an example of a file and one of the standard input', async () => {
    const help = (await superglass(['sankey', '--help'])).out
    for (const option of ['--into', '--replace', '--unit', '--at', '--size', '--layer', '--dir', '--server', '--json']) expect(help).toContain(option)
    expect(help).toMatch(/sankey \S+ \S+\.csv/)
    expect(help).toMatch(/\| \S+ sankey \S+ -/)
    expect(help).toContain(`${SANKEY_TABLE_LIMITS.characters.toLocaleString('en')} characters at the most`)
    expect(help).toContain(`${SANKEY_TABLE_LIMITS.rows.toLocaleString('en')} rows at the most`)
  })

  it('docs/cli.md has the row of the command', async () => {
    const page = await readFile(path.resolve(import.meta.dirname, '../../docs/cli.md'), 'utf8')
    expect(page).toContain('| `superglass sankey <diagram> <table \\| -> [--into <sankey>] [--replace] [--unit <text>] [--at <x,z>] [--size <WxD>] [--layer <layer>]` |')
  })
})
