// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { registerViewCommands } from '../../commands/defs/factory'
import { GRADIENT_COMMAND } from '../../commands/defs/gradientWords'
import { ADD_HOME_LOOP, homeLoopCommands } from '../../commands/defs/homeLoop'
import { TITLE } from '../../commands/defs/homeLoopWords'
import { FILL_WITH_A_PICTURE, PICTURE_FILL_COMMAND } from '../../commands/defs/pictureFillWords'
import { SANKEY_COLOURS_CHOICES, SANKEY_COPY_TABLE, SANKEY_SELECT_WHOLE, SANKEY_STEPS, SANKEY_STYLE_CHOICES, SANKEY_TIDY } from '../../commands/defs/sankey'
import { doc, resetApp, sampleDocument, select, ui } from '../../commands/defs/testkit'
import { splitDefs } from '../../commands/meta'
import { atEveryPlace } from '../../commands/letterPlacesTestkit'
import { getCommand, isSingleKey, registerCommands, runCommand, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import { createNode } from '../../model/defaults'
import { groupsOf } from '../../model/group'
import { homeLoopsOf } from '../../model/homeLoop'
import { withSankeyOf } from '../../model/testing/sankeys'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { buildCommands } from '../../ui/factory/build/commands'
import { GROUP, UNGROUP } from '../../ui/groups/commands'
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

/** The first level by its rows' ids, with the row that goes inside one shape or groups several, and the row after it. */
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
const OF_ITS_DIAGRAM = ['diagram.openInTab', 'diagram.applySimilar.type', 'diagram.applySimilar.shape', 'diagram.applySimilar.text', 'diagram.applySimilar.colour', 'diagram.remove', 'diagram.unwrap']
const OF_SEVERAL = ['diagram.wrap', 'arrange.shapes.right', 'arrange.shapes.down']
/** What exactly two shapes have of the long list: the four rows of "Add connected shape" gave their place to "Add a loop". */
const OF_TWO = [...ALWAYS.filter((id) => !id.startsWith('insert.connected.')), ...OF_SEVERAL, ADD_HOME_LOOP]

const one = () => select(['a'])
const withADiagramInside = () => {
  useDoc.getState().createSubDiagram('a')
  select(['a'])
}
const two = () => select(['a', 'b'])
/** Makes a and b one group, then selects what is named. */
const withAGroup = (selected: string[]) => () => {
  two()
  runCommand(GROUP)
  select(selected)
}
/** Under “More”, the last block of several shapes: Wrap, and before it Ungroup where it can run and is not the row of the first level. */
const WRAP_BLOCK = ['-', 'diagram.wrap']
/** Under “More”, the first block: Cut, then a picture of what is selected for the clipboard. */
const CUT_BLOCK = ['edit.cut', 'file.copyImage.selection']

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
/** With the row that fills the selection with a picture and the row of a gradient on the fill: every selection of the table holds a box, which takes both. */
const PLACE = ['suggest.open', 'shape.putIn', PICTURE_FILL_COMMAND, GRADIENT_COMMAND, 'layer', 'arrange.taller', 'arrange.shorter']
const PLACE_IN_BASIC = ['suggest.open', PICTURE_FILL_COMMAND, GRADIENT_COMMAND, 'layer', 'arrange.taller', 'arrange.shorter']
const ITS_DIAGRAM = ['-', 'diagram.openInTab', 'similar', 'diagram.remove', 'diagram.unwrap']

const SELECTIONS: Selection[] = [
  { of: 'one shape in AI factory', appMode: 'factory', choose: one, first: firstLevel('diagram.open'), explainAndPlay: RUN, more: [...CUT_BLOCK, '-', ...PLACE, '-', 'edit.lock'], had: [...ALWAYS, ...IN_AI_FACTORY, ...OF_ONE_SHAPE] },
  { of: 'one shape in Basic', appMode: 'basic', choose: one, first: firstLevel('diagram.open'), explainAndPlay: RUN_IN_BASIC, more: [...CUT_BLOCK, '-', ...PLACE_IN_BASIC, '-', 'edit.lock'], had: [...ALWAYS, ...OF_ONE_SHAPE] },
  {
    of: 'a shape with a diagram inside, in AI factory',
    appMode: 'factory',
    choose: withADiagramInside,
    first: firstLevel('diagram.open'),
    explainAndPlay: RUN,
    more: [...CUT_BLOCK, '-', ...PLACE, '-', 'edit.lock', ...ITS_DIAGRAM],
    had: [...ALWAYS, ...IN_AI_FACTORY, ...OF_ONE_SHAPE, ...OF_ITS_DIAGRAM],
  },
  {
    of: 'a shape with a diagram inside, in Basic',
    appMode: 'basic',
    choose: withADiagramInside,
    first: firstLevel('diagram.open'),
    explainAndPlay: RUN_IN_BASIC,
    more: [...CUT_BLOCK, '-', ...PLACE_IN_BASIC, '-', 'edit.lock', ...ITS_DIAGRAM],
    had: [...ALWAYS, ...OF_ONE_SHAPE, ...OF_ITS_DIAGRAM],
  },
  { of: 'two shapes in AI factory', appMode: 'factory', choose: two, first: firstLevel(GROUP, ADD_HOME_LOOP), explainAndPlay: RUN, more: [...CUT_BLOCK, '-', ...PLACE, 'arrangeShapes', '-', 'edit.lock', ...WRAP_BLOCK], had: [...OF_TWO, GROUP, ...IN_AI_FACTORY] },
  { of: 'two shapes in Basic', appMode: 'basic', choose: two, first: firstLevel(GROUP, ADD_HOME_LOOP), explainAndPlay: RUN_IN_BASIC, more: [...CUT_BLOCK, '-', ...PLACE_IN_BASIC, 'arrangeShapes', '-', 'edit.lock', ...WRAP_BLOCK], had: [...OF_TWO, GROUP] },
  { of: 'two shapes that are one group', appMode: 'factory', choose: withAGroup(['a', 'b']), first: firstLevel(UNGROUP, ADD_HOME_LOOP), explainAndPlay: RUN, more: [...CUT_BLOCK, '-', ...PLACE, 'arrangeShapes', '-', 'edit.lock', ...WRAP_BLOCK], had: [...OF_TWO, UNGROUP, ...IN_AI_FACTORY] },
  { of: 'a group and a loose shape', appMode: 'factory', choose: withAGroup(['a', 'b', 'c']), first: firstLevel(GROUP), explainAndPlay: RUN, more: [...CUT_BLOCK, '-', ...PLACE, 'arrangeShapes', '-', 'edit.lock', '-', UNGROUP, 'diagram.wrap'], had: [...ALWAYS, ...OF_SEVERAL, GROUP, UNGROUP, ...IN_AI_FACTORY] },
  { of: 'one shape of a group', appMode: 'factory', choose: withAGroup(['a']), first: firstLevel('diagram.open'), explainAndPlay: RUN, more: [...CUT_BLOCK, '-', ...PLACE, '-', 'edit.lock', '-', UNGROUP], had: [...ALWAYS, ...IN_AI_FACTORY, ...OF_ONE_SHAPE, UNGROUP] },
  { of: 'two shapes of two layers', appMode: 'factory', choose: () => select(['a', 'm']), first: firstLevel(GROUP, ADD_HOME_LOOP), explainAndPlay: RUN, more: [...CUT_BLOCK, '-', ...PLACE, 'arrangeShapes', '-', 'edit.lock', ...WRAP_BLOCK], had: [...OF_TWO, GROUP, ...IN_AI_FACTORY] },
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
    expect(leafIds(menu()).sort()).toEqual([...had, ...START_AND_END, 'file.copyImage.selection', PICTURE_FILL_COMMAND, GRADIENT_COMMAND].sort())
  })
})

