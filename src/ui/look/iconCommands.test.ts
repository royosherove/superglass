// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { contentOf, newSubDiagram } from '../../model/diagrams'
import type { ArchDocument, IconMode, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** "Icons in one colour" and "Icons as made" in the app's list of commands, for the selection and for the whole drawing: what they write, to which shapes, their tick, and what a greyed one says. */

const MONO = 'look.icons.mono'
const MADE = 'look.icons.made'
const MONO_ALL = 'look.icons.mono.all'
const MADE_ALL = 'look.icons.made.all'
const FOUR = [MONO, MONO_ALL, MADE, MADE_ALL]
const INSIDE = 'inner'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
/** How each of these shapes of the open diagram is drawn: undefined where its style has no key. */
const modes = (...ids: string[]): Array<IconMode | undefined> => ids.map((id) => doc().nodes[id].style.iconMode)
const keyed = (...ids: string[]): boolean[] => ids.map((id) => 'iconMode' in doc().nodes[id].style)
const inner = (): NodeItem => (doc().diagrams ?? {})[INSIDE].nodes.deep

/** A drawing of two icon tiles, one of them a maker's picture, and a box; and a diagram inside a shape that holds one more tile. */
function drawing(): ArchDocument {
  const made = createDocument()
  const layerId = made.layers[0].id
  made.nodes.tile = createNode({ id: 'tile', layerId, concept: 'database', theme: 'tiles' })
  made.nodes.lambda = createNode({ id: 'lambda', layerId, concept: 'aws-lambda', theme: 'tiles', x: 300 })
  made.nodes.box = createNode({ id: 'box', layerId, kind: 'roundedBox', x: 600 })
  const sub = newSubDiagram('Inside', INSIDE)
  sub.nodes.deep = createNode({ id: 'deep', layerId: sub.layers[0].id, concept: 'service', theme: 'tiles' })
  made.diagrams = { [INSIDE]: sub }
  return made
}

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp(drawing()))

describe('"Icons in one colour" and "Icons as made"', () => {
  it('are four rows of the group Style, in both interfaces, each with a line that says what it does and no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(FOUR.map((id) => [command(id)?.title, command(id)?.group, command(id)?.keys]), appMode).toEqual([
        ['Icons in one colour', 'Style', undefined],
        ['Icons in one colour, whole drawing', 'Style', undefined],
        ['Icons as made', 'Style', undefined],
        ['Icons as made, whole drawing', 'Style', undefined],
      ])
    }
    expect(FOUR.map(commandHint)).toEqual([
      'One ink for the sign; each tile keeps its own fill',
      'Every icon, in the diagrams inside shapes too',
      'The colours each picture was made in',
      'Every icon, in the diagrams inside shapes too',
    ])
  })

  it('the fixture\'s three tiles are pictures, and its box is none', () => {
    expect([doc().nodes.tile.kind, doc().nodes.lambda.kind, inner().kind, doc().nodes.box.kind]).toEqual(['art', 'art', 'art', 'roundedBox'])
  })

  it('"Icons in one colour" draws the selected icons so, a maker\'s picture too, keeps each fill, and leaves a box and the other diagrams as they are: one undo step', () => {
    select(['tile', 'lambda', 'box'])
    const fills = [doc().nodes.tile.style.fill, doc().nodes.lambda.style.fill]
    const before = steps()
    expect(runCommand(MONO)).toBe(true)
    expect(modes('tile', 'lambda')).toEqual(['mono', 'mono'])
    expect([doc().nodes.tile.style.fill, doc().nodes.lambda.style.fill]).toEqual(fills)
    expect(keyed('box')).toEqual([false])
    expect('iconMode' in inner().style).toBe(false)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(keyed('tile', 'lambda')).toEqual([false, false])
  })

  it('"Icons as made" takes it back and leaves no key, in one undo step', () => {
    select(['tile', 'lambda'])
    runCommand(MONO)
    const before = steps()
    expect(runCommand(MADE)).toBe(true)
    expect(keyed('tile', 'lambda')).toEqual([false, false])
    expect(steps()).toBe(before + 1)
  })

  it('each is ticked while every selected icon is drawn so, and a ticked one run again writes no undo step', () => {
    const ticked = () => [MONO, MADE].map((id) => command(id).checked?.())
    select(['tile', 'lambda', 'box'])
    expect(ticked()).toEqual([false, true])
    runCommand(MONO)
    expect(ticked()).toEqual([true, false])
    const before = steps()
    runCommand(MONO)
    expect(steps()).toBe(before)
    select(['tile'])
    runCommand(MADE)
    select(['tile', 'lambda'])
    expect(ticked()).toEqual([false, false])
  })

  it.each([
    [[], 'Select a shape first'],
    [['box'], 'Select a shape that is drawn as an icon first'],
  ])('with %j selected the two rows of the selection are greyed and say why, and nothing is written', (selected, why) => {
    select(selected)
    const before = steps()
    for (const id of [MONO, MADE]) {
      expect(isEnabled(command(id)), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(why)
      expect(runCommand(id), id).toBe(false)
    }
    expect(steps()).toBe(before)
  })

  it('", whole drawing" draws every icon of the drawing so, in a diagram inside a shape too, whatever is selected: one undo step, and back in one', () => {
    select(['box'])
    const before = steps()
    expect(runCommand(MONO_ALL)).toBe(true)
    expect(modes('tile', 'lambda')).toEqual(['mono', 'mono'])
    expect(inner().style.iconMode).toBe('mono')
    expect(keyed('box')).toEqual([false])
    expect(steps()).toBe(before + 1)
    // Run again it finds nothing to do, and writes no step.
    runCommand(MONO_ALL)
    expect(steps()).toBe(before + 1)
    expect(runCommand(MADE_ALL)).toBe(true)
    expect(keyed('tile', 'lambda')).toEqual([false, false])
    expect('iconMode' in inner().style).toBe(false)
    expect(steps()).toBe(before + 2)
  })

  it('", whole drawing" reaches the diagram under one that is open, and the open one', () => {
    const made = drawing()
    const open = (made.diagrams ?? {})[INSIDE]
    // The inner diagram on the stage, as the app keeps it while it is open: the root's own content waits in the trail.
    resetApp({ ...made, ...contentOf(open), openDiagramId: INSIDE, trail: [{ ...contentOf(made), diagramId: null, viaNodeId: 'tile' }] })
    expect(runCommand(MONO_ALL)).toBe(true)
    expect((doc().trail ?? [])[0].nodes.tile.style.iconMode).toBe('mono')
    expect(doc().nodes.deep.style.iconMode).toBe('mono')
  })

  it('in a drawing with no icon the two rows of the whole drawing are greyed and say why', () => {
    const plain = createDocument()
    plain.nodes.box = createNode({ id: 'box', layerId: plain.layers[0].id, kind: 'roundedBox' })
    resetApp(plain)
    const before = steps()
    for (const id of [MONO_ALL, MADE_ALL]) {
      expect(isEnabled(command(id)), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('This drawing has no shape that is drawn as an icon')
      expect(runCommand(id), id).toBe(false)
    }
    expect(steps()).toBe(before)
  })
})
