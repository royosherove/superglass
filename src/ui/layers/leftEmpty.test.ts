import { beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, node, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { leftEmptySentence } from '../../model/layersLeft'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { leftEmptyBy } from './leftEmpty'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The commands' sample: layers base (shapes a, b, c and a zone), mid (shape m) and top (empty), bottom to top. */
const layerIds = () => doc().layers.map((l) => l.id)
const store = () => useDoc.getState()
const layer = (id: string) => doc().layers.find((l) => l.id === id)!
const onBase = () => Object.values(doc().nodes).filter((n) => n.layerId === 'base').map((n) => n.id)
const MID_WENT = 'The layer “Mid” had nothing left on it and was removed. Undo brings it back.'

beforeEach(() => {
  resetApp()
})

describe('a layer whose last thing is taken off it goes by itself, as a step of its own', () => {
  it('goes when its last shape is deleted; one Undo brings it back empty, a second brings the shape back', () => {
    store().removeNodes(['m'])
    expect(layerIds()).toEqual(['base', 'top'])

    store().undo()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(node('m')).toBeUndefined()

    store().undo()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(node('m').layerId).toBe('mid')
  })

  it('goes the same two steps forward by Redo', () => {
    store().removeNodes(['m'])
    store().undo()
    store().undo()

    store().redo()
    expect(node('m')).toBeUndefined()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])

    store().redo()
    expect(layerIds()).toEqual(['base', 'top'])
    expect(store().future).toEqual([])
  })

  it('goes when its last shape is moved to another layer, and the layer in hand follows the shape', () => {
    ui().setActiveLayer('mid')
    store().moveNodesToLayer(['m'], 'top')
    expect(layerIds()).toEqual(['base', 'top'])
    expect(node('m').layerId).toBe('top')
    expect(ui().activeLayerId).toBe('top')
  })

  it('stays while another shape is left on it', () => {
    const [first] = onBase()
    store().removeNodes([first])
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(toasts()).toEqual([])
  })
})

describe('it is the loss of the last thing that deletes, never emptiness', () => {
  it('keeps a layer that was just added and not yet filled, whatever is edited meanwhile', () => {
    const added = store().addLayer({ name: 'New' })
    store().updateNode('a', { label: 'Renamed' })
    expect(layerIds()).toContain(added)
  })

  it('keeps the empty layer a drawing was opened with', () => {
    store().updateNode('a', { label: 'Renamed' })
    expect(layerIds()).toContain('top')
  })

  it('keeps a layer that Undo brought back empty until a shape has stood on it and left again', () => {
    store().removeNodes(['m'])
    store().undo()
    store().updateNode('a', { label: 'Renamed' })
    expect(layerIds()).toEqual(['base', 'mid', 'top'])

    const again = store().addNode({ layerId: 'mid', x: 0, z: 0, label: 'Again' })
    store().removeNodes([again])
    expect(layerIds()).toEqual(['base', 'top'])
  })

  it('says nothing of it when a person deletes a layer that was empty already', () => {
    store().removeNodes(['m'])
    store().undo()
    useUI.setState({ toasts: [] })
    store().removeLayer('mid')
    expect(layerIds()).toEqual(['base', 'top'])
    expect(toasts()).toEqual([])
  })

  it('says nothing when Undo and Redo walk past it', () => {
    store().removeNodes(['m'])
    useUI.setState({ toasts: [] })
    store().undo()
    store().undo()
    store().redo()
    store().redo()
    expect(toasts()).toEqual([])
  })
})

describe('the layers that never go', () => {
  it('keeps a locked layer and says why, once', () => {
    store().updateLayer('mid', { locked: true })
    store().removeNodes(['m'])
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(toasts()).toEqual([leftEmptySentence({ gone: [], locked: [layer('mid')] })])
  })

  it('keeps one layer when every layer loses its last thing at once: the ground layer', () => {
    store().removeLayer('top')
    store().removeNodes(Object.keys(doc().nodes))
    expect(layerIds()).toEqual(['base'])
  })
})

describe('a shape that is only on its way deletes nothing', () => {
  it('keeps the layer while the shape travels, and leaves everything as it was when it is brought back', () => {
    store().begin()
    store().moveNodesToLayer(['m'], 'top')
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    store().moveNodesToLayer(['m'], 'mid')
    store().commit()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(toasts()).toEqual([])
  })

  it('takes the layer when the shape has landed elsewhere, as a step of its own', () => {
    const steps = store().past.length
    store().begin()
    store().moveNodesToLayer(['m'], 'top')
    store().commit()
    expect(layerIds()).toEqual(['base', 'top'])
    expect(store().past.length).toBe(steps + 2)
    expect(toasts()).toEqual([MID_WENT])

    store().undo()
    expect(layerIds()).toEqual(['base', 'mid', 'top'])
    expect(node('m').layerId).toBe('top')
    store().undo()
    expect(node('m').layerId).toBe('mid')
  })
})

describe('what is said', () => {
  it('says the one quiet sentence when the layer goes', () => {
    store().removeNodes(['m'])
    expect(toasts()).toEqual([MID_WENT])
    expect(ui().toasts[0].tone).toBe('info')
  })

  it('says it once for several layers', () => {
    store().removeNodes(Object.keys(doc().nodes))
    expect(layerIds()).toEqual(['top'])
    expect(toasts()).toEqual(['The layers “Base” and “Mid” had nothing left on them and were removed. Undo brings them back.'])
  })
})

describe('a deed that says itself what it left empty', () => {
  it('is answered the layers it left empty, and the app’s own sentence is not said beside the deed’s; the next edit that empties a layer is said by the app again', () => {
    const left = leftEmptyBy(() => store().removeNodes(['m']))
    expect(left?.gone.map((one) => one.id)).toEqual(['mid'])
    expect(layerIds()).toEqual(['base', 'top'])
    expect(toasts()).toEqual([])

    store().undo()
    store().undo()
    store().removeNodes(['m'])
    expect(toasts()).toEqual([MID_WENT])
  })

  it('is answered null where the deed emptied no layer; and the layer in hand follows the things of a deed that says itself, as ever', () => {
    const [first] = onBase()
    expect(leftEmptyBy(() => store().removeNodes([first]))).toBeNull()

    ui().setActiveLayer('mid')
    expect(leftEmptyBy(() => store().moveNodesToLayer(['m'], 'top'))?.to).toBe('top')
    expect(ui().activeLayerId).toBe('top')
    expect(toasts()).toEqual([])
  })

  it('lets the app speak again after a deed that failed', () => {
    expect(() =>
      leftEmptyBy(() => {
        throw new Error('the deed failed')
      }),
    ).toThrow('the deed failed')
    store().removeNodes(['m'])
    expect(toasts()).toEqual([MID_WENT])
  })
})
