import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { holdInput, isSingleKey, registerCommands, setSingleKeysEnabled, unregisterCommands } from '../../commands/registry'
import { EDIT_LABEL } from '../../commands/renameWords'
import { BASIC_KINDS, DEFAULT_EDGE_STYLE, KINDS } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { FROM_PATH_TITLE } from '../../ui/factory/shellWords'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { TITLE as CHANGE_SHAPE } from '../../ui/turnInto/words'
import { bridge } from '../bridge'
import { buildContextMenu, menuLabel } from './contextMenu'
import { actions, entry, everyWord, outline, rowsUnder } from './menuTestkit'
import { EXPLAIN_AND_PLAY, MORE } from './shapeMenuWords'

/**
 * What the AI factory interface adds to the stage's context menu (docs/design/ai-factory-spec.md, 8.8): "This
 * is" for a connector, the way to what a shape does in a run, the Build view's group, and the one way to make
 * a scenario from what is here.
 *
 * In Build every one of them is a command of the registry and nothing else: its words, its chord, its tick and
 * its reason are the command's, and the menu writes nothing. In Story, Simulate and Observe, where Build's
 * commands cannot run, "This is" writes the role itself. A shape's menu leads with "Rename" and "Options…" in every view. The commands
 * here are stand-ins that say when they ran; contextMenu.build.test.ts runs the Build view's real ones.
 * Basic's menus, entry for entry, are in contextMenu.test.ts.
 */

const doc = () => useDoc.getState().doc
const ui = () => useUI.getState()
const AT = { x: 400, y: 300 }
const OTHER_VIEWS = ['story', 'simulate', 'observe'] as const

const ran: string[] = []
interface Fake {
  keys?: string[]
  enabled?: boolean
  /** Ticked or not: a command that is a choice. Left out for a command that is none. */
  on?: boolean
  title?: string
  /** Why it cannot run, as the command says it. */
  why?: string
  hidden?: boolean
}
function fake(id: string, { keys, enabled = true, on, title = id, why, hidden }: Fake = {}): CommandDef {
  return {
    id,
    title,
    group: 'Edit',
    keys,
    run: () => void ran.push(id),
    enabled: () => enabled,
    ...(on === undefined ? {} : { checked: () => on }),
    ...(hidden ? { hidden } : {}),
    ...(why === undefined ? {} : { meta: { unavailable: why } }),
  }
}
/** Registers commands as the app does: what a command says about itself (its reason) goes to the side table. */
const register = (...defs: CommandDef[]) => registerCommands(splitDefs(defs))

/** Everything a menu shows of its entries: what running one does is left out. */
function shown(items: MenuItem[]): unknown[] {
  return items.map((i) => {
    if (i.type === 'separator' || i.type === 'label') return i
    const { onSelect: _run, submenu, ...rest } = i
    return submenu ? { ...rest, submenu: shown(submenu) } : rest
  })
}

/** The commands the AI factory's entries run. A test registers the ones it is about; none is there otherwise. */
const ROLE_COMMANDS = ['build.role.flow', 'build.role.call', 'build.role.uses', 'build.role.link']
const FACTORY = [
  'build.edit',
  ...ROLE_COMMANDS,
  'build.by.agent',
  'build.by.code',
  'build.by.person',
  'build.addNext',
  'build.leaveOut',
  'build.scenario.fromSelection',
  'build.block',
  'scenario.fromHere',
]
/** The four words of "This is" (8.4). */
const WORDS = ['Hand-off', 'Call', 'Uses', 'Relation']
/** The titles Build's commands have in the registry: not what the submenu says. */
const registerRoles = (over: Record<string, Fake> = {}) =>
  register(...ROLE_COMMANDS.map((id) => fake(id, { title: `Connector: make it ${id}`, on: false, ...over[id] })))

let layer = ''
let coder = ''
let ci = ''
let way = ''
let ask = ''

beforeEach(() => {
  ran.length = 0
  unregisterCommands(FACTORY)
  forgetCommandMeta(FACTORY)
  useDoc.getState().newDocument('Test')
  layer = doc().layers[0].id
  coder = useDoc.getState().addNode({ layerId: layer, concept: 'ephemeral-agent' })
  ci = useDoc.getState().addNode({ layerId: layer, concept: 'ci-pipeline', x: 300 })
  const model = useDoc.getState().addNode({ layerId: layer, concept: 'bedrock', x: 600 })
  // A hand-off as it is drawn: the work travels on to the pipeline. A call: the agent asks the model.
  way = useDoc.getState().addEdge({ source: coder, target: ci })!
  ask = useDoc.getState().addEdge({ source: coder, target: model })!
  useUI.setState({
    appMode: 'factory',
    factoryView: 'build',
    selection: { nodeIds: [], edgeIds: [] },
    activeLayerId: layer,
    editing: null,
    toasts: [],
    showUI: true,
    sidePanel: 'design',
    panels: { layers: true, inspector: true },
  })
  register(
    fake('edit.text', { keys: ['Shift+Enter', 'F2'] }),
    fake('edit.options', { keys: ['Enter'] }),
    fake('edit.cut', { keys: ['Mod+X'] }),
    fake('edit.copy', { keys: ['Mod+C'] }),
    fake('edit.paste', { keys: ['Mod+V'] }),
    fake('edit.duplicate', { keys: ['Mod+D'] }),
    fake('edit.delete', { keys: ['Backspace', 'Delete'] }),
    fake('edit.lock', { keys: ['Shift+Mod+L'] }),
    fake('style.reverse', { keys: ['Shift+X'] }),
    fake('style.cycleDash', { keys: ['Shift+D'] }),
    fake('style.cycleRouting', { keys: ['Shift+E'] }),
    fake('diagram.open', { keys: ['Mod+Enter'] }),
    fake('shape.turnInto', { keys: ['Alt+T'], title: CHANGE_SHAPE }),
    fake('select.all', { keys: ['Mod+A'] }),
    fake('view.fit', { keys: ['1'] }),
  )
})

