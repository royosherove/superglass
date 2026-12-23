import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LINE_MEANINGS, meaningReads } from '../src/model/lineMeaning'
import { EXIT } from './errors'
import type { Io } from './io'
import { LONGEST_ARGUMENT, run } from './run'

/**
 * What a connector says of its two shapes, on the command line (`means`): `connect` and `update-connector` take
 * `--means` with a word of the model's one table, and `--means none` on `update-connector` takes the word off.
 * Run in-process on a file.
 */

let root: string
let file: string

interface Ran {
  code: number
  out: string
  err: string
}

async function arch3d(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const START = [
  { op: 'addShape', label: 'Clerk' },
  { op: 'addShape', label: 'Ledger' },
  { op: 'addShape', label: 'Vault' },
  { op: 'connect', from: 'Clerk', to: 'Ledger', label: 'posts' },
  { op: 'connect', from: 'Ledger', to: 'Vault', label: 'locks' },
]

/** One word of the table: the rows hold the option, not which words there are. */
const WORD = LINE_MEANINGS[0]

let made = 0
/** A new drawing of the three shapes and their two connectors, in a file of its own. */
async function drawing(): Promise<string> {
  const at = path.join(root, `says-${++made}.superglass.json`)
  expect((await arch3d(['new', 'Says', '--file', at, '--from-ops', path.join(root, 'says.ops.json')])).code).toBe(EXIT.ok)
  return at
}

const saved = async (at = file): Promise<any> => JSON.parse(await readFile(at, 'utf8'))
const bytes = async (): Promise<string> => (await readFile(file)).toString('base64')
/** The connectors of the saved drawing that say a word, by their ids. */
const saying = async (): Promise<string[]> => Object.entries<any>((await saved()).edges).filter(([, edge]) => 'means' in edge).map(([id]) => id)

/** The lines of `--means` in a help: its own line and the lines that go on under it. */
function meansLines(help: string): string {
  const lines = help.split('\n')
  const first = lines.findIndex((line) => line.startsWith('  --means '))
  if (first < 0) return ''
  const rest = lines.slice(first + 1)
  const next = rest.findIndex((line) => !line.startsWith('     '))
  return [lines[first], ...rest.slice(0, next < 0 ? rest.length : next)].join('\n')
}

const times = (text: string, part: string): number => text.split(part).length - 1

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-says-'))
  await writeFile(path.join(root, 'says.ops.json'), JSON.stringify(START))
})

beforeEach(async () => {
  file = await drawing()
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass connect: --means', () => {
  it('draws a connector that says the word, as the same operation through apply does', async () => {
    const ran = await arch3d(['connect', file, 'Vault', 'Clerk', '--means', WORD])
    expect(ran.err).toBe('')
    expect(ran.code).toBe(EXIT.ok)
    expect((await saved()).edges.e3.means).toBe(WORD)
    expect(await saying()).toEqual(['e3'])
    const outline = (await arch3d(['outline', file])).out.split('\n')
    expect(outline.filter((line) => new RegExp(`\\b${WORD}\\b`).test(line))).toHaveLength(1)

    const second = await drawing()
    const batch = path.join(root, 'means.ops.json')
    await writeFile(batch, JSON.stringify([{ op: 'connect', from: 'Vault', to: 'Clerk', means: WORD }]))
    expect((await arch3d(['apply', second, batch])).code).toBe(EXIT.ok)
    expect((await saved()).edges.e3).toEqual((await saved(second)).edges.e3)
  })

  it('keeps the word beside a label, a line style and a colour', async () => {
    const ran = await arch3d(['connect', file, 'Vault', 'Clerk', '--means', WORD, '--label', 'audits', '--dashed', '--color', 'teal'])
    expect(ran.code).toBe(EXIT.ok)
    const edge = (await saved()).edges.e3
    expect(edge).toMatchObject({ means: WORD, label: 'audits' })
    expect(edge.style.dash).toBe('dashed')
    const plain = await drawing()
    expect((await arch3d(['connect', plain, 'Vault', 'Clerk', '--label', 'audits', '--dashed', '--color', 'teal'])).code).toBe(EXIT.ok)
    expect(edge.style).toEqual((await saved(plain)).edges.e3.style)
  })

  it('reaches the diagram inside a shape with --in', async () => {
    expect((await arch3d(['explode', file, 'Vault', '--name', 'Inside the vault'])).code).toBe(EXIT.ok)
    for (const label of ['Shelf', 'Seal']) expect((await arch3d(['add-shape', file, '--label', label, '--in', 'g1'])).code).toBe(EXIT.ok)
    const ran = await arch3d(['connect', file, 'Shelf', 'Seal', '--means', WORD, '--in', 'g1'])
    expect(ran.code).toBe(EXIT.ok)
    const doc = await saved()
    expect(Object.values<any>(doc.diagrams.g1.edges).map((edge) => edge.means)).toEqual([WORD])
    expect(await saying()).toEqual([])
  })

  it('answers --json as a connector without the word does', async () => {
    const said = await arch3d(['connect', file, 'Vault', 'Clerk', '--means', WORD, '--json'])
    expect(said.code).toBe(EXIT.ok)
    const plain = await drawing()
    const usual = await arch3d(['connect', plain, 'Vault', 'Clerk', '--json'])
    expect(Object.keys(JSON.parse(said.out))).toEqual(Object.keys(JSON.parse(usual.out)))
    expect((await saved()).edges.e3.means).toBe(WORD)
  })
})

