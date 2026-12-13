import * as fs from 'node:fs'
import { readFile } from 'node:fs/promises'
import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_SOONEST_MS, TYPED_AHEAD_LINES_MOST, typedLine } from './ask'

// The three calls by which a terminal is read away answer as a row says; in every other row they are the system's own.
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return { ...actual, openSync: vi.fn(actual.openSync), readSync: vi.fn(actual.readSync), closeSync: vi.fn(actual.closeSync) }
})

/** Standard input as a stream that a row writes to and ends; a terminal where the row says so. */
function keyboard(terminal = false): PassThrough {
  const stream = Object.assign(new PassThrough(), { isTTY: terminal })
  vi.spyOn(process, 'stdin', 'get').mockReturnValue(stream as unknown as typeof process.stdin)
  return stream
}

/** A clock at which a second passes between two looks at it: every answer comes long after its question. */
function late(): () => number {
  let at = 0
  return () => (at += 1000)
}

/** The line that was typed, or `never` where no answer comes within a second. The clock is the row's, else `late`. */
const answered = (clock = late()): Promise<string> => Promise.race([typedLine(clock), wait(1000).then(() => 'never')])

afterEach(() => {
  vi.restoreAllMocks()
  for (const call of [fs.openSync, fs.readSync, fs.closeSync]) vi.mocked(call).mockReset()
})

/** A terminal that a second opening finds: each read of it hands so many bytes, and after them it holds nothing. */
function terminalHolds(...reads: number[]): void {
  vi.mocked(fs.openSync).mockReturnValueOnce(41)
  for (const bytes of reads) vi.mocked(fs.readSync).mockReturnValueOnce(bytes)
  vi.mocked(fs.readSync).mockImplementation(() => {
    throw Object.assign(new Error('nothing to read'), { code: 'EAGAIN' })
  })
  vi.mocked(fs.closeSync).mockReturnValue()
}

describe('a line typed at a question', () => {
  it('is the line without its line break, and what is typed after it is not read', async () => {
    const stream = keyboard()
    const answer = answered()
    stream.write('y\nmore')
    expect(await answer).toBe('y')
  })

  it('is empty where the input ends before a line was typed', async () => {
    const stream = keyboard()
    const answer = answered()
    stream.end()
    expect(await answer).toBe('')
  })

  it('is empty where the input ends in the middle of a line: what was typed without a line break is no answer', async () => {
    const stream = keyboard()
    const answer = answered()
    stream.write('y')
    stream.end()
    expect(await answer).toBe('')
  })
})

describe('what a terminal holds when a question is asked', () => {
  it('is read away through a second opening that never waits and is closed again: the answer is the line typed after it', async () => {
    const stream = keyboard(true)
    terminalHolds(2)
    const answer = answered()
    stream.write('n\n')
    expect(await answer).toBe('n')
    expect(vi.mocked(fs.openSync).mock.calls).toEqual([['/proc/self/fd/0', fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOCTTY]])
    expect(vi.mocked(fs.readSync).mock.calls.map(([terminal]) => terminal)).toEqual([41, 41])
    expect(vi.mocked(fs.closeSync).mock.calls).toEqual([[41]])
  })

  it('is no answer where it is more than 65,536 bytes: nothing more is read, and the answer is empty', async () => {
    const stream = keyboard(true)
    terminalHolds(...Array.from({ length: 40 }, () => 4096))
    const answer = answered()
    stream.write('y\n')
    expect(await answer).toBe('')
    expect(vi.mocked(fs.readSync)).toHaveBeenCalledTimes(17)
    expect(vi.mocked(fs.closeSync).mock.calls).toEqual([[41]])
  })

  it('has ended where a read of it hands nothing: the answer is empty and no line is waited for', async () => {
    keyboard(true)
    terminalHolds(0)
    expect(await answered()).toBe('')
    expect(vi.mocked(fs.readSync)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(fs.closeSync).mock.calls).toEqual([[41]])
  })

  it('has ended where a y with no line break and then the end of input were typed ahead: the answer is empty', async () => {
    keyboard(true)
    terminalHolds(1, 0)
    expect(await answered()).toBe('')
    expect(vi.mocked(fs.readSync)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(fs.closeSync).mock.calls).toEqual([[41]])
  })

  it('counts as ended where it is not read by lines and hands nothing while nobody types: a y typed then is a no, never a yes', async () => {
    const stream = keyboard(true)
    terminalHolds(0)
    const answer = answered()
    stream.write('y\n')
    expect(await answer).toBe('')
    expect(stream.readableLength).toBe(2)
  })

  it('stays where the terminal cannot be opened a second time: the line is read as it comes', async () => {
    const stream = keyboard(true)
    vi.mocked(fs.openSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('no such file'), { code: 'ENOENT' })
    })
    const answer = answered()
    stream.write('y\n')
    expect(await answer).toBe('y')
    expect(vi.mocked(fs.readSync)).not.toHaveBeenCalled()
  })

  it('is not looked for where standard input is no terminal', async () => {
    const stream = keyboard()
    const answer = answered()
    stream.write('y\n')
    expect(await answer).toBe('y')
    expect(vi.mocked(fs.openSync)).not.toHaveBeenCalled()
  })
})