afterEach(() => {
  unregisterCommands(FACTORY)
  forgetCommandMeta(FACTORY)
})

const BASIC_CONNECTOR = [EDIT_LABEL, 'edit.options', '-', 'style.reverse', 'style.cycleDash', 'style.cycleRouting', '-', 'Delete']

describe('a connector’s menu in Build', () => {
  const menu = (id = way) => {
    if (!ui().selection.edgeIds.includes(id)) ui().select({ edgeIds: [id] })
    return buildContextMenu({ type: 'edge', id }, AT)
  }
  const roles = (id = way) => actions(entry(menu(id), 'This is').submenu!)

  it('leads with "This is", and the rest is the menu Basic has', () => {
    registerRoles()
    const factory = menu()
    expect(outline(factory)).toEqual(['This is', ...BASIC_CONNECTOR])
    expect(menuLabel({ type: 'edge', id: way })).toBe('Connector menu')
    useUI.setState({ appMode: 'basic' })
    const basic = menu()
    expect(outline(basic)).toEqual(BASIC_CONNECTOR)
    expect(shown(factory.slice(1))).toEqual(shown(basic))
  })

  it('says the four things a connector can be in the words of the Design tab, whatever the commands are titled', () => {
    registerRoles()
    expect(roles().map((i) => i.label)).toEqual(WORDS)
    expect(roles().map((i) => i.id)).toEqual(ROLE_COMMANDS)
    expect(roles().every((i) => !i.disabled)).toBe(true)
    expect(entry(menu(), 'This is').disabled).toBe(false)
  })

  it('ticks what the command says is on, and nothing of its own', () => {
    // The drawing says a hand-off; these commands say otherwise, and the menu shows what they say.
    registerRoles({ 'build.role.uses': { on: true } })
    expect(roles().map((i) => i.checked)).toEqual([false, false, true, false])
    registerRoles()
    expect(roles().map((i) => i.checked)).toEqual([false, false, false, false])
    // A command that does not say whether it is on is still a choice: not ticked.
    register(fake('build.role.flow'))
    expect(roles()[0].checked).toBe(false)
  })

  it('copes with a command whose tick cannot be read', () => {
    registerRoles()
    register({
      ...fake('build.role.call'),
      checked: () => {
        throw new Error('no graph yet')
      },
    })
    expect(roles()[1].checked).toBe(false)
  })

  it('shows the chord of a command that has one', () => {
    registerRoles({ 'build.role.call': { keys: ['Shift+6'] } })
    expect(roles().map((i) => i.shortcut)).toEqual([undefined, 'Shift+6', undefined, undefined])
  })

  it('runs the command, at the spot that was clicked, and writes nothing itself', () => {
    registerRoles()
    const steps = useDoc.getState().past.length
    const before = doc()
    bridge.pointer.overStage = false
    roles()[1].onSelect?.()
    expect(ran).toEqual(['build.role.call'])
    expect(bridge.pointer).toEqual({ clientX: AT.x, clientY: AT.y, overStage: true })
    roles()[0].onSelect?.()
    roles()[3].onSelect?.()
    expect(ran).toEqual(['build.role.call', 'build.role.flow', 'build.role.link'])
    // Nothing but a command writes, and these stand-ins write nothing.
    expect(doc()).toBe(before)
    expect(useDoc.getState().past.length).toBe(steps)
  })

  it('leaves out a role the view has no command for, and "This is" when it has none of them', () => {
    register(fake('build.role.call', { on: true }), fake('build.role.link', { on: false }))
    expect(roles().map((i) => i.label)).toEqual(['Call', 'Relation'])
    register(fake('build.role.link', { on: false, hidden: true }))
    expect(roles().map((i) => i.label)).toEqual(['Call'])
    unregisterCommands(FACTORY)
    expect(outline(menu())).toEqual(BASIC_CONNECTOR)
  })

  it('writes nothing while the view has no command: the entry is not there to choose', () => {
    const before = doc()
    expect(everyWord(menu())).not.toContain('This is')
    expect(doc()).toBe(before)
  })

  it('greys a role whose command cannot run, with the command’s own reason', () => {
    registerRoles({ 'build.role.uses': { enabled: false, why: 'Select a connector first' } })
    const uses = roles()[2]
    expect(uses.disabled).toBe(true)
    expect(uses.description).toBe('Select a connector first')
    uses.onSelect?.()
    expect(ran).toEqual([])
    expect(doc().edges[way].factory).toBeUndefined()
    // The others can still be chosen, and say nothing under their word.
    expect(roles().map((i) => i.disabled)).toEqual([false, false, true, false])
    expect(roles().map((i) => i.description)).toEqual([undefined, undefined, 'Select a connector first', undefined])
    expect(entry(menu(), 'This is').disabled).toBe(false)
    expect(entry(menu(), 'This is').description).toBeUndefined()
  })

  it('says why on "This is" itself when none of the four can be chosen', () => {
    const why = 'Select a connector first'
    registerRoles(Object.fromEntries(ROLE_COMMANDS.map((id) => [id, { enabled: false, why }])))
    const thisIs = entry(menu(), 'This is')
    expect(thisIs.disabled).toBe(true)
    expect(thisIs.description).toBe(why)
  })

  it('is greyed out, and does nothing, while the editor takes no editing: that is the reason, and none is given', () => {
    registerRoles({ 'build.role.call': { why: 'Select a connector first' } })
    const release = holdInput('contextMenu.factory.test')
    try {
      expect(roles().map((i) => i.disabled)).toEqual([true, true, true, true])
      expect(roles().map((i) => i.description)).toEqual([undefined, undefined, undefined, undefined])
      expect(entry(menu(), 'This is').disabled).toBe(true)
      roles()[1].onSelect?.()
    } finally {
      release()
    }
    expect(ran).toEqual([])
    expect(doc().edges[way].factory).toBeUndefined()
    expect(roles().map((i) => i.disabled)).toEqual([false, false, false, false])
  })
})

