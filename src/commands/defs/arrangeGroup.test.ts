// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { footprintBounds, footprintUnion } from '../../model/geometry'
import { LEGO_PERSON } from '../../solid/testing/figures'
import { partsOf } from '../../solid/testing/partsOf'
import { useDoc } from '../../store/docStore'
import { GROUP, UNGROUP } from '../../ui/groups/commands'
import { groupedSays, groupsStaySays, UNGROUP_TO_LINE_UP } from '../../ui/groups/words'
import { canArrange } from '../../ui/inspector/quickActions'
import { commandHint, commandUnavailable } from '../meta'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { edge, node, position, press, resetApp, select, toasts, ui } from './testkit'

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
/** What Space evenly says while a group and one other block are selected. */
const TWO_BLOCKS = 'A group counts as one shape. Select three shapes or more first, or ungroup'
/** What each of the nine says over two blocks of which one is a group: Space evenly rests, the others run. */
const overTwoBlocks = NINE.map((id) => (id.includes('distribute') ? TWO_BLOCKS : null))
/** The box round these shapes. */
const boxOf = (...ids: string[]) => footprintUnion(ids.map(node))!
/** Where each of these shapes stands, as a copy. */
const places = (...ids: string[]) => ids.map((id) => ({ ...position(id) }))
/** How far each of these shapes stands from the first of them. */
const apart = (...ids: string[]) => ids.map((id) => ({ x: position(id).x - position(ids[0]).x, z: position(id).z - position(ids[0]).z }))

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
    expect(reasons(), 'a group and a loose shape').toEqual(overTwoBlocks)

    group('a', 'b', 'c', loose)
    select(['a', 'b', 'c'])
    expect(reasons(), 'three shapes of a group of four').toEqual(NINE.map(() => null))

    resetApp()
    const fourth = another()
    group('a', 'b')
    group('c', fourth)
    select(['a', 'b', 'c', fourth])
    expect(reasons(), 'two whole groups').toEqual(overTwoBlocks)
    const within = [apart('a', 'b'), apart('c', fourth)]
    runCommand('arrange.alignLeft')
    expect(boxOf('c', fourth).minX, 'lined up box to box').toBe(boxOf('a', 'b').minX)
    expect([apart('a', 'b'), apart('c', fourth)]).toEqual(within)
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
    expect(lefts('a', 'b', 'c'), 'no shape of the group moved').toEqual(was.slice(0, 3))
    expect(lefts(loose), 'the loose shape alone came to the left edge of the group').toEqual([boxOf('a', 'b', 'c').minX])
    expect(steps()).toBe(before + 1)
  })

  it('the eight rows of "Align and space" on the bar rest over a whole group, and can run with a loose shape added', () => {
    const loose = another()
    group('a', 'b', 'c')
    expect(ON_THE_BAR.map((mode) => canArrange(mode, 3))).toEqual(ON_THE_BAR.map(() => false))
    select(['a', 'b', 'c', loose])
    expect(ON_THE_BAR.map((mode) => canArrange(mode, 4)), 'the six of Align run, the two of Space evenly rest').toEqual(ON_THE_BAR.map((mode) => !mode.startsWith('distribute')))
  })
})