/**
 * A terminal that is read by lines, as the system keeps one: what was typed ahead waits in it. Its second opening
 * hands the whole lines of that, and the half line after them only while the terminal is not read by lines. What
 * is left of it reaches the reader of lines with the next thing that is typed.
 */
function lineTerminal(ahead: string): { stream: PassThrough & { setRawMode: (raw: boolean) => void }; turned: boolean[]; typed: (text: string) => void } {
  let held = ahead
  const turned: boolean[] = []
  const stream = Object.assign(keyboard(true), { setRawMode: (raw: boolean) => void turned.push(raw) })
  vi.mocked(fs.openSync).mockReturnValueOnce(41)
  vi.mocked(fs.closeSync).mockReturnValue()
  vi.mocked(fs.readSync).mockImplementation((_, into) => {
    const ready = turned.at(-1) === true ? held : held.slice(0, held.lastIndexOf('\n') + 1)
    if (ready === '') throw Object.assign(new Error('nothing to read'), { code: 'EAGAIN' })
    held = held.slice(ready.length)
    return (into as Buffer).write(ready)
  })
  return { stream, turned, typed: (text) => void stream.write(`${held}${text}`) }
}

describe('a half line that a terminal holds when a question is asked', () => {
  it('is read away too: a y typed ahead with no Enter, then Enter alone at the question, is an empty answer, and the terminal is read by lines again before the answer is waited for', async () => {
    const terminal = lineTerminal('y')
    const answer = answered()
    terminal.typed('\n')
    expect(await answer).toBe('')
    expect(terminal.turned).toEqual([true, false])
    expect(vi.mocked(fs.openSync)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(fs.closeSync).mock.calls).toEqual([[41]])
  })

  it('is read away after the whole lines before it: lines and a y typed ahead, then Enter alone, is an empty answer', async () => {
    const terminal = lineTerminal('n\ny\ny')
    const answer = answered()
    terminal.typed('\n')
    expect(await answer).toBe('')
  })

  it('leaves what is typed after the question: y and Enter is the answer y, and the end of input with no line is an empty answer', async () => {
    const yes = lineTerminal('')
    const answer = answered()
    yes.typed('y\n')
    expect(await answer).toBe('y')
    expect(yes.turned).toEqual([true, false])

    const ended = lineTerminal('')
    const none = answered()
    ended.stream.end()
    expect(await none).toBe('')
  })

  it('counts with the lines before it: more than 65,536 bytes typed ahead in all is an empty answer', async () => {
    const terminal = lineTerminal(`${'x'.repeat(40_000)}\n${'y'.repeat(30_000)}`)
    const answer = answered()
    terminal.typed('\ny\n')
    expect(await answer).toBe('')
    expect(terminal.turned).toEqual([true, false])
  })

  it('stays where the terminal cannot be turned from reading by lines: the line is read as it comes, as where it cannot be opened a second time', async () => {
    const terminal = lineTerminal('')
    terminal.stream.setRawMode = () => {
      throw Object.assign(new Error('not a terminal'), { code: 'ENOTTY' })
    }
    const answer = answered()
    terminal.typed('y\n')
    expect(await answer).toBe('y')
    expect(vi.mocked(fs.closeSync).mock.calls).toEqual([[41]])
  })
})

/** A terminal that cannot be opened a second time, as on a system that has no such path: nothing is read away. */
function plainTerminal(): PassThrough {
  const stream = keyboard(true)
  vi.mocked(fs.openSync).mockImplementation(() => {
    throw Object.assign(new Error('no such file'), { code: 'ENOENT' })
  })
  return stream
}