describe('superglass update-connector: --means', () => {
  it('lays the word on a connector named by its id or by its two shapes, and none takes it off again', async () => {
    const before = (await saved()).edges
    for (const named of [['e1'], ['Clerk', 'Ledger']]) {
      const ran = await arch3d(['update-connector', file, ...named, '--means', WORD])
      expect(ran.err, named.join(' ')).toBe('')
      expect(ran.code, named.join(' ')).toBe(EXIT.ok)
      expect((await saved()).edges, named.join(' ')).toEqual({ ...before, e1: { ...before.e1, means: WORD } })

      expect((await arch3d(['update-connector', file, 'e1', '--means', 'none'])).code).toBe(EXIT.ok)
      expect((await saved()).edges).toEqual(before)
    }
  })

  it.each(['none', 'NONE', '  none  '])('takes the word off for %j', async (none) => {
    const before = (await saved()).edges
    expect((await arch3d(['update-connector', file, 'e2', '--means', WORD])).code).toBe(EXIT.ok)
    expect(await saying()).toEqual(['e2'])
    const off = await arch3d(['update-connector', file, 'e2', '--means', none])
    expect(off.err).toBe('')
    expect(off.code).toBe(EXIT.ok)
    expect((await saved()).edges).toEqual(before)
  })

  it.each(['', '   '])('refuses the empty word %j itself and says how the word is taken off', async (blank) => {
    expect((await arch3d(['update-connector', file, 'e1', '--means', WORD])).code).toBe(EXIT.ok)
    const was = await bytes()
    const refused = await arch3d(['update-connector', file, 'e1', '--means', blank])
    expect(refused.code).toBe(EXIT.usage)
    expect(refused.err).toContain('--means none')
    expect(refused.err).not.toMatch(/\bnull\b/)
    expect(await bytes()).toBe(was)
  })

  it('keeps the word beside a label, a line style and a colour, and answers --json as any change does', async () => {
    const ran = await arch3d(['update-connector', file, 'e2', '--means', WORD, '--label', 'seals', '--dotted', '--color', 'violet', '--json'])
    expect(ran.code).toBe(EXIT.ok)
    const edge = (await saved()).edges.e2
    expect(edge).toMatchObject({ means: WORD, label: 'seals' })
    const plain = await drawing()
    const usual = await arch3d(['update-connector', plain, 'e2', '--label', 'seals', '--dotted', '--color', 'violet', '--json'])
    expect(edge.style).toEqual((await saved(plain)).edges.e2.style)
    expect(Object.keys(JSON.parse(ran.out))).toEqual(Object.keys(JSON.parse(usual.out)))
  })

  it('with nothing to change names --means among what it changes', async () => {
    expect((await arch3d(['update-connector', file, 'e1'])).err).toContain('--means')
  })
})