describe.each(OTHER_VIEWS)('a connector’s menu in %s', (factoryView) => {
  beforeEach(() => {
    useUI.setState({ factoryView })
  })
  const menu = (id = way) => {
    if (!ui().selection.edgeIds.includes(id)) ui().select({ edgeIds: [id] })
    return buildContextMenu({ type: 'edge', id }, AT)
  }
  const roles = (id = way) => actions(entry(menu(id), 'This is').submenu!)

  it('leads with "This is" in the same four words, with or without the Build view’s commands', () => {
    expect(outline(menu())).toEqual(['This is', ...BASIC_CONNECTOR])
    expect(roles().map((i) => i.label)).toEqual(WORDS)
    registerRoles()
    expect(outline(menu())).toEqual(['This is', ...BASIC_CONNECTOR])
    expect(roles().map((i) => i.label)).toEqual(WORDS)
    expect(roles().every((i) => !i.disabled)).toBe(true)
    useUI.setState({ appMode: 'basic' })
    expect(shown(menu())).toEqual(shown(menu()).filter((i) => (i as MenuActionItem).label !== 'This is'))
  })

  it('ticks the one in force: what was chosen, else what the drawing says', () => {
    expect(roles().map((i) => i.checked)).toEqual([true, false, false, false])
    // What the drawing says counts as much as what was chosen: the agent asks the model.
    expect(roles(ask).map((i) => i.checked)).toEqual([false, true, false, false])
    useDoc.getState().updateEdge(ask, { factory: { role: 'link' } })
    expect(roles(ask).map((i) => i.checked)).toEqual([false, false, false, true])
  })

  it('ticks none when the selected connectors are not the same thing', () => {
    ui().select({ edgeIds: [way, ask] })
    expect(roles().map((i) => i.checked)).toEqual([false, false, false, false])
    useDoc.getState().updateEdge(ask, { factory: { role: 'flow' } })
    expect(roles().map((i) => i.checked)).toEqual([true, false, false, false])
  })

  it('writes the role itself, with the look that says it, in one undo step', () => {
    const steps = useDoc.getState().past.length
    const call = roles()[1]
    expect(call.shortcut).toBeUndefined()
    call.onSelect?.()
    expect(doc().edges[way].factory).toEqual({ role: 'call' })
    // The look says what it is, as when the Build view makes the change: a call is drawn thinner.
    expect(doc().edges[way].style).toEqual({ ...DEFAULT_EDGE_STYLE, width: 1.75 })
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(roles().map((i) => i.checked)).toEqual([false, true, false, false])
    useDoc.getState().undo()
    expect(doc().edges[way].factory).toBeUndefined()
    expect(doc().edges[way].style).toEqual(DEFAULT_EDGE_STYLE)
  })

  it('never runs the Build view’s command, which is not this view’s to run, and shows no chord of it', () => {
    // A command that says it can run: the registry gates the real ones to Build, and the menu does not ask.
    registerRoles({ 'build.role.call': { keys: ['Shift+6'], on: false } })
    bridge.pointer.overStage = false
    const call = roles()[1]
    expect(call.shortcut).toBeUndefined()
    call.onSelect?.()
    expect(ran).toEqual([])
    expect(doc().edges[way].factory).toEqual({ role: 'call' })
    // As for every entry of the menu: it is pointed at the spot that was right-clicked.
    expect(bridge.pointer).toEqual({ clientX: AT.x, clientY: AT.y, overStage: true })
    // The tick is the drawing's, not that command's.
    expect(roles().map((i) => i.checked)).toEqual([false, true, false, false])
  })

  it('stores the role in force when that one is chosen: the connector stops following the drawing', () => {
    roles()[0].onSelect?.()
    expect(doc().edges[way].factory).toEqual({ role: 'flow' })
    expect(doc().edges[way].style).toEqual(DEFAULT_EDGE_STYLE)
  })

  it('changes every selected connector, in one undo step', () => {
    ui().select({ edgeIds: [way, ask] })
    const steps = useDoc.getState().past.length
    roles()[3].onSelect?.()
    expect(doc().edges[way].factory).toEqual({ role: 'link' })
    expect(doc().edges[ask].factory).toEqual({ role: 'link' })
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })

  it('is greyed out, and does nothing, while the editor takes no editing', () => {
    const release = holdInput('contextMenu.factory.test')
    try {
      expect(roles().map((i) => i.disabled)).toEqual([true, true, true, true])
      expect(entry(menu(), 'This is').disabled).toBe(true)
      roles()[1].onSelect?.()
      roles()[2].onSelect?.()
    } finally {
      release()
    }
    expect(doc().edges[way].factory).toBeUndefined()
    expect(roles().map((i) => i.disabled)).toEqual([false, false, false, false])
  })

  it('does nothing when the editor stopped taking edits after the menu was opened', () => {
    const call = roles()[1]
    const release = holdInput('contextMenu.factory.test')
    try {
      call.onSelect?.()
    } finally {
      release()
    }
    expect(doc().edges[way].factory).toBeUndefined()
  })

  it('works on the connectors of the diagram inside a shape, and what it wrote stays there', () => {
    useDoc.getState().createSubDiagram(coder)
    useDoc.getState().enterDiagram(coder)
    const inner = doc().layers[0].id
    const planner = useDoc.getState().addNode({ layerId: inner, concept: 'ephemeral-agent' })
    const tests = useDoc.getState().addNode({ layerId: inner, concept: 'ci-pipeline', x: 300 })
    const inside = useDoc.getState().addEdge({ source: planner, target: tests })!
    expect(roles(inside).map((i) => i.checked)).toEqual([true, false, false, false])
    roles(inside)[3].onSelect?.()
    expect(doc().edges[inside].factory).toEqual({ role: 'link' })
    expect(roles(inside).map((i) => i.checked)).toEqual([false, false, false, true])
    useDoc.getState().exitDiagram()
    expect(doc().edges[inside]).toBeUndefined()
    expect(doc().edges[way].factory).toBeUndefined()
    useDoc.getState().enterDiagram(coder)
    expect(doc().edges[inside].factory).toEqual({ role: 'link' })
  })

  it('leaves a connector that is gone alone', () => {
    const call = roles()[1]
    useDoc.getState().removeEdges([way])
    const steps = useDoc.getState().past.length
    call.onSelect?.()
    expect(doc().edges[way]).toBeUndefined()
    expect(useDoc.getState().past.length).toBe(steps)
  })
})