/** A question whose clock the row sets: `at` is the time now, and `got` the answer once there is one. */
function asked(): { at: number; got: string | undefined; types: (text: string) => Promise<void>; ends: () => Promise<void> } {
  const stream = process.stdin as unknown as PassThrough
  const question = {
    at: 0,
    got: undefined as string | undefined,
    // What is typed has reached the reader of lines once two turns of the loop have passed.
    types: async (text: string) => {
      stream.write(text)
      await wait(5)
    },
    ends: async () => {
      stream.end()
      await wait(5)
    },
  }
  void typedLine(() => question.at).then((line) => (question.got = line))
  return question
}

describe('an answer that comes sooner after its question than a person can read and type', () => {
  it('has its bound in one place: 400 ms, and five lines', () => {
    expect(ANSWER_SOONEST_MS).toBe(400)
    expect(TYPED_AHEAD_LINES_MOST).toBe(5)
  })

  it('is thrown away at 0 ms: the question waits, and the line typed after the bound is the answer', async () => {
    plainTerminal()
    const question = asked()
    await question.types('y\n')
    expect(question.got).toBeUndefined()
    question.at = 2000
    await question.types('\n')
    expect(question.got).toBe('')
  })

  it('is thrown away at 0 ms, and a y and Enter typed after the bound is a y', async () => {
    plainTerminal()
    const question = asked()
    await question.types('n\n')
    expect(question.got).toBeUndefined()
    question.at = 2000
    await question.types('y\n')
    expect(question.got).toBe('y')
  })

  it('is thrown away at 399 ms, and the bound runs anew from it: 399 ms later is too soon again, 400 ms after that is the answer', async () => {
    plainTerminal()
    const question = asked()
    question.at = 399
    await question.types('y\n')
    expect(question.got).toBeUndefined()
    question.at = 399 + 399
    await question.types('y\n')
    expect(question.got).toBeUndefined()
    question.at = 399 + 399 + 400
    await question.types('n\n')
    expect(question.got).toBe('n')
  })

  it('is taken at 400 ms', async () => {
    plainTerminal()
    const question = asked()
    question.at = 400
    await question.types('y\n')
    expect(question.got).toBe('y')
  })

  it('is thrown away whole where four lines come at once: the question waits for a line typed after them', async () => {
    plainTerminal()
    const question = asked()
    await question.types('y\ny\ny\ny\n')
    expect(question.got).toBeUndefined()
    question.at = 400
    await question.types('y\n')
    expect(question.got).toBe('y')
  })

  it('is a no after the count: five lines at once and then silence is an empty answer', async () => {
    plainTerminal()
    const question = asked()
    await question.types('y\ny\ny\ny\ny\n')
    expect(question.got).toBe('')
  })

  it('is a no after the count where each line comes within the bound of the one before, and a sixth line is not read as an answer', async () => {
    plainTerminal()
    const question = asked()
    for (let line = 1; line <= 4; line++) {
      question.at = line * 399
      await question.types('y\n')
      expect(question.got).toBeUndefined()
    }
    question.at = 5 * 399
    await question.types('y\ny\n')
    expect(question.got).toBe('')
  })

  it('is a no at once where the input ends, before a line and after lines that were thrown away', async () => {
    plainTerminal()
    const first = asked()
    await first.ends()
    expect(first.got).toBe('')

    plainTerminal()
    const second = asked()
    await second.types('y\n')
    expect(second.got).toBeUndefined()
    await second.ends()
    expect(second.got).toBe('')
  })

  it('is thrown away too where the terminal was read away through its second opening', async () => {
    const stream = keyboard(true)
    terminalHolds(2)
    const question = asked()
    await question.types('y\n')
    expect(question.got).toBeUndefined()
    question.at = 400
    await question.types('y\n')
    expect(question.got).toBe('y')
    expect(stream.readableLength).toBe(0)
  })

  it('is the answer where standard input is no terminal: a pipe hands its line at once', async () => {
    keyboard()
    const question = asked()
    await question.types('y\n')
    expect(question.got).toBe('y')
  })
})

describe('the page of the command line', () => {
  it('says of every system that a line typed before the question is not taken as its answer', async () => {
    const page = (await readFile(new URL('../docs/cli.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain('a "y" from a pipe does not count. A line typed before the question is shown is not taken as its answer either.')
    expect(page).not.toContain('On Linux, a "y" typed before the question')
  })
})