describe('the menu of a bar of a Sankey', () => {
  it('is as short as every other with the row “Sankey” in the place of “Turn into”, and has every row the one long list had', () => {
    resetApp(withSankeyOf(sampleDocument(), [['Mill', 'Flour', 40], ['Mill', 'Bran', 8]]))
    useUI.setState({ appMode: 'basic' })
    select(['Mill'])
    const menu = buildContextMenu({ type: 'node', id: 'Mill' }, { x: 400, y: 300 })
    expect(actions(menu).length).toBeLessThanOrEqual(FIRST_LEVEL_MOST)
    expect(idOutline(menu)).toEqual(firstLevel('diagram.open').map((id) => (id === 'shape.turnInto' ? 'sankey' : id)))
    expect(idOutline(rowsUnder(menu, MORE))).toEqual([...CUT_BLOCK, '-', 'shape.turnInto', ...PLACE_IN_BASIC, '-', 'edit.lock'])
    const ofItsSankey = [...SANKEY_STYLE_CHOICES, ...SANKEY_COLOURS_CHOICES].map((choice) => choice.id).concat(SANKEY_STEPS, SANKEY_TIDY, SANKEY_COPY_TABLE, SANKEY_SELECT_WHOLE)
    expect(leafIds(menu).sort()).toEqual([...ALWAYS, ...OF_ONE_SHAPE, ...START_AND_END, 'file.copyImage.selection', PICTURE_FILL_COMMAND, GRADIENT_COMMAND, ...ofItsSankey].sort())
  })
})

