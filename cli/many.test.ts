import { describe, expect, it } from 'vitest'
import type { Context } from './command'
import { CliError, EXIT } from './errors'
import type { ExitCode } from './errors'
import type { Io } from './io'
import { oneByOne } from './many'
import type { Item } from './many'

/** The one runner of the commands that work on several things: its order, what stops it and what it ends with. */

/** A run whose two streams are one list, in the order in which they were written. */
function streams(json = false): { ctx: Context; said: string[] } {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(`out ${text}`), err: (text) => said.push(`err ${text}`), outBytes: () => {}, readStdin: async () => '', env: {}, cwd: '/srv', home: '/srv' }
  return { ctx: { io, globals: {}, json }, said }
}

const item = (label: string, run: Item['run']): Item => ({ label, named: { id: label }, run })
const fine = (label: string, exit?: ExitCode): Item => item(label, async () => ({ json: { loaves: 1 }, text: 'baked', exit }))
const refused = (label: string, exit: ExitCode): Item => item(label, async () => { throw new CliError(`No room for ${label}.`, exit) })
const end = ({ of, done, failed, notTried }: { of: number; done: number; failed: readonly string[]; notTried: number }): string => `${done} of ${of}, not ${failed.join(' ')}, left ${notTried}`

describe('one by one', () => {
  it('begins the next only when the line of the one before is written', async () => {
    const { ctx, said } = streams()
    const seen: string[][] = []
    const looking = (label: string): Item => item(label, async () => {
      seen.push([...said])
      return { json: {}, text: 'baked' }
    })
    await oneByOne(ctx, [looking('rye'), looking('spelt')], end)
    expect(seen).toEqual([[], ['out rye: baked']])
  })

  it('goes on after a refusal, and ends with the code of the first', async () => {
    const { ctx, said } = streams()
    const { exit, text } = await oneByOne(ctx, [fine('rye', EXIT.refused), refused('spelt', EXIT.notFound), refused('oat', EXIT.failed), fine('corn')], end)
    expect(said).toEqual(['out rye: baked', 'out spelt: not done: No room for spelt.', 'out oat: not done: No room for oat.', 'out corn: baked'])
    expect(text).toBe('2 of 4, not spelt oat, left 0')
    expect(exit).toBe(EXIT.notFound)
  })

  it('ends with the code that an answer has where nothing was refused', async () => {
    expect((await oneByOne(streams().ctx, [fine('rye'), fine('spelt', EXIT.refused), fine('oat')], end)).exit).toBe(EXIT.refused)
    expect((await oneByOne(streams().ctx, [fine('rye')], end)).exit).toBe(EXIT.ok)
  })

  it.each([EXIT.unavailable, EXIT.usage])('stops at what would fail for all (exit %i), and says how many it did not try', async (code) => {
    const { ctx, said } = streams()
    const { exit, text, json } = await oneByOne(ctx, [fine('rye'), refused('spelt', code), fine('oat'), fine('corn')], end)
    expect(said).toEqual(['out rye: baked', 'err superglass: No room for spelt.\nStopped at spelt: 2 not tried.'])
    expect(text).toBe('1 of 4, not spelt, left 2')
    expect(json).toMatchObject({ of: 4, done: 1, failed: 1, notTried: 2 })
    expect(exit).toBe(code)
  })

  it('says of the last one only that it was not done: nothing is left that it could stop', async () => {
    const { ctx, said } = streams()
    expect((await oneByOne(ctx, [fine('rye'), refused('spelt', EXIT.unavailable)], end)).exit).toBe(EXIT.unavailable)
    expect(said[1]).toBe('out spelt: not done: No room for spelt.')
  })

  it('writes what an answer mentions beside it under the name of its own', async () => {
    const { ctx, said } = streams()
    await oneByOne(ctx, [item('rye', async () => ({ json: {}, text: 'baked', warnings: ['Dark.'], kept: { keptProperties: ['gloss'], keptPropertiesCount: 1 } }))], end)
    expect(said).toEqual(['out rye: baked', 'err Warning: rye: Dark.', 'err rye: Kept 1 property this copy does not know: gloss.'])
  })

  it('under --json writes nothing on the way, and keeps what a refusal knows', async () => {
    const { ctx, said } = streams(true)
    const { json } = await oneByOne(ctx, [fine('rye'), item('spelt', async () => { throw new CliError('Too late.', EXIT.refused, { revision: 7 }) })], end)
    expect(said).toEqual([])
    expect(json).toEqual({ of: 2, done: 1, failed: 1, results: [{ id: 'rye', ok: true, loaves: 1 }, { id: 'spelt', ok: false, error: 'Too late.', exit: EXIT.refused, revision: 7 }] })
  })
})
