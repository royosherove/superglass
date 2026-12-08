import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerViewCommands } from '../../commands/defs/factory'
import { formatChord, getCommand, registerCommands, setSingleKeysEnabled, shortcutLabel } from '../../commands/registry'
import { createDocument, createEdge, createNode, DEFAULT_EDGE_STYLE } from '../../model/defaults'
import { edgeLookForRole } from '../../model/factory'
import type { ArchDocument, EdgeFactory, EdgeStyle, LinkRole } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { buildCommands } from '../../ui/factory/build/commands'
import { buildContextMenu } from './contextMenu'
import { actions, entry, everyRow } from './menuTestkit'

/**
 * The stage's context menu against the Build view's REAL commands, registered the way that view registers
 * them (`registerViewCommands('build', buildCommands())`), so that they run in Build and nowhere else.
 *
 * What it holds (docs/design/ai-factory-spec.md, 8.8 and 8.10): in Build a choice under "This is" is the
 * command `build.role.*` and nothing else; in Story, Simulate and Observe the same choice leaves the same
 * connector in the document, in as many undo steps, though the command cannot run there; and the ticks are
 * the same in all four. A file of its own: it imports a view's folder, and a Build file that is mid-edit
 * should fail here and not in contextMenu.factory.test.ts, which needs nothing of a view.
 */

const AT = { x: 400, y: 300 }
const VIEWS: readonly FactoryView[] = ['build', 'story', 'simulate', 'observe']
const OTHER_VIEWS: readonly FactoryView[] = ['story', 'simulate', 'observe']
const ROLES: ReadonlyArray<{ role: LinkRole; word: string }> = [
  { role: 'flow', word: 'Hand-off' },
  { role: 'call', word: 'Call' },
  { role: 'uses', word: 'Uses' },
  { role: 'link', word: 'Relation' },
]
const lookOf = (role: LinkRole): Partial<EdgeStyle> => ({ ...DEFAULT_EDGE_STYLE, ...edgeLookForRole(role) })

type Spec = { to: string; factory?: Partial<EdgeFactory>; style?: Partial<EdgeStyle>; label?: string }

/**
 * Every role the drawing can imply, a role that was chosen, fields of a hand-off and of a call, the look each
 * role is made with, looks a person changed, and labels that are and are not the word of an outcome.
 */
const CASES: Record<string, Spec> = {
  plain: { to: 'ci' },
  branch: { to: 'ci', factory: { on: 'failed', share: 0.25, carries: 'task' } },
  ask: { to: 'model' },
  askMany: { to: 'model', factory: { times: 8, parks: true, share: 0.5 }, style: lookOf('call') },
  held: { to: 'computer' },
  heldLook: { to: 'computer', style: lookOf('uses') },
  relation: { to: 'box', factory: { role: 'link' }, style: lookOf('link') },
  chosenFlow: { to: 'model', factory: { role: 'flow', on: 'passed' } },
  chosenCall: { to: 'ci', factory: { role: 'call', times: 3 }, style: lookOf('call') },
  ownLook: { to: 'ci', style: { dash: 'dashed', width: 6, arrowStart: 'arrow' } },
  ownColour: { to: 'model', style: { color: '#ff0000', opacity: 0.4 } },
  labelWord: { to: 'ci', factory: { on: 'failed', share: 0.25 }, label: 'failed' },
  labelOwn: { to: 'ci', factory: { on: 'failed' }, label: 'try again' },
  labelOnCall: { to: 'model', factory: { on: 'failed' }, label: 'failed' },
}

/** A trigger, a coding agent, a pipeline, a model, a computer and a plain box; a connector from the agent to each asked for. */
function drawing(): ArchDocument {
  const doc = createDocument('Connectors')
  const layerId = doc.layers[0].id
  const shapes: Array<[string, string | undefined]> = [
    ['trigger', 'chat-message'],
    ['coder', 'ephemeral-agent'],
    ['ci', 'ci-pipeline'],
    ['model', 'bedrock'],
    ['computer', 'computer'],
    ['box', undefined],
  ]
  shapes.forEach(([id, concept], column) => {
    doc.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
  })
  doc.edges.start = createEdge({ id: 'start', source: 'trigger', target: 'coder' })
  for (const [id, spec] of Object.entries(CASES)) {
    const edge = createEdge({ id, source: 'coder', target: spec.to, ...(spec.style ? { style: spec.style } : {}) })
    if (spec.factory) edge.factory = { ...spec.factory }
    if (spec.label !== undefined) edge.label = spec.label
    doc.edges[id] = edge
  }
  return doc
}
const DRAWING = drawing()
const CONNECTORS = ['start', ...Object.keys(CASES)]

/** Which of Build's commands ran, in order: each says so when the registry runs it. */
const ran: string[] = []