describe('"Fill with a picture…" in the menu of shapes', () => {
  const menu = () => buildContextMenu({ type: 'node', id: 'a' }, { x: 400, y: 300 })
  const rows = () => actions(rowsUnder(menu(), MORE)).filter((one) => one.id === PICTURE_FILL_COMMAND)
  beforeEach(() => resetApp())

  it.each([
    ['a box', ['a']],
    ['a box and a cylinder', ['a', 'c']],
  ])('is one row under “More” for %s, by the command’s title, with no key, and never at the first level', (_, selected) => {
    select(selected)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toMatchObject({ label: FILL_WITH_A_PICTURE, disabled: false })
    expect(rows()[0].shortcut).toBeUndefined()
    expect(idOutline(menu())).not.toContain(PICTURE_FILL_COMMAND)
    expect(actions(menu()).length).toBeLessThanOrEqual(FIRST_LEVEL_MOST)
  })

  it('is one row under “More” for a zone alone, right before the row of the gradient as for a box, and never at the first level', () => {
    useDoc.getState().apply((draft) => void (draft.nodes.paddock = createNode({ id: 'paddock', kind: 'zone', layerId: 'base', x: 960, z: 0, label: 'Paddock' })))
    const outlineUnderMore = (id: string) => {
      select([id])
      return idOutline(rowsUnder(buildContextMenu({ type: 'node', id }, { x: 400, y: 300 }), MORE))
    }
    const [ofTheBox, ofTheZone] = [outlineUnderMore('a'), outlineUnderMore('paddock')]
    for (const more of [ofTheBox, ofTheZone]) {
      expect(more.filter((id) => id === PICTURE_FILL_COMMAND)).toHaveLength(1)
      expect(more[more.indexOf(PICTURE_FILL_COMMAND) + 1]).toBe(GRADIENT_COMMAND)
    }
    const first = buildContextMenu({ type: 'node', id: 'paddock' }, { x: 400, y: 300 })
    expect(actions(rowsUnder(first, MORE)).find((one) => one.id === PICTURE_FILL_COMMAND)).toMatchObject({ label: FILL_WITH_A_PICTURE, disabled: false })
    expect(idOutline(first)).not.toContain(PICTURE_FILL_COMMAND)
    expect(actions(first).length).toBeLessThanOrEqual(FIRST_LEVEL_MOST)
  })

  it('is not there for a cylinder alone, which draws no picture on its top: the command cannot run', () => {
    select(['c'])
    expect(rows()).toEqual([])
    expect(leafIds(buildContextMenu({ type: 'node', id: 'c' }, { x: 400, y: 300 }))).not.toContain(PICTURE_FILL_COMMAND)
  })
})

