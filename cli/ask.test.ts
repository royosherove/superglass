import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { typedLine } from './ask'

/** Standard input as a stream that a row writes to and ends. */
function keyboard(): PassThrough {
  const stream = new PassThrough()
  vi.spyOn(process, 'stdin', 'get').mockReturnValue(stream as unknown as typeof process.stdin)
  return stream
}

/** The line that was typed, or `never` where no answer comes within a second. */
const answered = (): Promise<string> => Promise.race([typedLine(), wait(1000).then(() => 'never')])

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
})