/** The longest refusal of a word: the sentence of the operation with what it shows of the word, on one line. */
const LONGEST_REFUSAL = 400

/** Words that the table does not hold, each made here so that no row carries a mark that a reader cannot see. */
const NOT_OF_THE_TABLE: Array<[string, string]> = [
  ['a made-up word', 'borrows'],
  ['the word in capitals', WORD.toUpperCase()],
  ['the word with a blank after it', `${WORD} `],
  ['a name of every object', 'constructor'],
  ['the name of a prototype', '__proto__'],
  ['a word with a line break in it', `${WORD}${String.fromCodePoint(10)}borrows`],
  ['a word of 60,000 letters', 'b'.repeat(60_000)],
]

describe('superglass connect and update-connector: a word that the table does not hold', () => {
  const COMMANDS: Array<[string, (word: string) => string[]]> = [
    ['connect', (word) => ['connect', file, 'Vault', 'Clerk', '--means', word]],
    ['update-connector', (word) => ['update-connector', file, 'e1', '--means', word]],
  ]

  describe.each(COMMANDS)('%s', (_name, line) => {
    it.each(NOT_OF_THE_TABLE)('refuses %s in one line of the operation and changes nothing', async (_what, word) => {
      const was = await bytes()
      const refused = await arch3d(line(word))
      expect(refused.code).toBe(EXIT.refused)
      expect(refused.out).toBe('')
      expect(refused.err.trimEnd().split('\n')).toHaveLength(1)
      expect(refused.err).toContain(`"means" must be one of ${LINE_MEANINGS.map((one) => `"${one}"`).join(', ')}, not `)
      expect(refused.err.length).toBeLessThan(LONGEST_REFUSAL)
      expect(await bytes()).toBe(was)
    })

    it('never sees a word longer than one argument may be', async () => {
      const was = await bytes()
      const refused = await arch3d(line('b'.repeat(LONGEST_ARGUMENT + 1)))
      expect(refused.code).toBe(EXIT.usage)
      expect(refused.err).toContain(`one argument holds ${LONGEST_ARGUMENT} at the most`)
      expect(await bytes()).toBe(was)
    })
  })

  it('connect refuses none as any other word: a new connector has nothing to take off', async () => {
    const was = await bytes()
    const refused = await arch3d(['connect', file, 'Vault', 'Clerk', '--means', 'none'])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('not "none"')
    expect(await bytes()).toBe(was)
  })

  it.each(['', '   '])('connect leaves the empty word %j to the operation', async (blank) => {
    const was = await bytes()
    const refused = await arch3d(['connect', file, 'Vault', 'Clerk', '--means', blank])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain(`"means" must be one of ${LINE_MEANINGS.map((one) => `"${one}"`).join(', ')}, not "${blank}".`)
    expect(await bytes()).toBe(was)
  })
})

describe('superglass connect and update-connector: the help of --means', () => {
  it('connect names every word of the table and says once which way it reads between <from> and <to>', async () => {
    const help = (await arch3d(['connect', '--help'])).out
    const lines = meansLines(help)
    for (const word of LINE_MEANINGS) {
      expect(lines).toContain(word)
      expect(times(help, meaningReads(word, '<from>', '<to>'))).toBe(1)
    }
    expect(lines).toContain('a double line')
    expect(lines).not.toContain('none')
  })

  it('update-connector names every word, says once which way it reads along the connector, and that none takes it off', async () => {
    const help = (await arch3d(['update-connector', '--help'])).out
    const lines = meansLines(help)
    for (const word of LINE_MEANINGS) {
      expect(lines).toContain(word)
      expect(times(help, meaningReads(word, 'the shape at its start', 'the shape at its end'))).toBe(1)
    }
    expect(lines).toContain('a double line')
    expect(lines).toContain('none takes it off')
  })
})