/** The first level of a shape's menu in Basic, which the AI factory's entries are added to one level down. */
const BASIC_SHAPE = ['edit.text', 'edit.options', 'Open a new diagram inside', 'Add connected shape', CHANGE_SHAPE, '-', 'Copy', 'Duplicate', '-', MORE, '-', 'Delete']
/** The same with the row that opens what the shape does in a run: it stands before “More”. */
const WITH_A_RUN = [...BASIC_SHAPE.slice(0, BASIC_SHAPE.indexOf(MORE)), EXPLAIN_AND_PLAY, ...BASIC_SHAPE.slice(BASIC_SHAPE.indexOf(MORE))]
const tuckedAway = () => useUI.setState({ showUI: false, sidePanel: 'agent', panels: { layers: false, inspector: false } })

describe.each(['build', ...OTHER_VIEWS] as const)('a shape’s menu in %s', (factoryView) => {
  beforeEach(() => {
    useUI.setState({ factoryView })
  })
  const menu = () => {
    if (!ui().selection.nodeIds.includes(coder)) ui().select({ nodeIds: [coder] })
    return buildContextMenu({ type: 'node', id: coder }, AT)
  }

  it('leads with the row of `edit.text` and then that of `edit.options`, each with its key, and is the menu Basic has', () => {
    const factory = menu()
    expect(outline(factory)).toEqual(BASIC_SHAPE)
    expect(outline(factory).slice(0, 2)).toEqual(['edit.text', 'edit.options'])
    expect(menuLabel({ type: 'node', id: coder })).toBe('Shape menu')
    expect(entry(factory, 'edit.text')).toMatchObject({ shortcut: 'Shift+Enter', disabled: false })
    expect(entry(factory, 'edit.options')).toMatchObject({ shortcut: 'Enter', disabled: false })
    useUI.setState({ appMode: 'basic' })
    expect(shown(factory)).toEqual(shown(menu()))
  })

  it('says both in the words of the registry, for one shape and for several', () => {
    register(fake('edit.text', { title: 'The rename’s title' }), fake('edit.options', { title: 'The options’ title' }))
    expect(outline(menu()).slice(0, 2)).toEqual(['The rename’s title', 'The options’ title'])
    ui().select({ nodeIds: [coder, ci] })
    expect(outline(menu()).slice(0, 2)).toEqual(['The rename’s title', 'The options’ title'])
  })

  it('runs the two commands and shows no panel by itself: the right bar has no row here, whatever Build has registered', () => {
    register(fake('build.edit', { keys: ['Shift+Q'], title: 'Edit what it does in a run' }))
    tuckedAway()
    bridge.pointer.overStage = false
    expect(outline(menu()).filter((label) => /properties|Edit what it does/.test(label))).toEqual([])
    entry(menu(), 'edit.text').onSelect?.()
    entry(menu(), 'edit.options').onSelect?.()
    expect(ran).toEqual(['edit.text', 'edit.options'])
    expect(ui().sidePanel).toBe('agent')
    expect(ui().showUI).toBe(false)
    expect(bridge.pointer).toEqual({ clientX: AT.x, clientY: AT.y, overStage: true })
  })

  it('greys a row whose command cannot run and says no reason under it: the menu grows by no line', () => {
    register(fake('edit.text', { keys: ['Shift+Enter'], enabled: false, why: 'Select one shape or one connector first' }))
    const rename = entry(menu(), 'edit.text')
    expect(rename.disabled).toBe(true)
    expect(rename.description).toBeUndefined()
    expect(rename.shortcut).toBe('Shift+Enter')
  })

  it('is greyed out, and does nothing, while the editor takes no editing', () => {
    const release = holdInput('contextMenu.factory.test')
    try {
      for (const id of ['edit.text', 'edit.options']) {
        const row = entry(menu(), id)
        expect(row.disabled, id).toBe(true)
        row.onSelect?.()
      }
    } finally {
      release()
    }
    expect(ran).toEqual([])
    expect(entry(menu(), 'edit.options').disabled).toBe(false)
  })
})

