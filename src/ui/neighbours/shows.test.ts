// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { editCommands } from '../../commands/defs/edit'
import { layerCommands } from '../../commands/defs/layers'
import { splitDefs } from '../../commands/meta'
import { getCommand, registerCommands, shortcutLabel, unregisterCommands } from '../../commands/registry'
import { NOTHING_WORN } from '../../factory/story/looksAt'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { stackOf } from '../../model/testing/storeyStack'
import type { ArchDocument, ID } from '../../model/types'
import { pinCut } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { wearOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { outOfReach } from '../connectTo/outOfReach'
import { aboveCutMessage } from '../layers/layerMath'
import { planShowing, showShape } from './shows'
import type { ShowFacts } from './shows'

/** "LLM gateway" on "Models and tools", with nothing in its way. */
const SHOWN: ShowFacts = { name: 'LLM gateway', layer: 'Models and tools', aboveCut: null, eyeClosed: false, focus: false, leftOut: false, outOfSight: false, undo: 'Ctrl+Z', showAll: '“Show all layers” (Shift+A)' }

describe('what the door will do, worked out before anything changes', () => {
  it('opens the eye of a hidden layer and says which layer, for which shape, and the key that hides it again', () => {
    expect(planShowing({ ...SHOWN, eyeClosed: true })).toEqual({ shows: true, opensEye: true, joinsShown: false, says: 'The layer Models and tools is shown again, to show LLM gateway. Ctrl+Z hides it again.' })
  })

  it('says of a focus that it has ended: in the place of the undo, what brings back the rest', () => {
    const plan = planShowing({ ...SHOWN, eyeClosed: true, focus: true })
    expect(plan).toMatchObject({ shows: true, opensEye: true })
    expect(plan.says).toBe('The layer Models and tools is shown again, to show LLM gateway. “Show all layers” (Shift+A) brings back the rest.')
  })

  it('lets a shape that “show only” left out join what is shown', () => {
    expect(planShowing({ ...SHOWN, leftOut: true })).toEqual({ shows: true, opensEye: false, joinsShown: true, says: 'LLM gateway is shown again.' })
  })

  it('takes both steps for a closed eye and “show only”, with the eye’s one sentence', () => {
    expect(planShowing({ ...SHOWN, eyeClosed: true, leftOut: true })).toEqual({ shows: true, opensEye: true, joinsShown: true, says: 'The layer Models and tools is shown again, to show LLM gateway. Ctrl+Z hides it again.' })
  })

  it('changes nothing above “Show this layer and those beneath”, also where the eye is closed too: the Layers pane’s own sentence', () => {
    expect(planShowing({ ...SHOWN, aboveCut: 'The line', eyeClosed: true, leftOut: true })).toEqual({ shows: false, says: aboveCutMessage('Models and tools', 'The line') })
  })

  it('names the layer that stands beside the layer of the cut, by the words of the Layers pane', () => {
    const says = planShowing({ ...SHOWN, aboveCut: 'Yard', cutMates: ['Barn'] }).says
    expect(says).toBe(aboveCutMessage('Models and tools', 'Yard', ['Barn']))
    expect(says).toContain('only Yard with Barn on the same floor and the layers beneath them are')
  })

  it('changes nothing where no step shows the shape (its layer waits for the zoom, or lies under a solid layer), and says why', () => {
    const why = `${outOfReach('away', 'LLM gateway', 'Models and tools').why}.`
    expect(planShowing({ ...SHOWN, outOfSight: true, eyeClosed: true })).toEqual({ shows: false, says: why })
    expect(planShowing({ ...SHOWN, outOfSight: true })).toEqual({ shows: false, says: why })
  })

  it('names a layer that has no name as the shape’s own, and no key where undo has none', () => {
    expect(planShowing({ ...SHOWN, layer: '', eyeClosed: true, undo: undefined }).says).toBe('Its layer is shown again, to show LLM gateway.')
  })
})

/** Two layers: "Coding agent" on "The line", "LLM gateway" on "Models and tools" above it. */
function twoLayers(): ArchDocument {
  const doc = createDocument()
  doc.layers[0].name = 'The line'
  const tools = createLayer('Models and tools', 1, 'tools')
  doc.layers.push(tools)
  const box = (id: ID, label: string, layerId: ID) => (doc.nodes[id] = createNode({ id, layerId, kind: 'box', label, x: 0, z: 0 }))
  box('agent', 'Coding agent', doc.layers[0].id)
  box('gateway', 'LLM gateway', tools.id)
  return doc
}

const layer = (id: ID) => useDoc.getState().doc.layers.find((one) => one.id === id)!
const said = () => useUI.getState().toasts.map((toast) => toast.message)

describe('the door on the drawing', () => {
  const defs = splitDefs([...layerCommands(), ...editCommands()])
  beforeAll(() => registerCommands(defs))
  afterAll(() => unregisterCommands(defs.map((def) => def.id)))

  beforeEach(() => {
    useDoc.getState().setDocument(twoLayers())
    useUI.setState({ appMode: 'factory', toasts: [], shownNodeIds: null, shownBy: null, soloRestore: null, layerCutId: null, layerCutHeldId: null, selection: { nodeIds: [], edgeIds: [] } })
  })

  it('shows a hidden layer in one step that one undo takes back, and says so with the app’s own key', () => {
    useDoc.getState().updateLayer('tools', { visible: false })
    expect(showShape('gateway')).toBe(true)
    expect(layer('tools').visible).toBe(true)
    expect(said()).toEqual([`The layer Models and tools is shown again, to show LLM gateway. ${shortcutLabel('edit.undo')} hides it again.`])
    useDoc.getState().undo()
    expect(layer('tools').visible).toBe(false)
  })

  it('ends a focus as a click on an eye does, and names the command that brings back the rest by its own title and key', () => {
    useDoc.getState().updateLayer('tools', { visible: false })
    useUI.getState().setSoloRestore({ [layer('tools').id]: true })
    expect(showShape('gateway')).toBe(true)
    expect(useUI.getState().soloRestore).toBeNull()
    expect(said()).toEqual([`The layer Models and tools is shown again, to show LLM gateway. “${getCommand('layer.showAll')!.title}” (${shortcutLabel('layer.showAll')}) brings back the rest.`])
  })

  it('names the shape as the stage draws it at a step of a told story', () => {
    wearOnStage(new Map([['gateway', { label: 'Model router' }]]))
    useDoc.getState().updateLayer('tools', { visible: false })
    showShape('gateway')
    wearOnStage(NOTHING_WORN)
    expect(said()).toEqual([`The layer Models and tools is shown again, to show Model router. ${shortcutLabel('edit.undo')} hides it again.`])
  })

  it('lets a shape that “show only” left out join what is shown, and writes nothing into the drawing', () => {
    useUI.getState().showOnly(['agent'])
    const before = useDoc.getState().doc
    expect(showShape('gateway')).toBe(true)
    expect(useUI.getState().shownNodeIds).toEqual(['agent', 'gateway'])
    expect(useDoc.getState().doc).toBe(before)
    expect(said()).toEqual(['LLM gateway is shown again.'])
  })

  it('changes nothing for a shape above “Show this layer and those beneath”, though its eye is closed too', () => {
    useDoc.getState().updateLayer('tools', { visible: false })
    pinCut(useDoc.getState().doc.layers[0].id)
    const before = useDoc.getState().doc
    expect(showShape('gateway')).toBe(false)
    expect(useDoc.getState().doc).toBe(before)
    expect(said()).toEqual([aboveCutMessage('Models and tools', 'The line')])
  })

  it('says the layer beside the layer of the cut for a shape above the two', () => {
    useDoc.getState().setDocument(stackOf(['cellar', 'yard', 'barn+', 'loft'], [['loft', 40]]))
    pinCut('yard')
    expect(showShape('box0')).toBe(false)
    expect(said()).toEqual([aboveCutMessage('loft', 'yard', ['barn'])])
  })

  it('does nothing for a shape that is gone', () => {
    expect(showShape('nobody')).toBe(false)
    expect(said()).toEqual([])
  })
})
