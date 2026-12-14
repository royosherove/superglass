import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../../server'
import { answerOr } from '../../server/testing/slowRunner'
import { TECH } from '../../src/name.mjs'
import { ANSWER_SOONEST_MS } from '../ask'
import { settingsFile } from './saidNo'
import { arch3d, homeOf, testServer } from './testing'
import { offerWords as say } from './words'

/**
 * `start` at a terminal where a person typed before the list was shown, or sooner after it than a person
 * answers. The reader of the keyboard is the real one, with the clock of the system; the terminal is a
 * stand-in that is read by lines, as a system keeps one. The agents are stand-ins, and every row has a home
 * of its own.
 */

let root: string
let server: RunningServer
let dir: string
let made = 0

/** The last three lines of the question for several things. */
const SAYS = ['Enter alone or n: none, and start does not ask again.', 'It also does not ask again about numbers you leave out.', 'Any other line: nothing is set up, nothing is remembered.']

/**
 * A terminal that holds what was typed `ahead` and hands it once it is turned from reading by lines.
 * `turnedBack(times)` is over when it was turned back to reading by lines so many times: once before the
 * question is shown, and once more when the answer is waited for.
 */
function terminalHolding(ahead: string): { stream: PassThrough; turnedBack: (times: number) => Promise<void> } {
  let held = ahead
  let back = 0
  const waiting: { times: number; done: () => void }[] = []
  const stream = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode: (raw: boolean): void => {
      if (raw) {
        if (held !== '') stream.write(held)
        held = ''
        return
      }
      back += 1
      for (const { times, done } of waiting) if (back >= times) done()
    },
  })
  vi.spyOn(process, 'stdin', 'get').mockReturnValue(stream as unknown as typeof process.stdin)
  return { stream, turnedBack: (times) => new Promise<void>((done) => void waiting.push({ times, done })) }
}

/** A person: the root of a home of their own, which is there and holds nothing. */
async function person(): Promise<string> {
  const own = path.join(root, `person-${made++}`)
  await mkdir(homeOf(own), { recursive: true })
  return own
}

/** The question stands and its answer is waited for: the terminal was turned back twice. A row waits for that no longer than a test waits for another process. */
const asked = (terminal: ReturnType<typeof terminalHolding>): Promise<unknown> => answerOr(terminal.turnedBack(2), undefined)

const start = (own: string): ReturnType<typeof arch3d> => arch3d(own, ['start', '--dir', dir], { env: { SUPERGLASS_PORT: String(server.port) }, terminal: true })
const declined = async (own: string): Promise<unknown> => JSON.parse(await readFile(settingsFile(homeOf(own)), 'utf8'))
const EVERY_NO = { declined: { 'skill-claude': true, 'skill-codex': true, 'skill-kiro': true } }
/** Longer than the soonest that a person answers, on the clock of the system. */
const LATER = ANSWER_SOONEST_MS + 150

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'start-typed-'))
  dir = path.join(root, 'app', 'diagrams')
  server = await testServer(path.join(root, 'app'), dir, { found: ['claude', 'codex', 'kiro'] })
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

describe('start at a terminal where something was typed that is not read', () => {
  it('y and Enter typed before the list was shown, then Enter alone: one line right above the question says that it was not read, and what is kept is what the question says: nothing is set up, a no for each numbered thing, and no list at the next start', async () => {
    const own = await person()
    const terminal = terminalHolding('y\n')
    const running = start(own)
    await asked(terminal)
    await wait(LATER)
    terminal.stream.write('\n')
    const ran = await running
    const shown = ran.err.split('\n')
    const at = shown.indexOf('Set up all 3? Type y and Enter.')
    expect(shown.slice(at - 2, at)).toEqual([say.address(`http://127.0.0.1:${server.port}`), 'What you typed before this list was shown was not read.'])
    expect(shown.slice(at + 1)).toEqual(['Only some: type their numbers and Enter.', ...SAYS])
    expect(ran.out.split('\n').at(-1)).toMatch(/^Nothing was set up\. Start does not offer these again\. /)
    expect(await declined(own)).toEqual(EVERY_NO)
    expect(await readdir(homeOf(own))).toEqual([path.dirname(TECH.homeSettings.written)])
    terminalHolding('')
    expect((await start(own)).err).not.toContain('Type y and Enter')
  })

  it('nothing typed before the list: no such line stands above the question, and y and Enter typed after it sets up every numbered thing', async () => {
    const own = await person()
    const terminal = terminalHolding('')
    const running = start(own)
    await asked(terminal)
    await wait(LATER)
    terminal.stream.write('y\n')
    const ran = await running
    expect(ran.err).toContain('\nSet up all 3? Type y and Enter.\n')
    expect(ran.err).not.toContain(say.typedBefore)
    expect(ran.err).not.toContain(say.tooSoon)
    expect(ran.out.split('\n').at(-1)).toBe('A new session of each agent picks these up.')
    expect((await readdir(homeOf(own))).sort()).toEqual(['.agents', '.claude', '.kiro'])
  })

  it('y and Enter typed right after the question, sooner than a person answers, then Enter alone: one line under the question says that the line was not read, nothing is set up, and the no for each numbered thing is kept as the question says', async () => {
    const own = await person()
    const terminal = terminalHolding('')
    const running = start(own)
    await asked(terminal)
    terminal.stream.write('y\n')
    await wait(LATER)
    terminal.stream.write('\n')
    const ran = await running
    expect(ran.err.split('\n').slice(-4)).toEqual([...SAYS, 'That line came too soon after the list and was not read.'])
    expect(ran.err).not.toContain(say.typedBefore)
    expect(ran.out.split('\n').at(-1)).toMatch(/^Nothing was set up\. Start does not offer these again\. /)
    expect(await declined(own)).toEqual(EVERY_NO)
  })
})
