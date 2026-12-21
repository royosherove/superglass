// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { contentOf, newSubDiagram } from '../../model/diagrams'
import type { ArchDocument, LabelMode, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LABEL_MODES } from '../inspector/options'
import { shapesWithOwnLabel } from './edits'
import { labelsSayWithOwn } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The four rows of the list of commands that say how the name of a shape is shown, whatever the drawing says: what they write, their tick, what a greyed one says, and the count of the shapes that keep a way of their own. */

const FACE = 'look.label.billboard'
const FLAT = 'look.label.flat'
const AS_DRAWING = 'look.label.drawing'
const ALL_AS_DRAWING = 'look.label.drawing.all'
const FOUR = [FACE, FLAT, AS_DRAWING, ALL_AS_DRAWING]
const PANTRY = 'pantry'
const CELLAR = 'cellar'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
const words = (...ids: string[]): Array<LabelMode | undefined> => ids.map((id) => doc().nodes[id].style.labelMode)
const keyed = (...ids: string[]): boolean[] => ids.map((id) => 'labelMode' in doc().nodes[id].style)
const kept = (node: NodeItem, labelMode: LabelMode): NodeItem => ({ ...node, style: { ...node.style, labelMode } })

/** A kitchen of three shapes and one connector, with a pantry and a cellar inside two of them: each inner diagram holds one shape. */
function kitchen(): ArchDocument {
  const made = createDocument()
  const layerId = made.layers[0].id
  made.nodes.oven = createNode({ id: 'oven', layerId, kind: 'roundedBox', label: 'Oven' })
  made.nodes.sink = createNode({ id: 'sink', layerId, kind: 'roundedBox', label: 'Sink', x: 300 })
  made.nodes.shelf = createNode({ id: 'shelf', layerId, kind: 'roundedBox', label: 'Shelf', x: 600 })
  made.edges.pipe = createEdge({ id: 'pipe', source: 'oven', target: 'sink' })
  const pantry = newSubDiagram('Pantry', PANTRY)
  pantry.nodes.jar = createNode({ id: 'jar', layerId: pantry.layers[0].id, kind: 'roundedBox', label: 'Jar' })
  const cellar = newSubDiagram('Cellar', CELLAR)
  cellar.nodes.cask = createNode({ id: 'cask', layerId: cellar.layers[0].id, kind: 'roundedBox', label: 'Cask' })
  made.nodes.oven.explodesTo = PANTRY
  made.nodes.sink.explodesTo = CELLAR
  made.diagrams = { [PANTRY]: pantry, [CELLAR]: cellar }
  return made
}

/**
 * The kitchen with its pantry open on the stage, as the app keeps it: the kitchen's own content waits in the
 * trail and the pantry's entry among the inner diagrams is out of date. One shape keeps a way of its own on the
 * stage (the jar), one under it (the shelf) and one inside another shape (the cask); the entry that is out of
 * date says the jar once more.
 */
function pantryOpenWithThreeKept(): ArchDocument {
  const made = kitchen()
  const pantry = (made.diagrams ?? {})[PANTRY]
  const cellar = (made.diagrams ?? {})[CELLAR]
  const jar = kept(pantry.nodes.jar, 'flat')
  return {
    ...made,
    ...contentOf(pantry),
    nodes: { jar },
    openDiagramId: PANTRY,
    trail: [{ ...contentOf(made), nodes: { ...made.nodes, shelf: kept(made.nodes.shelf, 'billboard') }, diagramId: null, viaNodeId: 'oven' }],
    diagrams: { [PANTRY]: { ...pantry, nodes: { jar } }, [CELLAR]: { ...cellar, nodes: { cask: kept(cellar.nodes.cask, 'flat') } } },
  }
}

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp(kitchen()))