beforeAll(() => {
  // A view's commands wait for the app's own to be registered; this is the one the registration looks for.
  if (!getCommand('factory.view.build')) registerCommands([{ id: 'factory.view.build', title: 'Go to Build', group: 'Factory', run: () => undefined }])
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  registerViewCommands('build', buildCommands())
  for (const id of ['build.role.flow', 'build.role.call', 'build.role.uses', 'build.role.link', 'build.edit', 'build.leaveOut', 'build.by.agent', 'build.by.code', 'build.by.person']) {
    const cmd = getCommand(id)
    if (!cmd) throw new Error(`The Build view has no command ${id}: the specification's 8.8 names it`)
    const run = cmd.run
    cmd.run = () => {
      ran.push(id)
      return run()
    }
  }
})

/** The drawing as new, on the stage of that view, with these connectors selected. */
function open(view: FactoryView, edgeIds: readonly string[]): void {
  useDoc.getState().setDocument(structuredClone(DRAWING))
  useUI.setState({
    appMode: 'factory',
    factoryView: view,
    selection: { nodeIds: [], edgeIds: [...edgeIds] },
    activeLayerId: useDoc.getState().doc.layers[0].id,
    editing: null,
    toasts: [],
  })
  ran.length = 0
}

const thisIs = (id: string) => actions(entry(buildContextMenu({ type: 'edge', id }, AT), 'This is').submenu!)

/** What choosing a role from the menu of that view leaves: the connector, the undo steps it took, the commands that ran. */
function chosen(view: FactoryView, id: string, word: string) {
  open(view, [id])
  const before = useDoc.getState().past.length
  entry(thisIs(id), word).onSelect?.()
  return { edge: JSON.stringify(useDoc.getState().doc.edges[id]), steps: useDoc.getState().past.length - before, ran: [...ran] }
}

beforeEach(() => {
  ran.length = 0
})