describe('a group that is selected whole among other shapes is one block', () => {
  /** Where the edge or the middle that each row of Align brings into line is, for a box. */
  const LINE: Record<(typeof ALIGN)[number], (box: ReturnType<typeof boxOf>) => number> = {
    alignLeft: (box) => box.minX,
    alignRight: (box) => box.maxX,
    alignTop: (box) => box.minZ,
    alignBottom: (box) => box.maxZ,
    alignCenterX: (box) => (box.minX + box.maxX) / 2,
    alignCenterZ: (box) => (box.minZ + box.maxZ) / 2,
  }

  it.each(ALIGN)('%s lines the box of the group up with a loose shape, and the shapes of the group keep their places in it', (row) => {
    const loose = another()
    group('a', 'b', 'c')
    select(['a', 'b', 'c', loose])
    const [within, before] = [apart('a', 'b', 'c'), steps()]
    runCommand(`arrange.${row}`)
    expect(apart('a', 'b', 'c')).toEqual(within)
    expect(LINE[row](boxOf('a', 'b', 'c'))).toBeCloseTo(LINE[row](boxOf(loose)), 3)
    expect(steps(), 'one step of Undo').toBe(before + 1)
    expect(ui().selection.nodeIds, 'the same shapes stay selected').toEqual(['a', 'b', 'c', loose])
  })

  it('the bends between two shapes of the group go with it by a distance that is no whole number, and those of a connector to a loose shape stay', () => {
    // From these places the two shapes of the group are sent 79.72 to the left, and the two places read back as
    // distances differ in their last digit: the bend follows only where both are given one distance.
    useDoc.getState().apply((draft) => {
      draft.nodes.a.position = { x: 1100.1, z: 0 }
      draft.nodes.b.position = { x: 1340.1, z: 0 }
      draft.nodes.c.position = { x: 1000.38, z: 300 }
      draft.edges.ab.waypoints = [{ x: 1220, z: -70 }]
      draft.edges.bc.waypoints = [{ x: 1200, z: 400 }]
    })
    group('a', 'b')
    select(['a', 'b', 'c'])
    runCommand('arrange.alignLeft')
    expect(places('a', 'b'), 'the group came to the left edge of the loose shape').toEqual([
      { x: 1020.38, z: 0 },
      { x: 1260.38, z: 0 },
    ])
    expect(edge('ab').waypoints).toEqual([{ x: 1140.28, z: -70 }])
    expect(edge('bc').waypoints).toEqual([{ x: 1200, z: 400 }])
  })

  it('Space evenly moves a group between two shapes as one to equal gaps, and leaves a group that is an outer block', () => {
    const left = useDoc.getState().addNode({ layerId: 'base', x: -600, z: 0 })!
    group('a', 'b')
    select([left, 'a', 'b', 'c'])
    expect(reasons(), 'three blocks').toEqual(NINE.map(() => null))
    const within = apart('a', 'b')
    runCommand('arrange.distributeX')
    expect(apart('a', 'b')).toEqual(within)
    expect(boxOf('a', 'b').minX - boxOf(left).maxX).toBeCloseTo(boxOf('c').minX - boxOf('a', 'b').maxX, 3)

    const right = another()
    select(['a', 'b', 'c', right])
    const was = places('a', 'b', right)
    runCommand('arrange.distributeX')
    expect(places('a', 'b', right)).toEqual(was)
    expect(boxOf('c').minX - boxOf('a', 'b').maxX).toBeCloseTo(boxOf(right).minX - boxOf('c').maxX, 3)
  })

  it('after Ungroup over a group and one shape, as the reason of Space evenly says, its two commands can run', () => {
    group('a', 'b')
    select(['a', 'b', 'c'])
    expect(SPACE.map((name) => commandUnavailable(`arrange.${name}`))).toEqual([TWO_BLOCKS, TWO_BLOCKS])
    runCommand(UNGROUP)
    expect(SPACE.map((name) => canRun(`arrange.${name}`))).toEqual([true, true])
  })

  it('Space evenly moves nothing and adds no step of Undo while it rests over a group and one shape', () => {
    const loose = another()
    group('a', 'b', 'c')
    select(['a', 'b', 'c', loose])
    const [was, before] = [places('a', 'b', 'c', loose), steps()]
    for (const row of SPACE) runCommand(`arrange.${row}`)
    expect(places('a', 'b', 'c', loose)).toEqual(was)
    expect(steps()).toBe(before)
  })

  it('a group of which a shape is locked stays where it is, whole: Align brings the others to it', () => {
    const loose = another()
    group('a', 'b', 'c')
    useDoc.getState().updateNode('b', { locked: true })
    select(['a', 'b', 'c', loose])
    const was = places('a', 'b', 'c')
    runCommand('arrange.alignRight')
    expect(places('a', 'b', 'c')).toEqual(was)
    expect(boxOf(loose).maxX).toBe(boxOf('a', 'b', 'c').maxX)

    // No block can move: the message of locked shapes, and nothing written.
    useDoc.getState().updateNode(loose, { locked: true })
    const before = steps()
    runCommand('arrange.alignLeft')
    expect(toasts().filter((said) => said.startsWith('Locked shapes stay where they are.'))).toHaveLength(1)
    expect(steps()).toBe(before)
  })

  it('Space evenly leaves a group of which a shape is locked where it is, whole', () => {
    const left = useDoc.getState().addNode({ layerId: 'base', x: -600, z: 0 })!
    group('a', 'b')
    useDoc.getState().updateNode('b', { locked: true })
    select([left, 'a', 'b', 'c'])
    const [was, before] = [places(left, 'a', 'b', 'c'), steps()]
    runCommand('arrange.distributeX')
    expect(places(left, 'a', 'b', 'c')).toEqual(was)
    expect(steps()).toBe(before)
  })

  it('one Undo takes a run back, and a run that changes nothing adds no step', () => {
    const loose = another()
    group('a', 'b', 'c')
    select(['a', 'b', 'c', loose])
    const [was, before] = [places('a', 'b', 'c', loose), steps()]
    runCommand('arrange.alignBottom')
    expect(places('a', 'b', 'c', loose)).not.toEqual(was)
    runCommand('arrange.alignBottom')
    expect(steps()).toBe(before + 1)
    runCommand('edit.undo')
    expect(places('a', 'b', 'c', loose)).toEqual(was)
  })
})

