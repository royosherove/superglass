import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { commandHint } from '../../commands/meta'
import { getCommand } from '../../commands/registry'
import { exportDiagram } from '../../export'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { stackOf } from '../../model/testing/storeyStack'
import type { ArchDocument } from '../../model/types'
import { addBoxAt } from '../../scene/interaction/create'
import { setLayerCut, withoutCut } from '../../scene/layerDive'
import { ISO_AZIMUTH, ISO_POLAR } from '../../scene/stage/constants'
import { frameContent } from '../../scene/stage/rig/framing'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { MENUS } from '../chrome/menuSpec'
import { moveToLayer } from '../inspector/edits'
import { CUT_TITLE } from './layerMath'

/**
 * What follows the cut outside the folder's own files, each by one line that asks `scene/layerDive.ts`:
 * a fit, the formats an export draws from the document, the Layers menu of the menu
 * bar, Escape, and the two sentences that used to say "zoom in" of a layer the cut took away.
 */

const VIEWPORT = { width: 1280, height: 720 }

/** Three layers 300 apart, bottom → top: base, mid, top. The upper two reach much further out than the base. */
function stack(): ArchDocument {
  const doc = createDocument('Stack')
  doc.settings.layerSpacing = 300
  doc.layers[0].id = 'base'
  doc.layers[0].name = 'Base'
  doc.groundLayerId = 'base'
  doc.layers.push(createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top'))
  const put = (id: string, layerId: string, x: number, z: number) => {
    doc.nodes[id] = createNode({ id, kind: 'box', layerId, x, z, label: `Shape ${id}` })
  }
  put('b1', 'base', -200, -100)
  put('b2', 'base', 200, 100)
  put('m1', 'mid', -1500, -700)
  put('m2', 'mid', 1500, 700)
  put('t1', 'top', -2600, -1200)
  put('t2', 'top', 2600, 1200)
  return doc
}

/** The same document with the eyes of the given layers closed. */
function withEyesClosed(doc: ArchDocument, ids: readonly string[]): ArchDocument {
  return { ...doc, layers: doc.layers.map((l) => (ids.includes(l.id) ? { ...l, visible: false } : l)) }
}

const framing = (spatial: boolean) => {
  const out = frameContent('all', spatial ? ISO_AZIMUTH : 0, spatial ? ISO_POLAR : 0, VIEWPORT, { spatial, lens: spatial })
  if (!out) throw new Error('the stage has a size')
  return { scale: out.scale, target: out.target.toArray() }
}

beforeEach(() => {
  useDoc.getState().setDocument(stack())
  useUI.setState({
    activeLayerId: 'base',
    selection: { nodeIds: [], edgeIds: [] },
    showUI: true,
    exporting: false,
    shownNodeIds: null,
    layerCutId: null,
    layerCutHeldId: null,
    toasts: [],
  })
  setLayerCut(useDoc.getState().doc, null)
})

afterEach(() => setLayerCut(useDoc.getState().doc, null))

describe('a fit frames what the cut shows', () => {
  for (const spatial of [false, true]) {
    const view = spatial ? '3D' : 'the flat view'

    it(`${view}: with nothing cut the framing is to the number what it was`, () => {
      const plain = framing(spatial)
      // A cut at the top layer takes nothing away: the fit reads the very same document.
      setLayerCut(useDoc.getState().doc, 'top')
      expect(withoutCut(useDoc.getState().doc)).toBe(useDoc.getState().doc)
      expect(framing(spatial)).toEqual(plain)
    })

    it(`${view}: with a cut the framing is that of the same stack with the eyes above closed`, () => {
      const whole = framing(spatial)
      setLayerCut(useDoc.getState().doc, 'base')
      const cut = framing(spatial)
      setLayerCut(useDoc.getState().doc, null)
      useDoc.getState().setDocument(withEyesClosed(stack(), ['mid', 'top']))
      const closed = framing(spatial)
      expect(cut).toEqual(closed)
      // Closer than the whole stack: much closer in the flat view, where only the two shapes of the base are
      // framed; in 3D the sheet that is left is framed, and a sheet is as large as the whole diagram.
      expect(cut.scale).toBeGreaterThan(whole.scale * (spatial ? 1.1 : 1.5))
    })
  }
})

describe('the formats an export draws from the document follow the cut', () => {
  it('SVG: no shape of a layer above the cut, and the very file the closed eyes give', async () => {
    const svg = async () => (await exportDiagram('svg', { embedFont: false })).blob.text()
    const whole = await svg()
    for (const id of ['b1', 'm1', 't1']) expect(whole).toContain(`Shape ${id}`)

    setLayerCut(useDoc.getState().doc, 'mid')
    const cut = await svg()
    expect(cut).toContain('Shape b1')
    expect(cut).toContain('Shape m2')
    expect(cut).not.toContain('Shape t1')
    expect(cut).not.toContain('Shape t2')

    setLayerCut(useDoc.getState().doc, null)
    useDoc.getState().setDocument(withEyesClosed(stack(), ['top']))
    expect(cut).toBe(await svg())
  })

  it('JSON is the whole document: nothing of a cut is written into it', async () => {
    const before = await (await exportDiagram('json')).blob.text()
    setLayerCut(useDoc.getState().doc, 'base')
    const saved = await (await exportDiagram('json')).blob.text()
    expect(saved).toBe(before)
    expect((JSON.parse(saved) as ArchDocument).layers.map((l) => l.visible)).toEqual([true, true, true])
  })
})

describe('the Layers menu of the menu bar', () => {
  it('has "Show this layer and those beneath" right after the row that focuses on the layer', () => {
    const layers = MENUS.find((menu) => menu.id === 'layers')
    const rows = (layers?.entries ?? []).flatMap((entry) => (entry.type === 'command' ? [entry] : []))
    const at = rows.findIndex((row) => row.id === 'layer.cut')
    expect(at).toBeGreaterThan(0)
    expect(rows[at - 1].id).toBe('layer.solo')
    expect(rows[at + 1].id).toBe('layer.showAll')
    // The words the row has before its command is registered are the command's own title.
    expect(rows[at].fallback).toBe(CUT_TITLE)
    registerAllCommands()
    expect(getCommand('layer.cut')?.title).toBe(CUT_TITLE)
  })
})

describe('Escape is told in one place', () => {
  it('the Esc command says that it shows every layer, in the room its row has', () => {
    registerAllCommands()
    const command = getCommand('tool.cancel')
    expect(command?.keys).toEqual(['Escape'])
    expect(commandHint('tool.cancel')).toBe('Then shows everything, every layer, then leaves the diagram')
  })
})

describe('a layer the cut took away is not said to be waiting for the zoom', () => {
  const said = () => useUI.getState().toasts.map((t) => t.message)

  it('adding a shape to it is refused with what brings it back', () => {
    registerAllCommands()
    setLayerCut(useDoc.getState().doc, 'base')
    useUI.setState({ activeLayerId: 'top' })
    const count = Object.keys(useDoc.getState().doc.nodes).length
    expect(addBoxAt({ x: 0, z: 0 })).toBeNull()
    expect(Object.keys(useDoc.getState().doc.nodes).length).toBe(count)
    expect(said().at(-1)).toBe('Top is not showing: only Base and the layers beneath it are. Show all layers (Shift+A) to add shapes to it.')
    expect(said().join(' ')).not.toMatch(/zoom/i)
  })

  it('the refusal names the layer that stands beside the layer of the cut', () => {
    registerAllCommands()
    const doc = stackOf(['cellar', 'yard', 'barn+', 'loft'])
    useDoc.getState().setDocument(doc)
    setLayerCut(doc, 'barn')
    useUI.setState({ activeLayerId: 'loft' })
    expect(addBoxAt({ x: 0, z: 0 })).toBeNull()
    expect(said().at(-1)).toBe('loft is not showing: only barn with yard on the same floor and the layers beneath them are. Show all layers (Shift+A) to add shapes to it.')
  })

  it('shapes moved onto it are said to be on a layer that is not showing', () => {
    setLayerCut(useDoc.getState().doc, 'base')
    moveToLayer(['b1'], 'mid')
    expect(useDoc.getState().doc.nodes.b1.layerId).toBe('mid')
    expect(said().at(-1)).toBe('Moved 1 shape to “Mid”. That layer is not showing: “Show all layers” brings it back.')
  })

  it('with no cut both say what they said', () => {
    moveToLayer(['b1'], 'mid')
    expect(said().at(-1)).toBe('Moved 1 shape to “Mid”.')
    useUI.setState({ activeLayerId: 'top' })
    expect(addBoxAt({ x: 0, z: 0 })).not.toBeNull()
  })
})