describe.each(OTHER_VIEWS)('a shape’s menu in %s', (factoryView) => {
  beforeEach(() => {
    useUI.setState({ factoryView })
  })
  const menu = () => {
    if (!ui().selection.nodeIds.includes(coder)) ui().select({ nodeIds: [coder] })
    return buildContextMenu({ type: 'node', id: coder }, AT)
  }

  it('has nothing of the Build view’s group, whatever that view has registered', () => {
    register(
      fake('build.by.agent', { on: true }),
      fake('build.by.code', { on: false }),
      fake('build.by.person', { on: false }),
      fake('build.addNext'),
      fake('build.leaveOut', { on: false }),
      fake('build.scenario.fromSelection'),
    )
    expect(outline(menu())).toEqual(BASIC_SHAPE)
  })
})

describe('what a shape’s menu has about a run, while Build is open', () => {
  const menu = () => {
    if (!ui().selection.nodeIds.includes(coder)) ui().select({ nodeIds: [coder] })
    return buildContextMenu({ type: 'node', id: coder }, AT)
  }
  const EDIT = 'Edit what it does in a run'
  const LEAVE = 'Leave it out of runs'
  const SCENARIO = FROM_PATH_TITLE
  const registerAll = () =>
    register(
      fake('build.edit', { keys: ['Shift+Q'], title: EDIT }),
      fake('build.by.agent', { on: true }),
      fake('build.by.code', { on: false }),
      fake('build.by.person', { on: false }),
      fake('build.leaveOut', { on: false, title: LEAVE }),
      fake('scenario.fromHere', { keys: ['Shift+7'], title: SCENARIO }),
    )

  it('is a group of its own one level down, under the row “Explain and play” before “More”', () => {
    registerAll()
    const factory = menu()
    expect(outline(factory)).toEqual(WITH_A_RUN)
    expect(outline(rowsUnder(factory, EXPLAIN_AND_PLAY))).toEqual(['Done by', LEAVE, SCENARIO])
    // Take the row away and it is the menu Basic has.
    const without = factory.filter((row) => row !== entry(factory, EXPLAIN_AND_PLAY))
    useUI.setState({ appMode: 'basic' })
    expect(shown(without)).toEqual(shown(menu()))
  })

  it('says who does the work in the words of the Design tab, ticks what the commands say, and runs them', () => {
    registerAll()
    const doers = actions(entry(menu(), 'Done by').submenu!)
    expect(doers.map((i) => i.label)).toEqual(['An agent', 'Code', 'A person'])
    expect(doers.map((i) => i.id)).toEqual(['build.by.agent', 'build.by.code', 'build.by.person'])
    expect(doers.map((i) => i.checked)).toEqual([true, false, false])
    doers[2].onSelect?.()
    expect(ran).toEqual(['build.by.person'])
  })

  it('leaves a shape out of runs in the command’s words, ticked while the command says it is', () => {
    registerAll()
    expect(entry(menu(), LEAVE).checked).toBe(false)
    register(fake('build.leaveOut', { on: true, title: LEAVE }))
    expect(entry(menu(), LEAVE).checked).toBe(true)
    entry(menu(), LEAVE).onSelect?.()
    expect(ran).toEqual(['build.leaveOut'])
    // The words are the registry's: another title there is another entry here.
    register(fake('build.leaveOut', { on: true, title: 'Let it take part again' }))
    expect(everyWord(menu())).toContain('Let it take part again')
    expect(everyWord(menu())).not.toContain(LEAVE)
  })

  it('makes a scenario by the one shared command, with the registry’s title and chord, and not by Build’s own', () => {
    registerAll()
    register(fake('build.scenario.fromSelection', { keys: ['Shift+7'], title: 'Make a scenario from the selection' }))
    expect(everyWord(menu())).not.toContain('Make a scenario from the selection')
    const scenario = entry(menu(), SCENARIO)
    expect(scenario.id).toBe('scenario.fromHere')
    expect(scenario.shortcut).toBe('Shift+7')
    expect(scenario.checked).toBeUndefined()
    scenario.onSelect?.()
    expect(ran).toEqual(['scenario.fromHere'])
  })

  it('greys out what cannot be done for this selection, and says why', () => {
    const noWorker = 'Select a shape that does work first'
    register(
      fake('build.by.agent', { on: false, enabled: false, why: noWorker }),
      fake('build.by.code', { on: false, enabled: false, why: noWorker }),
      fake('build.leaveOut', { on: false, title: LEAVE }),
      fake('scenario.fromHere', { keys: ['Shift+7'], title: SCENARIO, enabled: false, why: 'Making a scenario from what is here is not built yet' }),
    )
    // A submenu that cannot be opened says why itself: its entries are never seen.
    const doneBy = entry(menu(), 'Done by')
    expect(doneBy.disabled).toBe(true)
    expect(doneBy.description).toBe(noWorker)
    expect(entry(menu(), LEAVE).disabled).toBe(false)
    expect(entry(menu(), LEAVE).description).toBeUndefined()
    const scenario = entry(menu(), SCENARIO)
    expect(scenario.disabled).toBe(true)
    expect(scenario.description).toBe('Making a scenario from what is here is not built yet')
    scenario.onSelect?.()
    expect(ran).toEqual([])
  })

  it('leaves out what is not registered, and the whole group when none of it is', () => {
    register(fake('build.leaveOut', { on: false, title: LEAVE }))
    expect(outline(rowsUnder(menu(), EXPLAIN_AND_PLAY))).toEqual([LEAVE])
    register(fake('build.by.code', { on: false }))
    expect(outline(rowsUnder(menu(), EXPLAIN_AND_PLAY))).toEqual(['Done by', LEAVE])
    expect(actions(entry(menu(), 'Done by').submenu!).map((i) => i.label)).toEqual(['Code'])
    unregisterCommands(FACTORY)
    expect(outline(menu())).toEqual(BASIC_SHAPE)
  })

  it('leaves out a command the view has no more', () => {
    register(fake('build.leaveOut', { title: LEAVE, hidden: true }))
    expect(everyWord(menu())).not.toContain(LEAVE)
  })

  it('offers what usually comes next once the view has a command for it, after "Done by", in the command’s words', () => {
    registerAll()
    // Not registered so far: there is no such entry, greyed or otherwise.
    expect(outline(rowsUnder(menu(), EXPLAIN_AND_PLAY))).toEqual(['Done by', LEAVE, SCENARIO])
    register(fake('build.addNext', { keys: ['Shift+6'], title: 'Add what usually comes next' }))
    expect(outline(rowsUnder(menu(), EXPLAIN_AND_PLAY))).toEqual(['Done by', 'Add what usually comes next', LEAVE, SCENARIO])
    const next = entry(menu(), 'Add what usually comes next')
    expect(next.shortcut).toBe('Shift+6')
    expect(next.disabled).toBe(false)
    next.onSelect?.()
    expect(ran).toEqual(['build.addNext'])
    // It is for one shape: greyed out, with the reason, when the command says it cannot run.
    register(fake('build.addNext', { keys: ['Shift+6'], title: 'Add what usually comes next', enabled: false, why: 'Select one shape first' }))
    expect(entry(menu(), 'Add what usually comes next').disabled).toBe(true)
    expect(entry(menu(), 'Add what usually comes next').description).toBe('Select one shape first')
    // With nothing else of the group registered it is a group of one.
    unregisterCommands(FACTORY)
    register(fake('build.addNext', { title: 'Add what usually comes next' }))
    expect(outline(rowsUnder(menu(), EXPLAIN_AND_PLAY))).toEqual(['Add what usually comes next'])
  })
})