describe('"This is" with the Build view’s own commands', () => {
  it('is those commands in Build: each of the four is there, can run, and has the four words', () => {
    open('build', ['plain'])
    const roles = thisIs('plain')
    expect(roles.map((i) => i.label)).toEqual(ROLES.map((one) => one.word))
    expect(roles.map((i) => i.id)).toEqual(ROLES.map((one) => `build.role.${one.role}`))
    expect(roles.map((i) => i.disabled)).toEqual([false, false, false, false])
    // The palette's titles are the commands' own, and are not what a submenu of four choices says.
    expect(getCommand('build.role.call')?.title).not.toBe('Call')
  })

  it('in Build a choice runs the command, and only the command writes', () => {
    for (const { role, word } of ROLES) {
      const left = chosen('build', 'plain', word)
      expect(left.ran, word).toEqual([`build.role.${role}`])
      expect(JSON.parse(left.edge).factory, word).toEqual({ role })
      expect(left.steps, word).toBe(1)
    }
  })

  it.each(OTHER_VIEWS)('in %s the commands cannot run, and the choice is written without them', (view) => {
    open(view, ['plain'])
    for (const { role } of ROLES) expect(getCommand(`build.role.${role}`)?.enabled?.(), role).toBe(false)
    const left = chosen(view, 'plain', 'Uses')
    expect(left.ran).toEqual([])
    expect(JSON.parse(left.edge).factory).toEqual({ role: 'uses' })
    expect(JSON.parse(left.edge).style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot' })
    expect(left.steps).toBe(1)
  })

  for (const id of CONNECTORS) {
    it(`leaves "${id}" the same in Story, Simulate and Observe as the command leaves it in Build, whichever is chosen`, () => {
      for (const { role, word } of ROLES) {
        const inBuild = chosen('build', id, word)
        // In Build the command did it, unless there was nothing to do: a role that is stored already.
        const stored = DRAWING.edges[id].factory?.role === role
        expect(inBuild.ran, `${id} to ${role}`).toEqual([`build.role.${role}`])
        expect(inBuild.steps, `${id} to ${role}`).toBe(stored ? 0 : 1)
        for (const view of OTHER_VIEWS) {
          const elsewhere = chosen(view, id, word)
          expect(elsewhere.ran, `${id} to ${role} in ${view}`).toEqual([])
          expect(elsewhere.edge, `${id} to ${role} in ${view}`).toBe(inBuild.edge)
          expect(elsewhere.steps, `${id} to ${role} in ${view}`).toBe(inBuild.steps)
        }
      }
    })
  }

  it('one undo takes the choice back, in every view', () => {
    for (const view of VIEWS) {
      const before = JSON.stringify(DRAWING.edges.branch)
      const left = chosen(view, 'branch', 'Call')
      expect(left.edge, view).not.toBe(before)
      useDoc.getState().undo()
      expect(JSON.stringify(useDoc.getState().doc.edges.branch), view).toBe(before)
    }
  })

  it('ticks the same role in all four views: the command’s own tick in Build, the one in force elsewhere', () => {
    const selections: string[][] = [...CONNECTORS.map((id) => [id]), ['plain', 'start'], ['plain', 'ask'], ['ask', 'askMany', 'chosenCall'], ['held', 'relation']]
    for (const selection of selections) {
      open('build', selection)
      const inBuild = thisIs(selection[0]).map((i) => i.checked)
      expect(inBuild.filter(Boolean).length, selection.join()).toBeLessThanOrEqual(1)
      for (const view of OTHER_VIEWS) {
        open(view, selection)
        expect(thisIs(selection[0]).map((i) => i.checked), `${selection.join()} in ${view}`).toEqual(inBuild)
      }
    }
    // Connectors of different roles: no tick. Of one role: that one.
    open('build', ['plain', 'ask'])
    expect(thisIs('plain').map((i) => i.checked)).toEqual([false, false, false, false])
    open('build', ['plain', 'start'])
    expect(thisIs('plain').map((i) => i.checked)).toEqual([true, false, false, false])
  })
})

describe('a shape’s menu with the Build view’s own commands', () => {
  const shapeMenu = (view: FactoryView, nodeIds: string[]) => {
    useDoc.getState().setDocument(structuredClone(DRAWING))
    useUI.setState({ appMode: 'factory', factoryView: view, selection: { nodeIds, edgeIds: [] }, activeLayerId: useDoc.getState().doc.layers[0].id, editing: null })
    ran.length = 0
    return () => buildContextMenu({ type: 'node', id: nodeIds[0] }, AT)
  }

  it('leads, in every view, with the rows of `edit.text` and `edit.options`: the way to the right bar is Build’s own command, Shift+Q, and no row', () => {
    for (const view of ['build', ...OTHER_VIEWS] as const) {
      const ids = everyRow(shapeMenu(view, ['coder'])()).map((item) => item.id)
      expect(ids.slice(0, 2), view).toEqual(['edit.text', 'edit.options'])
      expect(ids, view).not.toContain('build.edit')
    }
    expect(getCommand('build.edit')).toMatchObject({ title: 'Edit what it does in a run', keys: ['Shift+Q'] })
  })

  it('shows beside the view’s entry the key the registry itself names for the command, with single-character shortcuts on and off', () => {
    const menu = shapeMenu('build', ['coder'])
    const shownKey = (id: string): string | undefined => {
      const item = everyRow(menu()).find((i) => i.id === id)
      if (!item) throw new Error(`No entry for ${id}`)
      return item.shortcut ? formatChord(item.shortcut) : undefined
    }
    try {
      for (const on of [true, false]) {
        setSingleKeysEnabled(on)
        expect(shownKey('build.leaveOut'), `single keys ${on ? 'on' : 'off'}`).toBe(shortcutLabel('build.leaveOut'))
      }
    } finally {
      setSingleKeysEnabled(true)
    }
  })

  it('"Leave it out of runs" is the command’s title, and ticks and unticks through the command', () => {
    const menu = shapeMenu('build', ['coder'])
    const title = getCommand('build.leaveOut')!.title
    expect(title).toBe('Leave it out of runs')
    expect(entry(menu(), title).checked).toBe(false)
    entry(menu(), title).onSelect?.()
    expect(ran).toEqual(['build.leaveOut'])
    expect(useDoc.getState().doc.nodes.coder.factory?.role).toBe('none')
    expect(entry(menu(), title).checked).toBe(true)
    entry(menu(), title).onSelect?.()
    expect(entry(menu(), title).checked).toBe(false)
    expect(ran).toEqual(['build.leaveOut', 'build.leaveOut'])
  })

  it('"Done by" ticks who does the work and changes it through the commands', () => {
    const menu = shapeMenu('build', ['coder'])
    const doers = () => actions(entry(menu(), 'Done by').submenu!)
    expect(doers().map((i) => i.label)).toEqual(['An agent', 'Code', 'A person'])
    expect(doers().map((i) => i.checked)).toEqual([true, false, false])
    doers()[2].onSelect?.()
    expect(ran).toEqual(['build.by.person'])
    expect(doers().map((i) => i.checked)).toEqual([false, false, true])
  })

  it('greys "Done by" with the command’s reason at a shape that does no work', () => {
    // A chat message starts work: nobody works at it.
    const menu = shapeMenu('build', ['trigger'])
    const doneBy = entry(menu(), 'Done by')
    expect(doneBy.disabled).toBe(true)
    expect(doneBy.description).toBe('Select a shape that does work first')
  })
})
