import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_SOONEST_MS, TYPED_AHEAD_LINES_MOST } from '../ask'
import { answerTyped } from './answer'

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