describe('the four rows that say how the name of a shape is shown', () => {
  it('are four rows of the group Style, in both interfaces, each with a second line and no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(FOUR.map((id) => [command(id)?.title, command(id)?.group, command(id)?.keys]), appMode).toEqual([
        ['Label: Face the camera', 'Style', undefined],
        ['Label: Lie flat', 'Style', undefined],
        ['Label: As the drawing has it', 'Style', undefined],
        ['Labels: As the drawing has them, whole drawing', 'Style', undefined],
      ])
    }
    expect(FOUR.map(commandHint)).toEqual([
      'The name of each selected shape faces you, whatever “Labels” says',
      'The name of each selected shape lies on it, whatever “Labels” says',
      'Each selected shape follows the setting “Labels” again',
      'Every shape follows “Labels” again',
    ])
  })

  it('say the two choices in the words of the field Labels, to the letter', () => {
    const choice = (mode: LabelMode) => LABEL_MODES.find(({ value }) => value === mode)?.label
    expect([command(FACE).title, command(FLAT).title]).toEqual([`Label: ${choice('billboard')}`, `Label: ${choice('flat')}`])
  })

  it.each([
    [FACE, 'billboard'],
    [FLAT, 'flat'],
  ] as const)('%s writes its word on every selected shape and on no other, a connector beside them or not: one undo step', (id, word) => {
    select(['oven', 'sink'], ['pipe'])
    const before = steps()
    expect(runCommand(id)).toBe(true)
    expect(words('oven', 'sink')).toEqual([word, word])
    expect(keyed('shelf')).toEqual([false])
    expect('labelMode' in (doc().diagrams ?? {})[PANTRY].nodes.jar.style).toBe(false)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(keyed('oven', 'sink')).toEqual([false, false])
  })

  it('a word equal to the setting of the drawing is written and kept', () => {
    expect(doc().settings.labelMode).toBe('flat')
    select(['oven'])
    expect(runCommand(FLAT)).toBe(true)
    expect(words('oven')).toEqual(['flat'])
    runCommand('view.labels')
    expect([doc().settings.labelMode, ...words('oven')]).toEqual(['billboard', 'flat'])
  })

  it('"As the drawing has it" takes the word off the selected shapes and leaves no key, in one undo step', () => {
    select(['oven', 'sink'])
    runCommand(FACE)
    select(['oven'])
    const before = steps()
    expect(runCommand(AS_DRAWING)).toBe(true)
    expect(keyed('oven', 'sink')).toEqual([false, true])
    expect(steps()).toBe(before + 1)
  })

  it('each is ticked while every selected shape is so, and a ticked one run again writes no undo step', () => {
    const ticked = () => [FACE, FLAT, AS_DRAWING].map((id) => command(id).checked?.())
    select(['oven', 'sink'])
    expect(ticked()).toEqual([false, false, true])
    runCommand(FACE)
    expect(ticked()).toEqual([true, false, false])
    const before = steps()
    runCommand(FACE)
    expect(steps()).toBe(before)
    select(['oven'])
    runCommand(FLAT)
    select(['oven', 'sink'])
    expect(ticked()).toEqual([false, false, false])
    select(['shelf'])
    runCommand(AS_DRAWING)
    expect(steps()).toBe(before + 1)
  })

  it.each([
    ['nothing', [], []],
    ['a connector alone', [], ['pipe']],
  ])('with %s selected the three rows of the selection are greyed, say to select a shape first, and write nothing', (_what, nodeIds, edgeIds) => {
    select(nodeIds, edgeIds)
    const before = steps()
    for (const id of [FACE, FLAT, AS_DRAWING]) {
      expect(isEnabled(command(id)), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('Select a shape first')
      expect(command(id).checked?.(), id).toBe(false)
      expect(runCommand(id), id).toBe(false)
    }
    expect(steps()).toBe(before)
  })

  it('", whole drawing" takes the word off the stage, the diagram under it and a diagram inside a shape, whatever is selected: one undo step, and back in one', () => {
    resetApp(pantryOpenWithThreeKept())
    const everyWord = () => [doc().nodes.jar, (doc().trail ?? [])[0].nodes.shelf, (doc().diagrams ?? {})[CELLAR].nodes.cask].map((node) => node.style.labelMode)
    const before = steps()
    expect(runCommand(ALL_AS_DRAWING)).toBe(true)
    expect(everyWord()).toEqual([undefined, undefined, undefined])
    expect('labelMode' in doc().nodes.jar.style).toBe(false)
    expect(steps()).toBe(before + 1)
    expect(shapesWithOwnLabel(doc())).toBe(0)
    useDoc.getState().undo()
    expect(everyWord()).toEqual(['flat', 'billboard', 'flat'])
  })

  it('", whole drawing" is greyed with a sentence of its own while no shape keeps a word, and writes nothing', () => {
    const before = steps()
    expect(isEnabled(command(ALL_AS_DRAWING))).toBe(false)
    expect(commandUnavailable(ALL_AS_DRAWING)).toBe('Every shape follows “Labels” already')
    expect(runCommand(ALL_AS_DRAWING)).toBe(false)
    expect(steps()).toBe(before)
    select(['oven'])
    runCommand(FLAT)
    expect(isEnabled(command(ALL_AS_DRAWING))).toBe(true)
  })
})

describe('how many shapes keep a way of their own for their name', () => {
  it('is nought in a drawing where none does, one, and three with one inside a shape: a shape of the open diagram is said once', () => {
    expect(shapesWithOwnLabel(doc())).toBe(0)
    select(['oven'])
    runCommand(FACE)
    expect(shapesWithOwnLabel(doc())).toBe(1)
    expect(shapesWithOwnLabel(pantryOpenWithThreeKept())).toBe(3)
  })

  it('is said after a sentence of the setting, for one and for many, only while it is over nought: the sentence is as it was, to the letter, where it is nought', () => {
    const hint = 'Text lies on top of each shape, like print on a box.'
    const says = 'Now they lie flat on their shapes'
    expect([labelsSayWithOwn(hint, 0), labelsSayWithOwn(says, 0)]).toEqual([hint, says])
    expect(labelsSayWithOwn(hint, 1)).toBe('Text lies on top of each shape, like print on a box. 1 shape keeps its own.')
    expect(labelsSayWithOwn(says, 3)).toBe('Now they lie flat on their shapes; 3 shapes keep their own')
  })

  it('walks the shapes of a diagram once: asked again of a drawing that did not change it walks none, and after a change only the diagram that changed', () => {
    let walks = 0
    const counted = <T extends object>(nodes: T): T => new Proxy(nodes, { ownKeys: (target) => (walks++, Reflect.ownKeys(target)) })
    const made = pantryOpenWithThreeKept()
    const cellar = (made.diagrams ?? {})[CELLAR]
    const drawing: ArchDocument = {
      ...made,
      nodes: counted(made.nodes),
      trail: (made.trail ?? []).map((frame) => ({ ...frame, nodes: counted(frame.nodes) })),
      diagrams: { ...made.diagrams, [CELLAR]: { ...cellar, nodes: counted(cellar.nodes) } },
    }
    expect([shapesWithOwnLabel(drawing), walks]).toEqual([3, 3])
    expect([shapesWithOwnLabel(drawing), shapesWithOwnLabel({ ...drawing, name: 'Renamed' }), walks]).toEqual([3, 3, 3])
    expect([shapesWithOwnLabel({ ...drawing, nodes: counted({}) }), walks]).toEqual([2, 4])
  })
})
