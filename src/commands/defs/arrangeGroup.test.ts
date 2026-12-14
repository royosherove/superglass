// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { footprintBounds } from '../../model/geometry'
import { useDoc } from '../../store/docStore'
import { GROUP } from '../../ui/groups/commands'
import { UNGROUP_TO_LINE_UP } from '../../ui/groups/words'
import { canArrange } from '../../ui/inspector/quickActions'
import { commandUnavailable } from '../meta'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { node, press, resetApp, select, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

const ALIGN = ['alignLeft', 'alignRight', 'alignTop', 'alignBottom', 'alignCenterX', 'alignCenterZ'] as const
const SPACE = ['distributeX', 'distributeZ'] as const
/** Align and Space evenly: the eight rows of "Align and space" on the bar over the shapes. */
const ON_THE_BAR = [...ALIGN, ...SPACE]
/** The nine commands that rest on a whole group. */
const NINE = [...ON_THE_BAR, 'matchSize'].map((name) => `arrange.${name}`)

const canRun = (id: string) => isEnabled(getCommand(id)!)
/** What each of the nine says while it rests; null for one that can run. */
const reasons = () => NINE.map((id) => (canRun(id) ? null : commandUnavailable(id)))
const steps = () => useDoc.getState().past.length
/** The left edge of each of these shapes. */
const lefts = (...ids: string[]) => ids.map((id) => footprintBounds(node(id)).minX)
/** One more shape on the layer of a, b and c, to the right of them and lower. */
const another = () => useDoc.getState().addNode({ layerId: 'base', x: 720, z: 120 })!

/** Makes these shapes a group, as a person does. */
function group(...ids: string[]): void {
  select(ids)
  runCommand(GROUP)
}

describe('Align, Space evenly and Make the same size over a group', () => {
  it('each of the nine rests while one whole group is selected, and says to ungroup first', () => {
    group('a', 'b', 'c')
    expect(reasons()).toEqual(NINE.map(() => UNGROUP_TO_LINE_UP))
    select(['a', 'b', 'c'], ['ab'])
    expect(reasons(), 'with a connector selected beside the group').toEqual(NINE.map(() => UNGROUP_TO_LINE_UP))
  })

  it('rests on a group whose other shape is kept off the stage, as a press selects it', () => {
    group('a', 'b', 'c')
    ui().showOnly(['a', 'b'])
    select(['a', 'b'])
    expect(reasons()).toEqual(NINE.map(() => UNGROUP_TO_LINE_UP))
    ui().showOnly(null)
    expect(reasons(), 'two of three while the third could be selected').toEqual(NINE.map((id) => (id.includes('distribute') ? 'Select three shapes or more first' : null)))
  })

  it('each runs for a group and a loose shape, for some shapes of a group and for two groups', () => {
    const loose = another()
    group('a', 'b', 'c')
    select(['a', 'b', 'c', loose])
    expect(reasons(), 'a group and a loose shape').toEqual(NINE.map(() => null))

    group('a', 'b', 'c', loose)
    select(['a', 'b', 'c'])
    expect(reasons(), 'three shapes of a group of four').toEqual(NINE.map(() => null))

    resetApp()
    const fourth = another()
    group('a', 'b')
    group('c', fourth)
    select(['a', 'b', 'c', fourth])
    expect(reasons(), 'two whole groups').toEqual(NINE.map(() => null))
    runCommand('arrange.alignLeft')
    expect(lefts('b', 'c', fourth), 'lined up shape by shape').toEqual(lefts('a', 'a', 'a'))
  })

  it('with one shape selected each says what it always said, for a shape of a group too', () => {
    const few = NINE.map((id) => (id.includes('distribute') ? 'Select three shapes or more first' : 'Select two shapes or more first'))
    select(['a'])
    expect(reasons()).toEqual(few)
    group('a', 'b', 'c')
    select(['a'])
    expect(reasons()).toEqual(few)
  })

  it('the key of Align left moves no shape of a whole group and adds no step of Undo; with a loose shape added it lines all up in one step', () => {
    const loose = another()
    group('a', 'b', 'c')
    const [was, before] = [lefts('a', 'b', 'c', loose), steps()]
    press('Shift+Mod+ArrowLeft')
    expect(lefts('a', 'b', 'c', loose)).toEqual(was)
    expect(steps()).toBe(before)

    select(['a', 'b', 'c', loose])
    press('Shift+Mod+ArrowLeft')
    expect(lefts('b', 'c', loose)).toEqual(lefts('a', 'a', 'a'))
    expect(steps()).toBe(before + 1)
  })

  it('the eight rows of "Align and space" on the bar rest over a whole group, and can run with a loose shape added', () => {
    const loose = another()
    group('a', 'b', 'c')
    expect(ON_THE_BAR.map((mode) => canArrange(mode, 3))).toEqual(ON_THE_BAR.map(() => false))
    select(['a', 'b', 'c', loose])
    expect(ON_THE_BAR.map((mode) => canArrange(mode, 4))).toEqual(ON_THE_BAR.map(() => true))
  })
})
