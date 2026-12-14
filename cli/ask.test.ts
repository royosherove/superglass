import { readFile } from 'node:fs/promises'
import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_SOONEST_MS, inputEnded, TYPED_AHEAD_LINES_MOST, TYPED_AHEAD_READ_MS, typedAheadIsGone, typedLine } from './ask'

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
})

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

  it.each([false, true])('is empty at once at a later question where the input has ended (a terminal: %s), and the input says that it has ended', async (terminal) => {
    const stream = keyboard(terminal)
    expect(inputEnded()).toBe(false)
    const first = answered()
    stream.end()
    expect(await first).toBe('')
    expect(inputEnded()).toBe(true)
    expect(await answered()).toBe('')
  })
})

/**
 * A terminal that is read by lines, as a system keeps one: what was typed ahead waits in it, and it hands that
 * once it is turned from reading by lines. What is left of it reaches the reader of lines with the next thing
 * that is typed. `readByLines` is over when the terminal was turned back; `turnedBack()` is over when it is
 * turned back the next time, at a later question; `ahead` is typed while no question waits.
 */
function lineTerminal(ahead: string): {
  stream: PassThrough & { setRawMode: (raw: boolean) => void }
  turned: boolean[]
  readByLines: Promise<void>
  turnedBack: () => Promise<void>
  ahead: (text: string) => void
  typed: (text: string) => void
} {
  let held = ahead
  let back = (): void => {}
  const turnedBack = (): Promise<void> => new Promise<void>((done) => (back = done))
  const readByLines = turnedBack()
  const turned: boolean[] = []
  const stream = Object.assign(keyboard(true), {
    setRawMode: (raw: boolean): void => {
      turned.push(raw)
      if (!raw) return back()
      if (held !== '') stream.write(held)
      held = ''
    },
  })
  return { stream, turned, readByLines, turnedBack, ahead: (text) => void (held += text), typed: (text) => void stream.write(`${held}${text}`) }
}

describe('what a terminal holds when a question is asked', () => {
  it('is read away for 50 ms, far sooner than a person answers', () => {
    expect(TYPED_AHEAD_READ_MS).toBe(50)
    expect(TYPED_AHEAD_READ_MS * 4).toBeLessThan(ANSWER_SOONEST_MS)
  })

  it('is read away where it is a line with its Enter: y and Enter typed ahead, then Enter alone at the question, is an empty answer', async () => {
    const terminal = lineTerminal('y\n')
    const answer = answered()
    await terminal.readByLines
    terminal.typed('\n')
    expect(await answer).toBe('')
    expect(terminal.turned).toEqual([true, false])
  })

  it('is read away where it is a y and Ctrl+D: Enter alone at the question is an empty answer', async () => {
    const terminal = lineTerminal(`y${String.fromCharCode(4)}`)
    const answer = answered()
    await terminal.readByLines
    terminal.typed('\n')
    expect(await answer).toBe('')
  })

  it('is no answer where the input ends while it is read away: the answer is empty, and the terminal is read by lines again', async () => {
    const terminal = lineTerminal('y')
    const answer = answered()
    terminal.stream.end()
    expect(await answer).toBe('')
    expect(terminal.turned).toEqual([true, false])
  })

  it('is read away at every question of one process: at a second and a third question a y typed ahead and then Enter alone is an empty answer, and y and Enter typed after the question is the answer y', async () => {
    const terminal = lineTerminal('')
    const first = answered()
    await terminal.readByLines
    terminal.typed('n\n')
    expect(await first).toBe('n')

    terminal.ahead('y')
    const second = terminal.turnedBack()
    const none = answered()
    await second
    terminal.typed('\n')
    expect(await none).toBe('')

    terminal.ahead('y')
    const third = terminal.turnedBack()
    const yes = answered()
    await third
    terminal.typed('y\n')
    expect(await yes).toBe('y')
    expect(terminal.turned).toEqual([true, false, true, false, true, false])
  })

  it.each([
    ['a line with its Enter', 'y\n', 1],
    ['a half line', 'y', 1],
    ['nothing', '', 0],
  ])('is read away before a question too, and each piece that is read away is told to whoever asks: %s', async (_, ahead, pieces) => {
    const terminal = lineTerminal(ahead)
    const told = vi.fn()
    expect(await typedAheadIsGone(terminal.stream as unknown as NodeJS.ReadStream, told)).toBe(true)
    expect(told).toHaveBeenCalledTimes(pieces)
    expect(terminal.turned).toEqual([true, false])
  })

  it('is not read away where standard input is no terminal: nothing is turned, and a pipe hands its line at once', async () => {
    const turned = vi.fn()
    const stream = Object.assign(keyboard(), { setRawMode: turned })
    const answer = answered()
    stream.write('y\n')
    expect(await answer).toBe('y')
    expect(turned).not.toHaveBeenCalled()
  })
})