describe.each(OTHER_VIEWS)('making a scenario from a shape’s menu in %s', (factoryView) => {
  beforeEach(() => {
    useUI.setState({ factoryView })
  })
  const menu = () => {
    if (!ui().selection.nodeIds.includes(coder)) ui().select({ nodeIds: [coder] })
    return buildContextMenu({ type: 'node', id: coder }, AT)
  }
  const SCENARIO = FROM_PATH_TITLE

  it('is the same shared command as in Build, in a group of its own', () => {
    register(fake('scenario.fromHere', { keys: ['Shift+7'], title: SCENARIO }))
    expect(outline(menu())).toEqual(WITH_A_RUN)
    expect(outline(rowsUnder(menu(), EXPLAIN_AND_PLAY))).toEqual([SCENARIO])
    const scenario = entry(menu(), SCENARIO)
    expect(scenario.shortcut).toBe('Shift+7')
    scenario.onSelect?.()
    expect(ran).toEqual(['scenario.fromHere'])
  })

  it('is greyed with the command’s reason while it cannot run, and left out while it is not registered', () => {
    expect(everyWord(menu())).not.toContain(SCENARIO)
    register(fake('scenario.fromHere', { keys: ['Shift+7'], title: SCENARIO, enabled: false, why: 'Select the shapes of a path first' }))
    const scenario = entry(menu(), SCENARIO)
    expect(scenario.disabled).toBe(true)
    expect(scenario.description).toBe('Select the shapes of a path first')
    scenario.onSelect?.()
    expect(ran).toEqual([])
  })
})

