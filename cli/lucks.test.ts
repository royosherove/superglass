import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import type { ArchDocument, RunSummary } from '../src/model/types'
import { serializeDocument } from '../src/model/validate'
import { loadSample } from '../src/samples'
import { inFlags } from './commands/factory'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * Many lucks at once from the command line:
 * `superglass run <diagram> [<scenario>] --lucks <n>`, from the flags that were typed, worked out in the command's
 * own process (a workspace folder, a file of its own) and through a running server. The run that is printed and
 * the exit code stay those of the one run; the count stands before the last line.
 */

const MAIL = 'Every email, then in batches'
const TICKETS = 'A ticket becomes a merged pull request'
const BLOCK = [
  'Over 40 runs (1 to 40):',
  '- Keeps up on 37; falls behind at Inbox on 3 (runs 4, 15, 20).',
  '- Expected: Times a person was needed under 20: met on all 40.',
  '- Expected: Cost for each one done under $0.60: met on 39 (not on run 20).',
  '- Lead time 13 min to 4.9 h typical; cost $0.40 to $1.21 each.',
]
const LAST = 'Simulated in Superglass, run 1. 30 of 39 shapes run on usual numbers.'

let root: string
let dir: string

const io = (): Io => ({
  out: () => {},
  err: () => {},
  outBytes: () => {},
  readStdin: async () => '',
  env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
  cwd: root,
  home: path.join(root, 'home'),
})

