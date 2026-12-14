import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_SOONEST_MS, TYPED_AHEAD_LINES_MOST } from '../ask'
import { answerTyped, typedBefore } from './answer'

/** Standard input as a stream that a row writes to and ends; a terminal unless the row says a pipe. */
function keyboard(terminal = true): PassThrough {
  const stream = Object.assign(new PassThrough(), { isTTY: terminal })
  vi.spyOn(process, 'stdin', 'get').mockReturnValue(stream as unknown as typeof process.stdin)
  return stream
}

/** A clock that a row sets: `passes` milliseconds go by between two looks at it. */
function clockOf(passes: number): { clock: () => number; passes: (ms: number) => void } {
  let at = 0
  let step = passes
  return { clock: () => (at += step), passes: (ms) => void (step = ms) }
}

/** A terminal that is read by lines and holds what was typed `ahead`: it hands that once it is turned from reading by lines. `turned`: each turn, in its order. */
function holding(ahead: string): { stream: PassThrough; turned: boolean[] } {
  const turned: boolean[] = []
  let held = ahead
  const stream = Object.assign(keyboard(), {
    setRawMode: (raw: boolean): void => {
      turned.push(raw)
      if (raw && held !== '') stream.write(held)
      held = ''
    },
  })
  return { stream, turned }
}

const LATE = ANSWER_SOONEST_MS * 2
const SOON = ANSWER_SOONEST_MS / 40

/** The answer, or `never` where none comes within a second. */
const answered = (clock: () => number): Promise<string | null> => Promise.race([answerTyped(clock), wait(1000).then(() => 'never')])

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the answer of a person to a question', () => {
  it.each([
    ['Enter alone', '\n', ''],
    ['n and Enter', 'n\n', 'n'],
    ['y and Enter', 'y\n', 'y'],
  ])('is the line that they typed at it: %s', async (_, typed, line) => {
    const stream = keyboard()
    const answer = answered(clockOf(LATE).clock)
    stream.write(typed)
    expect(await answer).toBe(line)
  })

  it('is the line where the terminal closes right after it', async () => {
    const stream = keyboard()
    const answer = answered(clockOf(LATE).clock)
    stream.write('n\n')
    stream.end()
    expect(await answer).toBe('n')
  })

  it('is the line that comes long after one that was thrown away', async () => {
    const stream = keyboard()
    const { clock, passes } = clockOf(SOON)
    const answer = answered(clock)
    stream.write('y\n')
    await wait(20)
    passes(LATE)
    stream.write('\n')
    expect(await answer).toBe('')
  })

  it('is the line that a pipe hands, at once', async () => {
    const stream = keyboard(false)
    const answer = answered(clockOf(SOON).clock)
    stream.write('n\n')
    expect(await answer).toBe('n')
  })
})

describe('a line that came sooner than a person answers', () => {
  it('is told to whoever asks, once for each such line and not for the answer', async () => {
    const stream = keyboard()
    const { clock, passes } = clockOf(SOON)
    const tooSoon = vi.fn()
    const answer = Promise.race([answerTyped(clock, tooSoon), wait(1000).then(() => 'never')])
    stream.write('y\n')
    await wait(20)
    expect(tooSoon).toHaveBeenCalledTimes(1)
    stream.write('y\n')
    await wait(20)
    expect(tooSoon).toHaveBeenCalledTimes(2)
    passes(LATE)
    stream.write('\n')
    expect(await answer).toBe('')
    expect(tooSoon).toHaveBeenCalledTimes(2)
  })

  it('is told for each line to the last one that is taken, after which nobody answered', async () => {
    const stream = keyboard()
    const tooSoon = vi.fn()
    const answer = Promise.race([answerTyped(clockOf(SOON).clock, tooSoon), wait(1000).then(() => 'never')])
    stream.write('y\n'.repeat(TYPED_AHEAD_LINES_MOST))
    expect(await answer).toBeNull()
    expect(tooSoon).toHaveBeenCalledTimes(TYPED_AHEAD_LINES_MOST)
  })

  it('is never told of a line that came late, nor of a line that a pipe hands at once', async () => {
    for (const [terminal, passes] of [
      [true, LATE],
      [false, SOON],
    ] as const) {
      const stream = keyboard(terminal)
      const tooSoon = vi.fn()
      const answer = Promise.race([answerTyped(clockOf(passes).clock, tooSoon), wait(1000).then(() => 'never')])
      stream.write('y\n')
      expect(await answer).toBe('y')
      expect(tooSoon).not.toHaveBeenCalled()
    }
  })
})

describe('what was typed before a question is shown', () => {
  it.each([
    ['a line with its Enter', 'y\n'],
    ['a half line', 'y'],
    ['several lines', 'n\ny\n1 2'],
  ])('is read away and said to have been typed: %s; the line typed after it is the answer', async (_, ahead) => {
    const { stream, turned } = holding(ahead)
    expect(await typedBefore()).toBe(true)
    expect(turned).toEqual([true, false])
    const answer = answered(clockOf(LATE).clock)
    await wait(100)
    stream.write('\n')
    expect(await answer).toBe('')
  })

  it('is not said where nothing was typed: the terminal is read by lines again, and the line typed after it is the answer', async () => {
    const { stream, turned } = holding('')
    expect(await typedBefore()).toBe(false)
    expect(turned).toEqual([true, false])
    const answer = answered(clockOf(LATE).clock)
    await wait(100)
    stream.write('y\n')
    expect(await answer).toBe('y')
  })

  it('is not looked for through a pipe, at a terminal that cannot be turned from reading by lines, or where the input has ended', async () => {
    const turn = vi.fn()
    const pipe = Object.assign(keyboard(false), { setRawMode: turn })
    pipe.write('y\n')
    expect(await typedBefore()).toBe(false)
    expect(turn).not.toHaveBeenCalled()
    expect(await answered(clockOf(SOON).clock)).toBe('y')

    keyboard().write('y\n')
    expect(await typedBefore()).toBe(false)

    const ended = holding('y\n')
    const first = answered(clockOf(LATE).clock)
    ended.stream.end()
    expect(await first).toBeNull()
    expect(await typedBefore()).toBe(false)
    expect(ended.turned).toEqual([true, false])
  })
})

describe('nobody answered a question', () => {
  it('where the input ends before a line was typed, with a terminal and with a pipe', async () => {
    for (const terminal of [true, false]) {
      const stream = keyboard(terminal)
      const answer = answered(clockOf(LATE).clock)
      stream.end()
      expect(await answer).toBeNull()
    }
  })

  it('where the input ends in the middle of a line', async () => {
    const stream = keyboard()
    const answer = answered(clockOf(LATE).clock)
    stream.write('n')
    stream.end()
    expect(await answer).toBeNull()
  })

  it('where every line came sooner than a person answers and was thrown away, to the last one that is taken', async () => {
    const stream = keyboard()
    const answer = answered(clockOf(SOON).clock)
    stream.write('y\n'.repeat(TYPED_AHEAD_LINES_MOST))
    expect(await answer).toBeNull()
  })

  it('where the input ends after a line that was thrown away', async () => {
    const stream = keyboard()
    const answer = answered(clockOf(SOON).clock)
    stream.write('y\n')
    await wait(20)
    stream.end()
    expect(await answer).toBeNull()
  })

  it('where the input had ended at an earlier question', async () => {
    const stream = keyboard()
    const first = answered(clockOf(LATE).clock)
    stream.end()
    expect(await first).toBeNull()
    expect(await answered(clockOf(LATE).clock)).toBeNull()
  })
})