describe('a half line that a terminal holds when a question is asked', () => {
  it('is read away too: a y typed ahead with no Enter, then Enter alone at the question, is an empty answer, and the terminal is read by lines again before the answer is waited for', async () => {
    const terminal = lineTerminal('y')
    const answer = answered()
    await terminal.readByLines
    expect(terminal.turned).toEqual([true, false])
    terminal.typed('\n')
    expect(await answer).toBe('')
    expect(terminal.turned).toEqual([true, false])
  })

  it('is read away after the whole lines before it: lines and a y typed ahead, then Enter alone, is an empty answer', async () => {
    const terminal = lineTerminal('n\ny\ny')
    const answer = answered()
    await terminal.readByLines
    terminal.typed('\n')
    expect(await answer).toBe('')
  })

  it('leaves what is typed after the question: y and Enter is the answer y, and the end of input with no line is an empty answer', async () => {
    const yes = lineTerminal('')
    const answer = answered()
    await yes.readByLines
    yes.typed('y\n')
    expect(await answer).toBe('y')
    expect(yes.turned).toEqual([true, false])

    const ended = lineTerminal('')
    const none = answered()
    await ended.readByLines
    ended.stream.end()
    expect(await none).toBe('')
  })

  it('stays where the terminal cannot be turned from reading by lines: the line is read as it comes', async () => {
    const terminal = lineTerminal('')
    terminal.stream.setRawMode = () => {
      throw Object.assign(new Error('not a terminal'), { code: 'ENOTTY' })
    }
    const answer = answered()
    terminal.typed('y\n')
    expect(await answer).toBe('y')
  })

  it('is read away where the terminal cannot be turned back afterwards: the answer is the line typed after the question', async () => {
    const terminal = lineTerminal('y')
    const turn = terminal.stream.setRawMode
    terminal.stream.setRawMode = (raw) => {
      turn(raw)
      if (!raw) throw Object.assign(new Error('input/output error'), { code: 'EIO' })
    }
    const answer = answered()
    await terminal.readByLines
    terminal.typed('n\n')
    expect(await answer).toBe('n')
  })
})

/** A terminal that cannot be turned from reading by lines: nothing is read away, and only the bound holds. */
function plainTerminal(): PassThrough {
  return keyboard(true)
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

  it('is thrown away too where the terminal was read away first', async () => {
    const terminal = lineTerminal('y\n')
    const question = asked()
    await terminal.readByLines
    await question.types('y\n')
    expect(question.got).toBeUndefined()
    question.at = 400
    await question.types('y\n')
    expect(question.got).toBe('y')
    expect(terminal.stream.readableLength).toBe(0)
  })

  it('is the answer where standard input is no terminal: a pipe hands its line at once', async () => {
    keyboard()
    const question = asked()
    await question.types('y\n')
    expect(question.got).toBe('y')
  })
})

describe('the page of the command line', () => {
  it('says that what was typed before the question is shown is not taken as its answer', async () => {
    const page = (await readFile(new URL('../docs/cli.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain('a "y" from a pipe does not count. What was typed before the question is shown is not taken as its answer either.')
    expect(page).not.toMatch(/A line typed before the question|Anything typed before/)
  })
})