describe('"Group" and "Ungroup" in the menu of several shapes', () => {
  const menu = () => buildContextMenu({ type: 'node', id: 'a' }, { x: 400, y: 300 })
  const row = (id: string) => actions(menu()).find((one) => one.id === id)
  beforeEach(() => resetApp())

  it('is one row by the command’s title and key: a press on Group groups the shapes, and the row is then Ungroup, which frees them', () => {
    two()
    expect(row(GROUP)).toMatchObject({ label: 'Group', shortcut: chordOf(GROUP), disabled: false })
    expect(row(GROUP)?.shortcut).toBeDefined()
    row(GROUP)?.onSelect?.()
    expect(groupsOf(doc())).toEqual([['a', 'b']])
    expect(row(GROUP)).toBeUndefined()
    expect(row(UNGROUP)).toMatchObject({ label: 'Ungroup', shortcut: chordOf(UNGROUP), disabled: false })
    row(UNGROUP)?.onSelect?.()
    expect(groupsOf(doc())).toEqual([])
  })

  it('is greyed for shapes of two layers and says why under its word', () => {
    select(['a', 'm'])
    expect(row(GROUP)).toMatchObject({ disabled: true, description: 'These shapes are on 2 layers. Put them on one layer first' })
  })

  it('keeps "Wrap in a new shape" one level down, with no key', () => {
    two()
    const wrap = actions(rowsUnder(menu(), MORE)).find((one) => one.id === 'diagram.wrap')
    expect(wrap).toMatchObject({ label: 'Wrap in a new shape', disabled: false })
    expect(wrap?.shortcut).toBeUndefined()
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
  ])('is not in the menu of %s, where "Add connected shape" stands as it stood', (_of, choose) => {
    choose()
    expect(leafIds(menu())).not.toContain(ADD_HOME_LOOP)
    expect(idOutline(menu())[3]).toBe('connected')
  })

  it.each([
    ['a shape and a zone', ['a', 'z']],
    ['two zones', ['z', 'y']],
  ])('is in the menu of %s, and can be pressed', (_of, ids) => {
    withZone('z')
    withZone('y')
    select(ids)
    expect(row()).toMatchObject({ label: TITLE, disabled: false })
  })

  it('can be pressed in the 2D view and in the 3D view', () => {
    select(['a', 'b'])
    for (const view of ['2d', '3d'] as const) {
      ui().setViewMode(view)
      expect(row()?.disabled, view).toBe(false)
      expect(row()?.description, view).toBeUndefined()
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

describe('the key of a row where a typed letter starts the name of a shape', () => {
  /** The chat, on a letter and on a chord, and the tool Select, on a letter alone. */
  const CHAT = 'agent.chat'
  const SELECT = 'tool.select'
  const keysOf = (id: string) => getCommand(id)!.keys!
  const shown = () => [chordOf(CHAT), chordOf(SELECT)]

  beforeEach(() => {
    resetApp()
    startShell('lean')
  })

  afterEach(() => {
    setSingleKeysEnabled(true)
    startShell('full')
    resetApp()
  })

  it('is the other key of the command, or none, and the letter where a letter still runs its command', () => {
    const [chatLetter, chatChord] = keysOf(CHAT)
    expect([isSingleKey(chatLetter), isSingleKey(chatChord), keysOf(SELECT).every(isSingleKey)]).toEqual([true, false, true])
    const met = atEveryPlace((letterDoes, where) => expect(shown(), where).toEqual(letterDoes !== 'shortcut' ? [chatChord, undefined] : [chatLetter, keysOf(SELECT)[0]]))
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
  })

  it('is as it was with single-key shortcuts off, and in the advanced UI', () => {
    const [chatLetter, chatChord] = keysOf(CHAT)
    setSingleKeysEnabled(false)
    atEveryPlace((_, where) => expect(shown(), where).toEqual(ui().appMode === 'factory' ? [chatChord, undefined] : [chatLetter, keysOf(SELECT)[0]]))
    setSingleKeysEnabled(true)
    startShell('full')
    atEveryPlace((_, where) => expect(shown(), where).toEqual([chatLetter, keysOf(SELECT)[0]]))
  })
})
