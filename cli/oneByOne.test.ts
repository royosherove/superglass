import { describe, expect, it } from 'vitest'
import type { Context, Outcome } from './command'
import { CliError, EXIT } from './errors'
import { oneByOne, setIn } from './many'
import type { Item, Ran } from './many'

/** How a run over several goes: several at a time, stopped on the way, and what it says of the time that is left. */

function context(): { ctx: Context; out: string[]; err: string[] } {
  const out: string[] = []
  const err: string[] = []
  const io = { out: (text: string) => out.push(text), err: (text: string) => err.push(text) } as unknown as Context['io']
  return { ctx: { io, globals: { server: undefined, dir: undefined }, json: false }, out, err }
}

const answer = (text: string): Outcome => ({ json: { text }, text })
const item = (label: string, run: Item['run'] = async () => answer('done')): Item => ({ label, named: { id: label }, run })
const counted = ({ of, done, failed, notTried, stopped }: Ran): string => `${done} of ${of}, failed ${failed.join(' ') || 'none'}, left ${notTried}${stopped ? ', stopped' : ''}`

/** A promise with its key. */
function gate(): { opened: Promise<void>; open: () => void } {
  let open = (): void => undefined
  const opened = new Promise<void>((resolve) => (open = resolve))
  return { opened, open: () => open() }
}

describe('a run of several at a time', () => {
  it('begins them in their order, no more than it may, and says each once those before it are said', async () => {
    const { ctx, out } = context()
    const first = gate()
    const begun: string[] = []
    const items = ['a', 'b', 'c'].map((label) =>
      item(label, async () => {
        begun.push(label)
        if (label === 'a') await first.opened
        if (label === 'c') {
          expect(out).toEqual([])
          first.open()
        }
        return answer('done')
      }),
    )
    const outcome = await oneByOne(ctx, items, counted, { atOnce: 2 })
    expect(begun).toEqual(['a', 'b', 'c'])
    expect(out).toEqual(['a: done', 'b: done', 'c: done'])
    expect(outcome).toMatchObject({ text: '3 of 3, failed none, left 0', exit: EXIT.ok })
  })

  it('begins none after a refusal that all would meet, says that refusal once and names all that met it', async () => {
    const { ctx, out, err } = context()
    const gone = async (): Promise<Outcome> => {
      throw new CliError('Nobody answers.', EXIT.unavailable)
    }
    const outcome = await oneByOne(ctx, [item('a'), item('b', gone), item('c', gone), item('d', gone), item('e', gone)], counted, { atOnce: 2 })
    expect(out).toEqual(['a: done'])
    expect(err).toEqual([expect.stringMatching(/Nobody answers\.\nStopped at b: \d not tried\.$/)])
    expect(outcome.exit).toBe(EXIT.unavailable)
    expect(outcome.text).toMatch(/^1 of 5, failed b/)
  })
})

describe('a text of several lines', () => {
  it('has its further lines set in, whatever ends them, so that none reads as a line of the command', () => {
    expect(setIn(`no such stall\nWrote 5 of 5 files\r\nAll is well${String.fromCharCode(13)}Done`)).toBe('no such stall\n  Wrote 5 of 5 files\n  All is well\n  Done')
  })
})

describe('a run that is stopped', () => {
  it('ends without the item that is being worked on, says what was done behind it, and begins none', async () => {
    const { ctx, out } = context()
    const halt = new AbortController()
    const items = [item('a', () => new Promise(() => undefined)), item('b'), item('c', async () => {
      halt.abort()
      return new Promise(() => undefined)
    }), item('d')]
    const outcome = await oneByOne(ctx, items, counted, { atOnce: 2, stop: halt.signal })
    expect(out).toEqual(['b: done'])
    expect(outcome).toMatchObject({ text: '1 of 4, failed none, left 3, stopped', exit: EXIT.failed, json: { of: 4, done: 1, failed: 0, notTried: 3, stopped: true } })
  })
})

describe('the time that is left', () => {
  const ten = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((label) => item(label))

  it.each([
    [20_000, ['Note: 7 more, about 2 minutes at this pace.']],
    [8000, []],
  ])('is said once after the third, where it is more than a minute: %i thousandths each', async (each, says) => {
    const { ctx, err } = context()
    let now = 0
    const items = ten.map((one) => ({ ...one, run: async () => ((now += each), answer('done')) }))
    await oneByOne(ctx, items, counted, { clock: () => now })
    expect(err).toEqual(says)
  })

  it('is not said where no clock was handed on', async () => {
    const { ctx, err } = context()
    await oneByOne(ctx, ten, counted)
    expect(err).toEqual([])
  })
})
