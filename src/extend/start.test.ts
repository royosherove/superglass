// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { kinds } from './kinds'
import { forgetTaking, hasTaker, registerTaker } from './taking'
import { note, recordingTaker, registerNoteKind } from './testKind'

// The host of added views is another seat's and is loaded only with the first view that is taken in: none is here.
vi.mock('../ui/factory/added', () => ({ take: () => ({ giveBack: () => {} }) }))
// The shell's part (another seat's): held here only to see that the start hands it the first taking, first.
const held: { until: Promise<unknown>; kindsThen: number }[] = []
vi.mock('../ui/factory/lifecycle', () => ({ holdAddedViews: (until: Promise<unknown>) => held.push({ until, kindsThen: kinds().length }) }))

/** The tab's start: the kinds, the handle, and when the first taking is over. */

type Handle = Record<'check' | 'offer' | 'add' | 'accept' | 'setOn' | 'takeOut' | 'putBack', (...args: unknown[]) => Promise<{ ok: boolean; what?: string; problems?: string[] }>> & { list: () => { id: string; accepted: boolean; shown: boolean }[] }

afterEach(() => {
  forgetTaking()
  delete (window as unknown as { __arch3d?: unknown }).__arch3d
})

describe('startExtensions', () => {
  it('says at once that the first taking is over where no workspace is behind the page, registers the kinds and lays the handle', async () => {
    const { startExtensions, whenFirstTaken, firstTaken } = await import('./start')
    expect(firstTaken()).toBe(false)
    expect(kinds()).toEqual([])
    // boot() makes `window.__arch3d` after the start, in the same task: so does the test.
    const debug: Record<string, unknown> = {}
    startExtensions()
    ;(window as unknown as { __arch3d: unknown }).__arch3d = debug
    // The shell was handed the first taking in ONE call, before anything else was done (no kind was registered yet).
    expect(held).toHaveLength(1)
    expect(held[0].until).toBe(whenFirstTaken())
    expect(held[0].kindsThen).toBe(0)
    // Before it returns: nothing of the shell waits where there is nothing to wait for.
    expect(firstTaken()).toBe(true)
    await expect(Promise.race([whenFirstTaken().then(() => 'settled'), new Promise((resolve) => setTimeout(() => resolve('late'), 50))])).resolves.toBe('settled')
    expect(kinds().map((row) => row.id)).toEqual(['view', 'icons', 'rule'])
    expect(hasTaker('view')).toBe(true)

    // The handle is laid once boot() has made `window.__arch3d`.
    const handle = debug.extend as Handle
    expect(Object.keys(handle).sort()).toEqual(['accept', 'add', 'check', 'list', 'offer', 'putBack', 'putNewer', 'setOn', 'takeOut'])

    // Through the handle, with a kind made for the test: offered, added, off, taken out, put back.
    const takeBack = registerNoteKind()
    const { take, log } = recordingTaker({ inPlace: true })
    registerTaker('note', take)
    expect(await handle.check({ ...note('x-a', 'A', 'one'), id: 'a' })).toMatchObject({ ok: false })
    expect(handle.list()).toEqual([])
    expect(await handle.offer(note('x-a', 'A', 'one'))).toMatchObject({ ok: true, what: 'offered' })
    expect(handle.list()).toMatchObject([{ id: 'x-a', accepted: false, shown: false }])
    expect(await handle.accept('x-a')).toMatchObject({ ok: true, what: 'accepted' })
    expect(handle.list()).toMatchObject([{ id: 'x-a', accepted: true, shown: true }])
    expect(await handle.offer(note('x-a', 'A', 'two'))).toMatchObject({ ok: true, what: 'changed' })
    expect(await handle.setOn('x-a', false)).toMatchObject({ ok: true, what: 'off' })
    expect(handle.list()).toMatchObject([{ id: 'x-a', shown: false }])
    expect(await handle.takeOut('x-a')).toMatchObject({ ok: true, what: 'removed' })
    expect(handle.list()).toEqual([])
    expect(await handle.putBack('x-a')).toMatchObject({ ok: true, what: 'back' })
    expect(await handle.putBack('x-a')).toMatchObject({ ok: true, what: 'back' })
    expect(handle.list()).toMatchObject([{ id: 'x-a', accepted: true, shown: true }])
    expect(await handle.add(note('x-b', 'B', 'mine'))).toMatchObject({ ok: true, what: 'accepted' })
    expect(log).toEqual(['take x-a one', 'change x-a two', 'giveBack x-a', 'take x-a two', 'take x-b mine'])
    await handle.takeOut('x-a')
    await handle.takeOut('x-b')
    takeBack()

    // A second call does nothing.
    startExtensions()
    expect(kinds().map((row) => row.id)).toEqual(['view', 'icons', 'rule'])
    expect(held).toHaveLength(1)
  })
})
