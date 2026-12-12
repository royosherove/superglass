import * as fs from 'node:fs'
import { PassThrough } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { typedLine } from './ask'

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

/** The line that was typed, or `never` where no answer comes within a second. */
const answered = (): Promise<string> => Promise.race([typedLine(), wait(1000).then(() => 'never')])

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