describe('Make the same size with a group that is selected whole', () => {
  /** The width and depth of each of these shapes, as a copy. */
  const sizes = (...ids: string[]) => ids.map((id) => ({ width: node(id).size.width, depth: node(id).size.depth }))
  /** The width and depth of the box round these shapes. */
  const boxSize = (...ids: string[]) => ({ width: boxOf(...ids).maxX - boxOf(...ids).minX, depth: boxOf(...ids).maxZ - boxOf(...ids).minZ })
  const sized = (id: string, width: number, depth: number) => useDoc.getState().updateNode(id, { size: { width, depth } })
  /** What the app said since the shapes were made a group. */
  const said = () => toasts().filter((message) => message !== groupedSays(2))

  /** The shapes a and one more, 160 by 80 each, as one group: the box round them is 880 wide and 200 deep, about (360, 60). */
  function groupOfTwo(): string {
    const more = another()
    group('a', more)
    return more
  }

  it('its second line says what gives the size and that a group after the first keeps its proportions, and what it always said where it rests', () => {
    const hint = () => commandHint('arrange.matchSize')
    const more = groupOfTwo()
    select(['b', 'c'])
    expect(hint(), 'no group').toBe('As wide and deep as the first one selected')
    select(['a', more, 'c'])
    expect(hint(), 'a group first').toBe('As wide and deep as the group selected first')
    select(['c', 'a', more])
    expect(hint(), 'a group after').toBe('As wide and deep as the first one selected. A group keeps its proportions')
    group('b', 'c')
    select(['a', more, 'b', 'c'])
    expect(hint(), 'a group first and a group after').toBe('As wide and deep as the group selected first. A group keeps its proportions')
    select(['a', more])
    expect(hint(), 'one whole group alone: the command rests').toBe('As wide and deep as the first one selected')
    select([])
    expect(hint(), 'nothing selected').toBe('As wide and deep as the first one selected')
  })

  it('a group first: a loose shape gets the width and depth of the box round the group, and no shape of the group changes', () => {
    const more = groupOfTwo()
    select(['a', more, 'c'])
    const [was, before] = [[places('a', more), sizes('a', more)], steps()]
    runCommand('arrange.matchSize')
    expect(sizes('c')).toEqual([{ width: 880, depth: 200 }])
    expect([places('a', more), sizes('a', more)]).toEqual(was)
    expect(steps()).toBe(before + 1)
  })

  it('a loose shape first: every shape of the group is resized by one factor about the middle of its box, which then fits within the shape', () => {
    const more = groupOfTwo()
    sized('c', 440, 150)
    select(['c', 'a', more])
    const [was, before] = [[places('c'), sizes('c')], steps()]
    runCommand('arrange.matchSize')
    // Half as large about (360, 60): one side of its box is that of the shape, the other is shorter.
    expect(sizes('a', more)).toEqual([
      { width: 80, depth: 40 },
      { width: 80, depth: 40 },
    ])
    expect(places('a', more)).toEqual([
      { x: 180, z: 30 },
      { x: 540, z: 90 },
    ])
    expect(boxSize('a', more)).toEqual({ width: 440, depth: 100 })
    expect([places('c'), sizes('c')], 'the first one selected stays').toEqual(was)
    expect(steps(), 'one step of Undo').toBe(before + 1)
    expect(ui().selection.nodeIds, 'the same shapes stay selected').toEqual(['c', 'a', more])

    runCommand('arrange.matchSize')
    expect(steps(), 'a second run changes nothing and adds no step').toBe(before + 1)
  })

  it('a group that cannot get as small as the first one selected stays as it is, whole, and one message says so', () => {
    const more = groupOfTwo()
    select(['c', 'a', more])
    const [was, before] = [[places('a', more), sizes('a', more)], steps()]
    // A box of 160 by 80 is 30 deep at the least: its shapes would stop at three eighths, wider than the first.
    for (const press of ['the first press', 'a second press']) {
      runCommand('arrange.matchSize')
      expect([places('a', more), sizes('a', more)], press).toEqual(was)
      expect(said(), press).toEqual(['The group stays as it is: its shapes cannot get that small.'])
      expect(steps(), press).toBe(before)
    }
  })

  it('a shape after the first gets its size in one step while such a group stays', () => {
    const more = groupOfTwo()
    select(['c', 'b', 'a', more])
    const [was, before] = [[places('a', more), sizes('a', more)], steps()]
    runCommand('arrange.matchSize')
    expect(sizes('b')).toEqual(sizes('c'))
    expect([places('a', more), sizes('a', more)]).toEqual(was)
    expect(said()).toEqual([groupsStaySays(1, 0)])
    expect(steps()).toBe(before + 1)
  })

  it('of two groups after the first, the one that can get the size is resized and the other stays, with one message', () => {
    const more = groupOfTwo()
    // Two boxes at their least size, 600 apart: they cannot get smaller, and their box is wider than the first.
    const small = [0, 600].map((x) => useDoc.getState().addNode({ layerId: 'base', x, z: 400 })!)
    for (const id of small) sized(id, 60, 30)
    group(...small)
    sized('c', 440, 150)
    select(['c', 'a', more, ...small])
    const [was, before] = [[places(...small), sizes(...small)], steps()]
    runCommand('arrange.matchSize')
    expect(boxSize('a', more)).toEqual({ width: 440, depth: 100 })
    expect([places(...small), sizes(...small)]).toEqual(was)
    expect(said()).toEqual([groupsStaySays(1, 0)])
    expect(steps()).toBe(before + 1)
  })

  it('a group that cannot get as large as the first one selected stays as it is, and the message says so', () => {
    // Two boxes near the edge of what a file holds: twice as far from the middle of their box, one would pass it.
    const far = [999_000, 999_900].map((x) => useDoc.getState().addNode({ layerId: 'base', x, z: 0 })!)
    group(...far)
    sized('c', 2120, 200)
    select(['c', ...far])
    const [was, before] = [[places(...far), sizes(...far)], steps()]
    runCommand('arrange.matchSize')
    expect([places(...far), sizes(...far)]).toEqual(was)
    expect(said()).toEqual(['The group stays as it is: its shapes cannot get that large.'])
    expect(steps()).toBe(before)
  })

  it('the bends between two shapes of the group follow by the same factor', () => {
    useDoc.getState().apply((draft) => void (draft.edges.ab.waypoints = [{ x: 120, z: -70 }]))
    group('a', 'b')
    // The box round a and b is 395 by 110 about (117.5, 0): nine tenths of it is as wide as the shape.
    sized('c', 355.5, 200)
    select(['c', 'a', 'b'])
    runCommand('arrange.matchSize')
    expect(edge('ab').waypoints).toEqual([{ x: 119.75, z: -63 }])
    expect(sizes('a', 'b')).toEqual([
      { width: 144, depth: 72 },
      { width: 135, depth: 99 },
    ])
  })

  it('a figure of parts in the group keeps its body whole, its height following', () => {
    const more = another()
    useDoc.getState().apply((draft) => {
      draft.nodes[more] = { ...draft.nodes[more], kind: 'art', parts: partsOf(LEGO_PERSON), size: { width: 120, depth: 147, height: 147 } }
    })
    group('a', more)
    sized('c', 2000, 2000)
    select(['c', 'a', more])
    runCommand('arrange.matchSize')
    const figure = node(more).size
    expect(figure.depth).toBeGreaterThan(147)
    expect(figure.height).toBe(figure.depth)
  })

  it('two groups: the second is resized whole to fit within the box round the first', () => {
    const more = groupOfTwo()
    group('b', 'c')
    select(['b', 'c', 'a', more])
    const [was, first] = [[places('b', 'c'), sizes('b', 'c')], boxSize('b', 'c')]
    runCommand('arrange.matchSize')
    expect([places('b', 'c'), sizes('b', 'c')]).toEqual(was)
    const second = boxSize('a', more)
    expect(second.width).toBeCloseTo(first.width, 1)
    expect(second.depth).toBeLessThan(first.depth)
    expect(node('a').size.width / node('a').size.depth).toBeCloseTo(2, 2)
  })

  it('a shape and a group after the first are one step of Undo, and Undo takes both back', () => {
    const more = groupOfTwo()
    sized('c', 440, 150)
    select(['c', 'a', more, 'b'])
    const [was, before] = [[places('a', more, 'b'), sizes('a', more, 'b')], steps()]
    runCommand('arrange.matchSize')
    expect(sizes('b', 'a')).toEqual([
      { width: 440, depth: 150 },
      { width: 80, depth: 40 },
    ])
    expect(steps()).toBe(before + 1)
    runCommand('edit.undo')
    expect([places('a', more, 'b'), sizes('a', more, 'b')]).toEqual(was)
  })

  it('a group of which a shape is locked keeps its size and its place, whole', () => {
    const more = groupOfTwo()
    sized('c', 440, 150)
    useDoc.getState().updateNode(more, { locked: true })
    select(['c', 'a', more])
    const [was, before] = [[places('a', more), sizes('a', more)], steps()]
    runCommand('arrange.matchSize')
    expect([places('a', more), sizes('a', more)]).toEqual(was)
    expect(steps()).toBe(before)
  })
})