async function arch3d(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const code = await run(args, { ...io(), out: (text) => out.push(text), err: (text) => err.push(text) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** A text without its block of a count: the lines from the block's first to the blank line after it are taken out. */
function withoutBlock(text: string): string {
  const lines = text.split('\n')
  const from = lines.findIndex((line) => line.startsWith('Over ') || line.startsWith('No runs were counted.'))
  if (from < 0) return text
  let to = from
  while (to < lines.length && lines[to] !== '') to += 1
  return [...lines.slice(0, from), ...lines.slice(to + 1)].join('\n')
}

/**
 * A run's own text as an answer says it that says what other lucks give: its line "Cannot say:" no longer sends
 * the reader to try another luck. The sentence is the bottleneck's block's own.
 */
const noTry = (text: string): string => text.replace('\nCannot say: One run. Different chances change this: run it again. ', '\nCannot say: ').replace(' Few pieces of work: different chances change this a good deal.', '')

/** A kept run without what differs between two keeps of one run: its id and the moment it was kept at. */
const summed = ({ id: _id, keptAt: _keptAt, ...rest }: RunSummary): Omit<RunSummary, 'id' | 'keptAt'> => rest

const keptIn = async (file: string): Promise<RunSummary[]> => (JSON.parse(await readFile(file, 'utf8')) as ArchDocument).factory?.kept ?? []

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-lucks-'))
  dir = path.join(root, 'ws')
  await mkdir(dir, { recursive: true })
  // The examples as they ship, saved under their ids; the reference twice more, to keep runs in.
  for (const [id, sample] of [['agent-platform-2027', 'agent-platform-2027'], ['kept-plain', 'agent-platform-2027'], ['kept-counted', 'agent-platform-2027'], ['ticket-to-pull-request', 'ticket-to-pull-request']]) {
    const doc = loadSample(sample)
    if (!doc) throw new Error(`no example ${sample}`)
    await writeFile(path.join(dir, `${id}.superglass.json`), serializeDocument(doc))
  }
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('superglass run --lucks <n>, worked out in the command\'s own process', () => {
  it('--lucks 40 prints the run as before, then the count, then the last line of the run\'s own text', async () => {
    const plain = await arch3d(['run', 'agent-platform-2027', MAIL, '--dir', dir])
    const counted = await arch3d(['run', 'agent-platform-2027', MAIL, '--lucks', '40', '--dir', dir])
    expect([plain.code, counted.code]).toEqual([EXIT.ok, EXIT.ok])
    const lines = counted.out.split('\n')
    const from = lines.indexOf(BLOCK[0])
    expect(lines.slice(from)).toEqual([...BLOCK, '- Run 1, the one above: better than 26 of the 40, by the slow lead time (1.3 h). The worst is run 20, the typical one run 24, the best run 32.', '', LAST])
    // The run as before, but for the one sentence that sent its reader to try another luck.
    expect(plain.out).toContain('\nCannot say: One run. Different chances change this: run it again. This run lasts a working day: ')
    expect(counted.out).not.toContain('Different chances change this')
    expect(counted.out).toContain('\nCannot say: This run lasts a working day: ')
    expect(withoutBlock(counted.out)).toBe(noTry(plain.out))
    // The same on a diagram that is a file of its own.
    const file = await arch3d(['run', path.join(dir, 'agent-platform-2027.superglass.json'), MAIL, '--lucks', '40'])
    expect(file.code).toBe(EXIT.ok)
    expect(file.out).toBe(counted.out)
  })

  it('--seed 4 --lucks 40 answers run 4 and counts the same forty; --seed 4 alone gives that same run', async () => {
    const four = await arch3d(['run', 'agent-platform-2027', MAIL, '--seed', '4', '--dir', dir])
    const counted = await arch3d(['run', 'agent-platform-2027', MAIL, '--seed', '4', '--lucks', '40', '--dir', dir])
    expect([four.code, counted.code]).toEqual([EXIT.ok, EXIT.ok])
    expect(counted.out).toContain('Falls behind at Inbox')
    const lines = counted.out.split('\n')
    const from = lines.indexOf(BLOCK[0])
    expect(lines.slice(from)).toEqual([
      ...BLOCK,
      '- Run 4, the one above: better than 2 of the 40, by how much gets done (10 of 30 done). The worst is run 20, the typical one run 24, the best run 32.',
      '',
      'Simulated in Superglass, run 4. 30 of 39 shapes run on usual numbers.',
    ])
    expect(withoutBlock(counted.out)).toBe(noTry(four.out))
    // The same forty, whatever luck the run itself has.
    const asJson = async (args: string[]): Promise<any> => JSON.parse((await arch3d(['run', 'agent-platform-2027', MAIL, ...args, '--dir', dir, '--json'])).out)
    const own = await asJson(['--lucks', '40'])
    const other = await asJson(['--seed', '4', '--lucks', '40'])
    expect(other.seed).toBe(4)
    expect(other.lucks.digest).toBe(own.lucks.digest)
    expect(other.lucks.verdict).toEqual(own.lucks.verdict)
    expect(other.lucks.luck).toEqual({ seed: 4, standing: 'among', betterThan: 2 })
    expect(own.lucks.luck).toEqual({ seed: 1, standing: 'among', betterThan: 26 })
  })

  it('--json carries "lucks": ids and numbers, and nothing else of the answer changes', async () => {
    const plain = JSON.parse((await arch3d(['run', 'agent-platform-2027', MAIL, '--dir', dir, '--json'])).out)
    const counted = JSON.parse((await arch3d(['run', 'agent-platform-2027', MAIL, '--lucks', '40', '--dir', dir, '--json'])).out)
    expect('lucks' in plain).toBe(false)
    expect(Object.keys(counted.lucks)).toEqual(['of', 'from', 'to', 'same', 'digest', 'verdict', 'checks', 'spread', 'luck', 'worst', 'typical', 'best'])
    expect([counted.lucks.of, counted.lucks.from, counted.lucks.to, counted.lucks.same]).toEqual([40, 1, 40, false])
    expect(counted.lucks.digest).toMatch(/^[0-9a-f]{16}$/)
    expect(counted.lucks.verdict.map((row: { group: string; count: number }) => [row.group, row.count])).toEqual([['keepsUp', 37], ['fallsBehind', 3]])
    expect(counted.lucks.verdict[1]).toEqual({ group: 'fallsBehind', count: 3, lucks: [4, 15, 20], at: [{ shape: 'n_inbox', name: 'Inbox', count: 3 }] })
    expect(counted.lucks.checks[1]).toEqual({ say: 'Cost for each one done under $0.60', met: 39, notMet: 1, unknown: 0, notOn: [20] })
    expect(Object.keys(counted.lucks.spread)).toEqual(['done', 'leadTime', 'leadTimeSlow', 'costEach', 'ended'])
    expect([counted.lucks.worst, counted.lucks.typical, counted.lucks.best]).toEqual([20, 24, 32])
    const { lucks: _lucks, text, ...rest } = counted
    const { text: plainText, ...plainRest } = plain
    expect(rest).toEqual(plainRest)
    expect(withoutBlock(text)).toBe(noTry(plainText))
  })

  it('with --what-if it counts the same lucks with none too, and the exit code stays that of the one run', async () => {
    const plain = await arch3d(['run', 'ticket-to-pull-request', TICKETS, '--what-if', 'Twice the tickets', '--dir', dir])
    const counted = await arch3d(['run', 'ticket-to-pull-request', TICKETS, '--what-if', 'Twice the tickets', '--lucks', '4', '--dir', dir, '--json'])
    // An expectation of the run that is answered failed: 4, with the count and without it.
    expect([plain.code, counted.code]).toEqual([EXIT.refused, EXIT.refused])
    const answer = JSON.parse(counted.out)
    expect(Object.keys(answer.lucks.without)).toEqual(['digest', 'verdict', 'checks', 'pair'])
    expect(Object.keys(answer.lucks.without.pair)).toEqual(['number', 'more', 'less', 'same', 'unknown'])
    const lines = (answer.text as string).split('\n')
    const from = lines.indexOf('Over 4 runs (1 to 4):')
    expect(from).toBeGreaterThan(0)
    expect(lines[from + 2].startsWith('- With no what-if ')).toBe(true)
    expect(withoutBlock(answer.text).trimEnd()).toBe(noTry(plain.out))
    // On the mail day run 20 misses an expectation and the run that is answered, run 1, misses none: 0.
    expect((await arch3d(['run', 'agent-platform-2027', MAIL, '--lucks', '40', '--dir', dir])).code).toBe(EXIT.ok)
  })

  it('says that nothing was counted where chance plays no part, and exits as without the flag', async () => {
    const plain = await arch3d(['run', 'agent-platform-2027', 'Month-end close', '--part', 'lead', '--dir', dir])
    const lead = await arch3d(['run', 'agent-platform-2027', 'Month-end close', '--part', 'lead', '--lucks', '40', '--dir', dir])
    expect(lead.code).toBe(plain.code)
    expect(lead.out).toContain('\n\nNo runs were counted. One piece of work goes the main way: chance plays no part.\n\nSimulated in Superglass, run 1.')
    expect(withoutBlock(lead.out)).toBe(plain.out)
    const asJson = JSON.parse((await arch3d(['run', 'agent-platform-2027', 'Month-end close', '--part', 'lead', '--lucks', '40', '--dir', dir, '--json'])).out)
    expect(asJson.lucks).toEqual({ of: 0, why: 'One piece of work goes the main way: chance plays no part.' })
    const tour = await arch3d(['run', 'agent-platform-2027', 'The platform, part by part', '--lucks', '40', '--dir', dir])
    expect(tour.code).toBe(EXIT.ok)
    expect(tour.out).toBe('A tour in 8 steps: nothing travels\n\nNo runs were counted. This scenario is a tour: chance plays no part.')
  })

  it('refuses --lucks with no number and a number that is not allowed, each in a sentence, with the flag that was typed', async () => {
    // With no number the flag says the numbers it takes and an example, at the end of
    // the line and before another flag alike; nothing is run.
    for (const after of [[], ['--seed', '4'], ['--plays']]) {
      const alone = await arch3d(['run', 'agent-platform-2027', MAIL, '--dir', dir, '--lucks', ...after])
      expect(alone.code).toBe(EXIT.usage)
      expect(alone.err).toBe('superglass: --lucks needs a number of runs, 2 to 200: --lucks 40.\nRun "npx superglass run --help" for its options.')
      expect(alone.out).toBe('')
    }
    // To a script that asked for JSON the same sentence, as JSON, wherever --json stands.
    for (const line of [['--lucks', '--json'], ['--json', '--lucks']]) {
      const alone = await arch3d(['run', 'agent-platform-2027', MAIL, '--dir', dir, ...line])
      expect(alone.code).toBe(EXIT.usage)
      expect(JSON.parse(alone.err)).toEqual({ error: '--lucks needs a number of runs, 2 to 200: --lucks 40.', exit: EXIT.usage })
    }
    // It is this flag's sentence alone: another flag with no value says what it always said.
    const seed = await arch3d(['run', 'agent-platform-2027', MAIL, '--dir', dir, '--seed'])
    expect(seed.code).toBe(EXIT.usage)
    expect(seed.err).toBe('superglass: --seed needs a value.\nRun "npx superglass run --help" for its options.')
    const keep = await arch3d(['run', 'agent-platform-2027', MAIL, '--dir', dir, '--keep', '--lucks', '40'])
    expect(keep.err).toContain('--keep needs a value. For a value that starts with a dash, write --keep=<value>.')
    for (const written of ['x', '2.5', '', '40 runs']) {
      const wrong = await arch3d(['run', 'agent-platform-2027', MAIL, `--lucks=${written}`, '--dir', dir])
      expect(wrong.code).toBe(EXIT.usage)
      expect(wrong.err).toContain(`--lucks must be a whole number from 2 to 200, not "${written}".`)
      expect(wrong.out).toBe('')
    }
    for (const written of ['1', '500', '0', '-3']) {
      const refused = await arch3d(['run', 'agent-platform-2027', MAIL, `--lucks=${written}`, '--dir', dir])
      expect(refused.code).toBe(EXIT.refused)
      expect(refused.err).toContain(`--lucks must be a whole number from 2 to 200, not ${written}.`)
      expect(refused.err).not.toContain('"lucks"')
      expect(refused.out).toBe('')
    }
    expect(inFlags('"lucks" must be a whole number from 2 to 200, not 500.')).toBe('--lucks must be a whole number from 2 to 200, not 500.')
    // A recorded run is read as it happened: beside --import the flag is refused by its name.
    const recorded = await arch3d(['run', 'agent-platform-2027', '--import', path.join(root, 'no-such.json'), '--lucks', '40', '--dir', dir])
    expect(recorded.code).toBe(EXIT.refused)
    expect(recorded.err).toContain('A recorded run is read as it happened: --lucks reads a simulated run. With --import give --trace or nothing.')
  })

  it('the usage line and the help say the flag, what it counts, an example and the shape of the JSON', async () => {
    const help = (await arch3d(['run', '--help'])).out
    expect(help).toContain('[--seed <n>] [--lucks <n>] [--as-drawn]')
    expect(help).toContain('  --lucks <n>            also count over this many runs, each with different chances, 2 to 200')
    expect(help).toContain('whatever --seed says')
    expect(help).toContain('the exit code stay those of the one run')
    expect(help).toContain('  superglass run ticket-line "A working day" --lucks 40')
    expect(help).toContain('with --lucks: lucks: { of, from, to, same, digest, verdict: [{ group,')
    expect(help).toContain('count, lucks, little, at }], checks: [{ say, met, notMet, unknown, notOn }], spread,')
    expect(help).toContain('{ of: 0, why } where chance plays no part')
  })

  it('--keep with --lucks writes the kept run a plain --keep writes, and nothing of a count', async () => {
    for (const where of ['folder', 'file'] as const) {
      const target = (id: string): string[] => (where === 'folder' ? [id, MAIL, '--dir', dir] : [path.join(dir, `${id}.superglass.json`), MAIL])
      const plain = await arch3d(['run', ...target('kept-plain'), '--keep', `baseline ${where}`])
      const counted = await arch3d(['run', ...target('kept-counted'), '--keep', `baseline ${where}`, '--lucks', '40'])
      expect([plain.code, counted.code]).toEqual([EXIT.ok, EXIT.ok])
      const kept = await keptIn(path.join(dir, 'kept-counted.superglass.json'))
      expect(kept.map(summed)).toEqual((await keptIn(path.join(dir, 'kept-plain.superglass.json'))).map(summed))
      expect(kept.at(-1)?.name).toBe(`baseline ${where}`)
      expect(JSON.stringify(kept)).not.toContain('lucks')
      // The count before the last line, and the line of the kept run after it, as a plain --keep ends.
      const lines = counted.out.split('\n')
      expect(lines.slice(-3)).toEqual([LAST, '', `Kept as "baseline ${where}": compare a later run with it ("compare": "baseline ${where}").`])
      expect(lines.slice(lines.indexOf(BLOCK[0]), lines.indexOf(BLOCK[0]) + 5)).toEqual(BLOCK)
      expect(withoutBlock(counted.out)).toBe(noTry(plain.out))
    }
  })
})

describe('superglass run --lucks <n> through a running server', () => {
  let running: RunningServer

  beforeAll(async () => {
    const appDir = path.join(root, 'dist')
    await mkdir(appDir, { recursive: true })
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
    running = await startServer({ dir, port: 0, appDir })
  })

  afterAll(async () => {
    await running.close()
  })

  it('the server counts, and the command prints what it prints in its own process', async () => {
    const here = await arch3d(['run', 'agent-platform-2027', MAIL, '--seed', '4', '--lucks', '40', '--dir', dir])
    const there = await arch3d(['run', 'agent-platform-2027', MAIL, '--seed', '4', '--lucks', '40', '--server', running.url])
    expect([here.code, there.code]).toEqual([EXIT.ok, EXIT.ok])
    expect(there.out).toBe(here.out)
    const hereJson = JSON.parse((await arch3d(['run', 'agent-platform-2027', MAIL, '--lucks', '40', '--dir', dir, '--json'])).out)
    const thereJson = JSON.parse((await arch3d(['run', 'agent-platform-2027', MAIL, '--lucks', '40', '--server', running.url, '--json'])).out)
    expect(thereJson.lucks).toEqual(hereJson.lucks)
    expect(thereJson.text).toBe(hereJson.text)
  })

  it('a number that is not allowed is refused by the server and said with the flag that was typed', async () => {
    const refused = await arch3d(['run', 'agent-platform-2027', MAIL, '--lucks', '500', '--server', running.url])
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('--lucks must be a whole number from 2 to 200, not 500.')
    const lead = await arch3d(['run', 'agent-platform-2027', MAIL, '--part', 'lead', '--lucks', '40', '--server', running.url])
    expect(lead.code).toBe(EXIT.ok)
    expect(lead.out).toContain('No runs were counted. One piece of work goes the main way: chance plays no part.')
  })
})