describe('the other menus in AI factory', () => {
  const stage = () => buildContextMenu({ type: 'empty' }, AT)

  it('the stage’s own menu is the one Basic has, in every view', () => {
    register(fake('scenario.fromHere', { keys: ['Shift+7'] }), fake('build.edit', { keys: ['Shift+Q'] }))
    const factory = shown(stage())
    for (const factoryView of OTHER_VIEWS) {
      useUI.setState({ factoryView })
      expect(shown(stage())).toEqual(factory)
    }
    useUI.setState({ appMode: 'basic' })
    expect(shown(stage())).toEqual(factory)
  })

  it('the stage’s menu has the Build view’s ready-made blocks once that view has a command for them, in the command’s words', () => {
    const without = shown(stage())
    register(fake('build.block', { keys: ['Shift+6'], title: 'Add a ready-made block' }))
    expect(outline(stage())).toEqual([
      'Paste',
      '-',
      'Add shape',
      'Add a ready-made block',
      'Add layer above',
      'Add layer below',
      '-',
      'Select all',
      'Zoom to fit',
      '-',
      'Export',
    ])
    // The rest is the menu it was.
    expect(shown(stage().filter((i) => i.type === 'separator' || i.label !== 'Add a ready-made block'))).toEqual(without)
    const block = entry(stage(), 'Add a ready-made block')
    expect(block.shortcut).toBe('Shift+6')
    expect(block.disabled).toBe(false)
    bridge.pointer.overStage = false
    block.onSelect?.()
    expect(ran).toEqual(['build.block'])
    expect(bridge.pointer).toEqual({ clientX: AT.x, clientY: AT.y, overStage: true })
    // Greyed out, with the reason, when the command cannot run; left out when the view has it no more.
    register(fake('build.block', { keys: ['Shift+6'], title: 'Add a ready-made block', enabled: false, why: 'Nothing to add here' }))
    expect(entry(stage(), 'Add a ready-made block').disabled).toBe(true)
    expect(entry(stage(), 'Add a ready-made block').description).toBe('Nothing to add here')
    register(fake('build.block', { hidden: true }))
    expect(shown(stage())).toEqual(without)
  })

  it('has no such entry in another view, nor in Basic', () => {
    const without = shown(stage())
    register(fake('build.block', { keys: ['Shift+6'] }))
    for (const factoryView of OTHER_VIEWS) {
      useUI.setState({ factoryView })
      expect(shown(stage())).toEqual(without)
    }
    useUI.setState({ appMode: 'basic', factoryView: 'build' })
    expect(shown(stage())).toEqual(without)
  })
})

