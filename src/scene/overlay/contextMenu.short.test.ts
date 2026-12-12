// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { registerViewCommands } from '../../commands/defs/factory'
import { ADD_HOME_LOOP, homeLoopCommands } from '../../commands/defs/homeLoop'
import { TITLE } from '../../commands/defs/homeLoopWords'
import { doc, resetApp, select, ui } from '../../commands/defs/testkit'
import { commandUnavailable, splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { createNode } from '../../model/defaults'
import { homeLoopsOf } from '../../model/homeLoop'
import { useDoc } from '../../store/docStore'
import { drawsHomeLoops } from '../../store/drawsHomeLoops'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { buildCommands } from '../../ui/factory/build/commands'
import { buildContextMenu } from './contextMenu'
import { chordOf } from './menuRows'
import { actions, idOutline, leafIds, rowsUnder } from './menuTestkit'
import { EXPLAIN_AND_PLAY, MORE } from './shapeMenuWords'

/**
 * A shape's menu is short at its first level, and nothing was given up for it. Ten rows at the most, whatever is
 * selected and in both interfaces, so that the menu has room beside the shape's toolbar in a low window; and
 * every row the one long list had is still there, at the first level or one level down. The app's own commands,
 * and the Build view's as that view registers them, on the drawing the commands' cases share.
 *
 * With exactly two shapes selected "Add a loop" stands where "Add connected shape" stands in every other menu:
 * the four commands of that row need one shape, so the row was greyed there and gave its place.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const FIRST_LEVEL_MOST = 10

/** The first level by its rows' ids, with the row that goes inside one shape or wraps several, and the row after it. */
const firstLevel = (third: string, fourth = 'connected') => ['edit.text', 'edit.options', third, fourth, 'shape.turnInto', '-', 'edit.copy', 'edit.duplicate', '-', 'explainAndPlay', 'more', '-', 'edit.delete']

/** A start point and an end point: the two rows that came after the menu was made short. They stand one level down, a group of their own. */
const START_AND_END = ['startEnd.start', 'startEnd.end']

/** Every row that did something in the one long list a shape's menu was, by its id: for any shape, and for what is selected. */
const ALWAYS = [
  ...['edit.text', 'edit.options', 'edit.cut', 'edit.copy', 'edit.duplicate', 'edit.lock', 'edit.delete', 'shape.turnInto'],
  ...['insert.connected.east', 'insert.connected.south', 'insert.connected.above', 'insert.connected.below'],
  ...['base', 'mid', 'top', 'arrange.taller', 'arrange.shorter', 'explain.write', 'edit.mark', 'debug.breakpoint', 'suggest.open'],
]
const IN_AI_FACTORY = ['build.by.agent', 'build.by.code', 'build.by.person', 'build.leaveOut', 'scenario.fromHere', 'shape.putIn']
const OF_ONE_SHAPE = ['diagram.open']
const OF_ITS_DIAGRAM = ['diagram.applySimilar.type', 'diagram.applySimilar.shape', 'diagram.applySimilar.text', 'diagram.applySimilar.colour', 'diagram.remove', 'diagram.unwrap']
const OF_SEVERAL = ['diagram.wrap', 'arrange.shapes.right', 'arrange.shapes.down']
/** What exactly two shapes have of the long list: the four rows of "Add connected shape" gave their place to "Add a loop". */
const OF_TWO = [...ALWAYS.filter((id) => !id.startsWith('insert.connected.')), ...OF_SEVERAL, ADD_HOME_LOOP]

const one = () => select(['a'])
const withADiagramInside = () => {
  useDoc.getState().createSubDiagram('a')
  select(['a'])
}
const two = () => select(['a', 'b'])

interface Selection {
  of: string
  appMode: AppMode
  choose: () => void
  first: string[]
  explainAndPlay: string[]
  more: string[]
  had: string[]
}

const RUN = ['explain.write', '-', 'doer', 'build.leaveOut', 'scenario.fromHere', '-', ...START_AND_END, '-', 'edit.mark', 'debug.breakpoint']
const RUN_IN_BASIC = ['explain.write', '-', ...START_AND_END, '-', 'edit.mark', 'debug.breakpoint']
const PLACE = ['suggest.open', 'shape.putIn', 'layer', 'arrange.taller', 'arrange.shorter']
const PLACE_IN_BASIC = ['suggest.open', 'layer', 'arrange.taller', 'arrange.shorter']
const ITS_DIAGRAM = ['-', 'similar', 'diagram.remove', 'diagram.unwrap']

const SELECTIONS: Selection[] = [
  { of: 'one shape in AI factory', appMode: 'factory', choose: one, first: firstLevel('diagram.open'), explainAndPlay: RUN, more: ['edit.cut', '-', ...PLACE, '-', 'edit.lock'], had: [...ALWAYS, ...IN_AI_FACTORY, ...OF_ONE_SHAPE] },
  { of: 'one shape in Basic', appMode: 'basic', choose: one, first: firstLevel('diagram.open'), explainAndPlay: RUN_IN_BASIC, more: ['edit.cut', '-', ...PLACE_IN_BASIC, '-', 'edit.lock'], had: [...ALWAYS, ...OF_ONE_SHAPE] },
  {
    of: 'a shape with a diagram inside, in AI factory',
    appMode: 'factory',
    choose: withADiagramInside,
    first: firstLevel('diagram.open'),
    explainAndPlay: RUN,
    more: ['edit.cut', '-', ...PLACE, '-', 'edit.lock', ...ITS_DIAGRAM],
    had: [...ALWAYS, ...IN_AI_FACTORY, ...OF_ONE_SHAPE, ...OF_ITS_DIAGRAM],
  },
  {
    of: 'a shape with a diagram inside, in Basic',
    appMode: 'basic',
    choose: withADiagramInside,
    first: firstLevel('diagram.open'),
    explainAndPlay: RUN_IN_BASIC,
    more: ['edit.cut', '-', ...PLACE_IN_BASIC, '-', 'edit.lock', ...ITS_DIAGRAM],
    had: [...ALWAYS, ...OF_ONE_SHAPE, ...OF_ITS_DIAGRAM],
  },
  { of: 'two shapes in AI factory', appMode: 'factory', choose: two, first: firstLevel('diagram.wrap', ADD_HOME_LOOP), explainAndPlay: RUN, more: ['edit.cut', '-', ...PLACE, 'arrangeShapes', '-', 'edit.lock'], had: [...OF_TWO, ...IN_AI_FACTORY] },
  { of: 'two shapes in Basic', appMode: 'basic', choose: two, first: firstLevel('diagram.wrap', ADD_HOME_LOOP), explainAndPlay: RUN_IN_BASIC, more: ['edit.cut', '-', ...PLACE_IN_BASIC, 'arrangeShapes', '-', 'edit.lock'], had: OF_TWO },
]

beforeAll(() => {
  registerAllCommands()
  registerViewCommands('build', buildCommands())
})

describe.each(SELECTIONS)('the menu of $of', ({ appMode, choose, first, explainAndPlay, more, had }) => {
  const menu = () => buildContextMenu({ type: 'node', id: 'a' }, { x: 400, y: 300 })
  beforeEach(() => {
    resetApp()
    useUI.setState({ appMode, factoryView: 'build' })
    choose()
  })

  it('has ten rows at the most at its first level: what a person reaches for most, then the two rows that open the rest', () => {
    expect(actions(menu()).length).toBeLessThanOrEqual(FIRST_LEVEL_MOST)
    expect(idOutline(menu())).toEqual(first)
  })

  it('keeps what explains the shape and what it does in a run under “Explain and play”, and the rest under “More”, each in its groups', () => {
    expect(idOutline(rowsUnder(menu(), EXPLAIN_AND_PLAY))).toEqual(explainAndPlay)
    expect(idOutline(rowsUnder(menu(), MORE))).toEqual(more)
  })

  it('has every row the one long list had, at its first level or one level down, and none but those that came since', () => {
    expect(leafIds(menu()).sort()).toEqual([...had, ...START_AND_END].sort())
  })
})

describe('"Add a loop" in the menu of exactly two shapes', () => {
  const menu = () => buildContextMenu({ type: 'node', id: 'a' }, { x: 400, y: 300 })
  const row = () => actions(menu()).find((one) => one.id === ADD_HOME_LOOP)
  /** Adds a zone to the testing drawing, on its base layer. */
  const withZone = (id: string): void => void useDoc.getState().addNode(createNode({ id, layerId: 'base', kind: 'zone', x: 0, z: 240, label: 'Edge' }))
  beforeEach(() => resetApp())

  it('is the row of the command: its title, its key, and a press lays the loop from the first selected to the second', () => {
    select(['b', 'a'])
    expect(row()).toMatchObject({ label: TITLE, shortcut: chordOf(ADD_HOME_LOOP), disabled: false })
    expect(row()?.shortcut).toBeDefined()
    row()?.onSelect?.()
    expect(homeLoopsOf(doc()).map(({ home, end }) => `${home}>${end}`)).toEqual(['b>a'])
  })

  it.each<[string, () => void]>([
    ['one shape', () => select(['a'])],
    ['three shapes', () => select(['a', 'b', 'c'])],
    ['two shapes and a connector', () => select(['a', 'b'], [Object.keys(doc().edges)[0]])],
    [
      'a shape and a zone',
      () => {
        withZone('z')
        select(['a', 'z'])
      },
    ],
    [
      'two zones',
      () => {
        withZone('z')
        withZone('y')
        select(['z', 'y'])
      },
    ],
  ])('is not in the menu of %s, where "Add connected shape" stands as it stood', (_of, choose) => {
    choose()
    expect(leafIds(menu())).not.toContain(ADD_HOME_LOOP)
    expect(idOutline(menu())[3]).toBe('connected')
  })

  it('is greyed, with the reason of the command under its words, exactly in a view that draws no loops', () => {
    select(['a', 'b'])
    for (const view of ['2d', '3d'] as const) {
      ui().setViewMode(view)
      const draws = drawsHomeLoops(view)
      expect(row()?.disabled, view).toBe(!draws)
      expect(row()?.description, view).toBe(draws ? undefined : commandUnavailable(ADD_HOME_LOOP))
    }
  })

  it('leaves its place to "Add connected shape" where the command is not registered', () => {
    select(['a', 'b'])
    unregisterCommands([ADD_HOME_LOOP])
    try {
      expect(idOutline(menu())[3]).toBe('connected')
    } finally {
      registerCommands(splitDefs(homeLoopCommands()))
    }
  })
})
