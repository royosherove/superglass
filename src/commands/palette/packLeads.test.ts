// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FIRST_SETS } from '../../model/arrivals'
import { chooseShell } from '../../store/shellChoice'
import { cameAfterEveryPack } from '../../testing/cameAfterAPack'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import { listOpened } from './openedFor'
import { ledElsewhere, ledInTheLibrary } from './packLeads'

/*
 * THE LISTS THAT A WALK OF AN OLDER PACK READS. A walk makes its list a second time without its own shapes and asks of every other row whether it came
 * later still: so what it asks about is what its lists hold. A shape that came to a pack after the first set of that pack is in none of them: it came
 * after every pack, and where a walk took its own shapes out, such a shape would be found alone and read as what led before.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface and how the list was last opened outlive a test: every other file of the folder reads the classic UI's list, opened for anything.
afterEach(() => {
  chooseShell('full')
  listOpened({ toAddAShape: false })
})

const shapeOf = (command: Command): string => command.id.replace('insert.concept.', '')
const noneIsNew = (): boolean => false

describe('the lists of a walk of an older pack', () => {
  it('hold in the Library the last shape of the first set of a pack and no shape that came to the pack after it', () => {
    const read: string[] = []
    ledInTheLibrary([], noneIsNew, (shape) => {
      read.push(shape)
      return false
    })
    expect(read).toEqual(expect.arrayContaining(FIRST_SETS.flatMap((set) => set.ends ?? [])))
    expect(read.filter(cameAfterEveryPack)).toEqual([])
  })

  it.each([false, true])('hold in the list of commands the last shape of the first set of a pack and no shape that came to the pack after it (opened to add a shape: %s)', (toAddAShape) => {
    const read: string[] = []
    ledElsewhere([], noneIsNew, 'full', 'B0', toAddAShape, (command) => {
      read.push(shapeOf(command))
      return false
    })
    expect(read).toEqual(expect.arrayContaining(FIRST_SETS.flatMap((set) => set.ends ?? [])))
    expect(read.filter(cameAfterEveryPack)).toEqual([])
  })
})