describe('the key beside an entry while single-character shortcuts are switched off', () => {
  // Help, "Use single-key shortcuts": while it is off a character on its own or with Shift does nothing (R, 1,
  // Shift+Q, Shift+7), and an entry that showed it would name a key that is dead. Chords with Mod or Alt and
  // the named keys work either way. In AI factory the menu shows a command's first chord that works; Basic's
  // menu is what it was.
  const EDIT = 'Edit what it does in a run'
  const SCENARIO = FROM_PATH_TITLE
  const FIRST_SHAPE = `Add shape > ${KINDS[BASIC_KINDS[0]].name}`
  /** Commands the rest of this file leaves out: the key of a shape to add, of a new layer, of a move one layer up. */
  const EXTRA = [`insert.${BASIC_KINDS[0]}`, 'layer.addAbove', 'layer.addBelow', 'layer.sendUp']
  let above = ''

  beforeEach(() => {
    // A second layer, so that "Move to layer" has a neighbour that is one key away.
    const id = useDoc.getState().addLayer({ relativeTo: layer, where: 'above' })
    above = doc().layers.find((l) => l.id === id)!.name
    useUI.setState({ activeLayerId: layer })
    register(
      fake('build.edit', { keys: ['Shift+Q'], title: EDIT }),
      fake('scenario.fromHere', { keys: ['Shift+7'], title: SCENARIO }),
      ...ROLE_COMMANDS.map((id) => fake(id, { keys: id === 'build.role.call' ? ['Shift+6'] : undefined, on: false })),
      fake('build.by.agent', { keys: ['Shift+8'], on: true }),
      fake('build.addNext', { keys: ['Shift+6'], title: 'Add what usually comes next' }),
      fake('build.leaveOut', { keys: ['Shift+9'], title: 'Leave it out of runs', on: false }),
      fake('build.block', { keys: ['Shift+6'], title: 'Add a ready-made block' }),
      fake(EXTRA[0], { keys: ['R'] }),
      fake('layer.addAbove', { keys: ['L'] }),
      fake('layer.addBelow', { keys: ['Shift+L'] }),
      fake('layer.sendUp', { keys: ['Shift+]'] }),
    )
    setSingleKeysEnabled(false)
  })
  afterEach(() => {
    setSingleKeysEnabled(true)
    unregisterCommands(EXTRA)
  })

  /** Every entry that shows a key, the submenus opened out ("Add shape > Rounded box"), with the chord it shows. */
  function keys(items: MenuItem[], under = ''): Array<[string, string]> {
    return actions(items).flatMap((item): Array<[string, string]> => {
      const path = `${under}${item.label}`
      if (item.submenu) return keys(item.submenu, `${path} > `)
      return item.shortcut ? [[path, item.shortcut]] : []
    })
  }
  const shape = () => {
    ui().select({ nodeIds: [coder] })
    return buildContextMenu({ type: 'node', id: coder }, AT)
  }
  const connector = () => {
    ui().select({ edgeIds: [way] })
    return buildContextMenu({ type: 'edge', id: way }, AT)
  }
  const stage = () => {
    ui().select({ nodeIds: [], edgeIds: [] })
    return buildContextMenu({ type: 'empty' }, AT)
  }
  const everyKey = () => [...keys(shape()), ...keys(connector()), ...keys(stage())]
  const single = (list: Array<[string, string]>) => list.filter(([, chord]) => isSingleKey(chord))

  it.each(['build', ...OTHER_VIEWS] as const)('in %s no entry of a shape’s, a connector’s or the empty stage’s menu names a key that does nothing then', (factoryView) => {
    useUI.setState({ factoryView })
    const off = everyKey()
    expect(single(off)).toEqual([])
    // What there was to leave out: with the keys on, the same menus name them.
    setSingleKeysEnabled(true)
    const on = everyKey()
    const named = single(on).map(([path]) => path)
    expect(named).toEqual(
      expect.arrayContaining([`${EXPLAIN_AND_PLAY} > ${SCENARIO}`, `${MORE} > Move to layer > ${above}`, 'style.reverse', 'style.cycleDash', 'style.cycleRouting', FIRST_SHAPE, 'Add layer above', 'Add layer below', 'Zoom to fit']),
    )
    if (factoryView === 'build') expect(named).toEqual(expect.arrayContaining(['This is > Call', `${EXPLAIN_AND_PLAY} > Done by > An agent`, `${EXPLAIN_AND_PLAY} > Leave it out of runs`, 'Add a ready-made block']))
    // The chords that work are shown with the keys off as with them on: nothing else went.
    expect(off).toEqual(on.filter(([, chord]) => !isSingleKey(chord)))
    expect(off).toEqual(expect.arrayContaining([['edit.text', 'Shift+Enter'], ['edit.options', 'Enter'], [`${MORE} > Cut`, 'Mod+X'], ['Delete', 'Backspace'], ['Paste', 'Mod+V'], ['Select all', 'Mod+A']]))
  })

  it('leaves the entry as it is but for its key: it can be chosen and runs its command', () => {
    const leave = entry(shape(), 'Leave it out of runs')
    expect(leave.shortcut).toBeUndefined()
    expect(leave.disabled).toBe(false)
    expect(leave.description).toBeUndefined()
    leave.onSelect?.()
    const scenario = entry(shape(), SCENARIO)
    expect(scenario.shortcut).toBeUndefined()
    expect(scenario.disabled).toBe(false)
    scenario.onSelect?.()
    entry(connector(), 'style.reverse').onSelect?.()
    expect(ran).toEqual(['build.leaveOut', 'scenario.fromHere', 'style.reverse'])
  })

  it('shows a command’s first chord that works: a later one where its first is a single key', () => {
    register(
      fake('build.leaveOut', { keys: ['Shift+9', 'Alt+Enter'], title: 'Leave it out of runs', on: false }),
      fake('style.reverse', { keys: ['Shift+X', 'Shift+Mod+R'] }),
      fake('view.fit', { keys: ['1', 'Shift+1', 'Mod+0'] }),
      fake('layer.sendUp', { keys: ['Shift+]', 'Mod+Alt+ArrowUp'] }),
      fake(EXTRA[0], { keys: ['R', 'Alt+R'] }),
    )
    expect(entry(shape(), 'Leave it out of runs').shortcut).toBe('Alt+Enter')
    expect(entry(connector(), 'style.reverse').shortcut).toBe('Shift+Mod+R')
    expect(entry(stage(), 'Zoom to fit').shortcut).toBe('Mod+0')
    expect(keys(shape())).toContainEqual([`${MORE} > Move to layer > ${above}`, 'Mod+Alt+ArrowUp'])
    expect(keys(stage())).toContainEqual([FIRST_SHAPE, 'Alt+R'])
    // With the keys on it is the command's first again, as the keyboard has it.
    setSingleKeysEnabled(true)
    expect(entry(shape(), 'Leave it out of runs').shortcut).toBe('Shift+9')
    expect(entry(connector(), 'style.reverse').shortcut).toBe('Shift+X')
    expect(entry(stage(), 'Zoom to fit').shortcut).toBe('1')
    expect(keys(shape())).toContainEqual([`${MORE} > Move to layer > ${above}`, 'Shift+]'])
    expect(keys(stage())).toContainEqual([FIRST_SHAPE, 'R'])
  })

  it('in Basic the keys are the commands’ first whatever the setting: that menu stays exactly as it was', () => {
    useUI.setState({ appMode: 'basic' })
    const off = [shown(shape()), shown(connector()), shown(stage())]
    expect(entry(connector(), 'style.reverse').shortcut).toBe('Shift+X')
    expect(entry(stage(), 'Zoom to fit').shortcut).toBe('1')
    expect(keys(shape())).toContainEqual([`${MORE} > Move to layer > ${above}`, 'Shift+]'])
    expect(keys(stage())).toContainEqual([FIRST_SHAPE, 'R'])
    setSingleKeysEnabled(true)
    expect([shown(shape()), shown(connector()), shown(stage())]).toEqual(off)
  })
})

describe('Basic', () => {
  it('has none of it, whatever is registered and whichever view was open last', () => {
    register(
      fake('build.edit', { keys: ['Shift+Q'] }),
      ...ROLE_COMMANDS.map((id) => fake(id, { on: true })),
      fake('build.by.agent', { on: true }),
      fake('build.addNext'),
      fake('build.leaveOut', { on: true }),
      fake('build.block'),
      fake('scenario.fromHere', { keys: ['Shift+7'] }),
    )
    for (const factoryView of ['build', ...OTHER_VIEWS] as const) {
      useUI.setState({ appMode: 'basic', factoryView })
      ui().select({ edgeIds: [way] })
      expect(outline(buildContextMenu({ type: 'edge', id: way }, AT))).toEqual(BASIC_CONNECTOR)
      ui().select({ nodeIds: [coder] })
      expect(outline(buildContextMenu({ type: 'node', id: coder }, AT))).toEqual(BASIC_SHAPE)
      expect(everyWord(buildContextMenu({ type: 'empty' }, AT))).not.toContain('build.block')
    }
    // Nothing of a factory was run or written on the way.
    expect(ran).toEqual([])
    expect(doc().edges[way].factory).toBeUndefined()
  })
})
