import { describe, expect, it } from 'vitest'
import type { InSteps } from '../../src/extend/packs/inSteps'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { inSlices, LOOK_SLICE_MS } from './lookSlices'
import type { Turns } from './lookSlices'
import { lookAtZip } from './lookZip'
import { smallFile, SVG } from './testing/laid'

/** A clock that goes on by `ms` each time it is read, and turns that are counted. */
function stepped(ms: number): Turns & { turns: number } {
  let at = 0
  const held = { turns: 0, now: () => (at += ms), turn: async () => void held.turns++ }
  return held
}

function* steps(count: number): InSteps<number> {
  for (let at = 0; at < count; at++) yield
  return count
}

describe('work in slices', () => {
  it('gives the turn back each time a slice of work is done', async () => {
    const clock = stepped(LOOK_SLICE_MS / 4)
    expect(await inSlices(steps(10), clock)).toBe(10)
    expect(clock.turns).toBe(2)
  })

  it('takes no turn for work that ends within its first slice', async () => {
    const clock = stepped(LOOK_SLICE_MS / 4)
    expect(await inSlices(steps(3), clock)).toBe(3)
    expect(clock.turns).toBe(0)
  })

  it('hands what work with no step made', async () => {
    expect(await inSlices(steps(0), stepped(LOOK_SLICE_MS))).toBe(0)
  })
})

const PICTURES = 5
const pack = (name: string): Held => ({ [PACK_FILE]: smallFile(name, 'icons'), icons: Object.fromEntries(Array.from({ length: PICTURES }, (_, at) => [`crate-${at}.svg`, SVG])) })
const PACKS: Held = { crates: { anvil: pack('Anvil'), barrel: pack('Barrel'), chest: pack('Chest') } }

describe('the look of a zip in slices', () => {
  it('gives the turn back between the files of a pack and between packs once a slice is done', async () => {
    const clock = stepped(LOOK_SLICE_MS)
    const look = await lookAtZip(await repositoryZip(PACKS), ['crates'], null, clock)
    expect('refused' in look ? [] : look.folders.map((folder) => ('refused' in folder ? 0 : folder.packs.length))).toEqual([3])
    expect(clock.turns).toBeGreaterThanOrEqual(3 * PICTURES + 3)
  })

  it('lets what waits on the loop go on at every turn that it takes', async () => {
    let others = 0
    let looking = true
    const other = (): void => {
      others++
      if (looking) setImmediate(other)
    }
    setImmediate(other)
    const clock = stepped(LOOK_SLICE_MS)
    await lookAtZip(await repositoryZip(PACKS), ['crates'], null, { now: clock.now, turn: () => new Promise((resolve) => setImmediate(() => resolve(clock.turn()))) })
    looking = false
    expect(clock.turns).toBeGreaterThanOrEqual(3 * PICTURES + 3)
    expect(others).toBeGreaterThanOrEqual(clock.turns)
  })

  it('answers what the look in one piece answers', async () => {
    const zip = await repositoryZip(PACKS)
    expect(await lookAtZip(zip, ['crates'], null, stepped(LOOK_SLICE_MS))).toEqual(await lookAtZip(zip, ['crates'], null, stepped(0)))
  })
})
