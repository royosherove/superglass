// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapesNamed } from '../api/testing/large'
import { parseArtwork, registerShapeTheme, serializeArtwork } from '../art'
import { artworkShapeFromFile } from '../art/importSvg'
import type { ArtworkOutcome } from '../art/importSvg'
import robot from '../art/testing/robot.svg?raw'
import { roomOf } from '../factory/advice/place'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { ABC_WITH_MARKS_THAT_GO, markOf, TEXT_THAT_STAYS } from '../model/testing/unseenMarks'
import type { EdgeItem } from '../model/types'
import { LIMITS } from '../model/validate'
import { duplicateOf } from '../docTabs/duplicate'
import { bridge, stagePoint } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { whileTheStoreRefuses } from '../store/testing/refuses'
import { useUI } from '../store/uiStore'
import {
  clearClipboard,
  copyFromMenu,
  copySelection,
  cutSelection,
  duplicateSelection,
  installClipboard,
  pasteFromMenu,
  pasteText,
  textFootprint,
} from './clipboard'
import { doc, edge, node, packRound, position, resetApp, select, toasts, ui } from './defs/testkit'
import { parseFragment } from './fragment'
import { addImageFromFile } from './images'
import { endTextSelection } from './textSelection'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/** The part of a DataTransfer the clipboard handlers use. */
class FakeTransfer {
  data = new Map<string, string>()
  files: File[] = []
  items: Array<{ kind: string; type: string; getAsFile: () => File | null }> = []
  setData(type: string, value: string) {
    this.data.set(type, value)
  }
  getData(type: string) {
    return this.data.get(type) ?? ''
  }
}

/** Fires a clipboard event the way the browser does for ⌘C / ⌘X / ⌘V. Returns the event and its data. */
function fire(type: 'copy' | 'cut' | 'paste', transfer = new FakeTransfer(), target: EventTarget = document.body) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: transfer })
  target.dispatchEvent(event)
  return { event, transfer }
}

function clipboardWith(text: string): FakeTransfer {
  const transfer = new FakeTransfer()
  transfer.setData('text/plain', text)
  return transfer
}

let uninstall = () => {}
beforeAll(() => {
  uninstall = installClipboard()
})
afterAll(() => uninstall())

/** What a file holds, read the way every environment can. */
function textOf(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

const SVG_SOURCE = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>\n'

beforeEach(() => {
  vi.mocked(addImageFromFile).mockClear()
  vi.mocked(artworkShapeFromFile).mockReset().mockResolvedValue({ id: 'artwork-node' })
  vi.mocked(stagePoint).mockReset().mockReturnValue(null)
  resetApp()
})

const undo = () => useDoc.getState().undo()
const newNodes = () => Object.values(doc().nodes).filter((n) => !['a', 'b', 'c', 'm'].includes(n.id))

/** Stands in for a mounted scene with the pointer over it, pointing at this place of the layer. */
function pointAt(x: number, z: number): void {
  // The stage is asked for a frame at every change of the document: the stand-in takes the asking.
  bridge.store = { getState: () => ({ invalidate: () => {} }) } as never
  bridge.camera = null
  bridge.pointer.overStage = true
  vi.mocked(stagePoint).mockReturnValue({ x, y: 0, z })
}

/** Where Duplicate lays the copies of these shapes in the drawing as it stands: laid, read and taken back. */
function whereDuplicateLays(ids: string[]): Array<{ x: number; z: number }> {
  select(ids)
  duplicateSelection()
  const places = ui().selection.nodeIds.map(position)
  undo()
  select(ids)
  return places
}

/** The new shapes that lie on a shape or on its name, or have one lying on theirs: by their ids. */
function piled(): string[] {
  const shapes = Object.values(doc().nodes).filter((shape) => shape.kind !== 'zone')
  const lieOnEachOther = (one: (typeof shapes)[number], other: (typeof shapes)[number]) => {
    const [a, b] = [roomOf(one), roomOf(other)]
    return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
  }
  return newNodes()
    .filter((copy) => copy.kind !== 'zone' && shapes.some((other) => other.id !== copy.id && lieOnEachOther(copy, other)))
    .map((copy) => copy.id)
}

describe('copy', () => {
  it('puts the selected shapes and the connectors between them on the clipboard as text', () => {
    select(['a', 'b'])
    const { event, transfer } = fire('copy')
    expect(event.defaultPrevented).toBe(true)
    const text = transfer.getData('text/plain')
    expect(JSON.parse(text)).toMatchObject({ superglass: 'fragment' })
    const fragment = parseFragment(text)!
    expect(fragment.nodes.map((n) => n.id)).toEqual(['a', 'b'])
    expect(fragment.edges.map((e) => e.id)).toEqual(['ab'])
    // Copying changes nothing in the document.
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('leaves the event alone when no shape is selected', () => {
    const { event, transfer } = fire('copy')
    expect(event.defaultPrevented).toBe(false)
    expect(transfer.data.size).toBe(0)
    select([], ['ab'])
    expect(fire('copy').event.defaultPrevented).toBe(false)
  })

  it('leaves the event alone while typing in a field or with a dialog open', () => {
    select(['a'])
    const input = document.createElement('input')
    document.body.appendChild(input)
    expect(fire('copy', new FakeTransfer(), input).event.defaultPrevented).toBe(false)
    input.remove()
    ui().openDialog('export')
    expect(fire('copy').event.defaultPrevented).toBe(false)
  })

  it('leaves text selected on the page to the browser, and copies the shapes again once that selection has ended', () => {
    select(['a', 'b'])
    const answer = document.createElement('p')
    answer.textContent = 'CI pipeline waits 12 min for a runner.'
    document.body.append(answer)
    const selection = window.getSelection() as Selection
    const selectAnswer = () => {
      const range = document.createRange()
      range.selectNodeContents(answer)
      selection.removeAllRanges()
      selection.addRange(range)
    }
    try {
      // A sentence of the agent's answer is selected: the browser copies it, and so it cuts it.
      selectAnswer()
      for (const type of ['copy', 'cut'] as const) {
        const { event, transfer } = fire(type)
        expect(event.defaultPrevented).toBe(false)
        expect(transfer.data.size).toBe(0)
      }
      expect(Object.keys(doc().nodes)).toContain('a')

      // The person went back to the stage (a press on it ends the selection of text): the shapes are copied.
      expect(endTextSelection()).toBe(true)
      const { event, transfer } = fire('copy')
      expect(event.defaultPrevented).toBe(true)
      expect(parseFragment(transfer.getData('text/plain'))!.nodes.map((n) => n.id)).toEqual(['a', 'b'])

      // White space alone is no text a person selected, here as for the hotkeys: the shapes are copied.
      answer.textContent = ' \n '
      selectAnswer()
      expect(fire('copy').event.defaultPrevented).toBe(true)
    } finally {
      selection.removeAllRanges()
      answer.remove()
    }
  })
})

describe('paste', () => {
  it('round-trips: what was copied comes back as new shapes with the same look, selected', () => {
    const byDuplicate = whereDuplicateLays(['a', 'b'])
    const { transfer } = fire('copy')
    const { event } = fire('paste', clipboardWith(transfer.getData('text/plain')))
    expect(event.defaultPrevented).toBe(true)

    const pasted = ui().selection.nodeIds
    expect(pasted).toHaveLength(2)
    expect(pasted).not.toContain('a')
    const [copyA, copyB] = pasted.map(node)
    expect(copyA).toMatchObject({ kind: 'roundedBox', label: 'Client', size: node('a').size, style: node('a').style })
    expect(copyB).toMatchObject({ kind: 'diamond', label: 'Route', size: node('b').size, style: node('b').style })
    // Beside the originals, as one block: where Duplicate lays the two.
    expect([copyA.position, copyB.position]).toEqual(byDuplicate)
    expect(piled()).toEqual([])
    // The connector between them came along, re-attached to the copies.
    const [edgeId] = ui().selection.edgeIds
    expect(edge(edgeId)).toMatchObject({
      source: { nodeId: copyA.id },
      target: { nodeId: copyB.id },
      routing: 'curved',
      style: edge('ab').style,
    })
    expect(Object.keys(doc().nodes)).toHaveLength(6)
    expect(Object.keys(doc().edges)).toHaveLength(3)
    // One undo step.
    undo()
    expect(Object.keys(doc().nodes)).toHaveLength(4)
  })

  it('goes onto the active layer', () => {
    select(['a'])
    const { transfer } = fire('copy')
    ui().setActiveLayer('top')
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    expect(node(ui().selection.nodeIds[0]).layerId).toBe('top')
  })

  it('lays nothing of a paste whose storeys need a layer that the drawing does not take', () => {
    select(['a', 'm'])
    const { transfer } = fire('copy')
    ui().setActiveLayer('top')

    const asked = whileTheStoreRefuses(() => fire('paste', clipboardWith(transfer.getData('text/plain'))))

    expect(asked).toBe(1)
    expect(toasts()).toEqual([])
  })

  it('keeps the storeys of shapes copied from several layers', () => {
    select(['a', 'm'])
    const { transfer } = fire('copy')
    ui().setActiveLayer('mid')
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    expect(ui().selection.nodeIds.map((id) => node(id).layerId)).toEqual(['mid', 'top'])
  })

  it.each([
    ['off the stage', () => {}],
    ['still on the shape that was copied', () => pointAt(30, -10)],
  ])('lays each further paste of the same thing on a free place of its own: ten pastes with the pointer %s', (_where, point) => {
    select(['a'])
    const text = fire('copy').transfer.getData('text/plain')
    point()
    for (let pastes = 0; pastes < 10; pastes++) fire('paste', clipboardWith(text))
    expect(newNodes()).toHaveLength(10)
    // None on the original, none on a copy before it, none on another shape or on a name.
    expect(piled()).toEqual([])
    expect(new Set(newNodes().map((copy) => `${copy.position.x} ${copy.position.z}`)).size).toBe(10)
  })

  it.each([[['a']], [['b']], [['c']], [['a', 'b']], [['a', 'b', 'c']]])('lays the copies of %j where Duplicate lays them: with the pointer off the stage, and with the pointer on a shape that was copied', (shapes) => {
    const byDuplicate = whereDuplicateLays(shapes)
    const text = fire('copy').transfer.getData('text/plain')
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).toEqual(byDuplicate)
    undo()
    // On the first of them, off its middle: the pointer asked for no place.
    pointAt(node(shapes[0]).position.x + 30, node(shapes[0]).position.z - 10)
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).toEqual(byDuplicate)
  })

  it('brings a shape that was cut back where it stood, and lays what was copied into an emptied drawing at its own places', () => {
    select(['c'])
    const cut = fire('cut').transfer.getData('text/plain')
    expect(node('c')).toBeUndefined()
    fire('paste', clipboardWith(cut))
    expect(ui().selection.nodeIds.map(position)).toEqual([{ x: 480, z: 0 }])
    select(['a', 'b'])
    const text = fire('copy').transfer.getData('text/plain')
    useDoc.getState().apply((draft) => {
      draft.nodes = {}
      draft.edges = {}
    })
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).toEqual([
      { x: 0, z: 0 },
      { x: 240, z: 0 },
    ])
  })

  it('lands under a pointer on an empty place, and on another shape too; a second paste at that place stands beside it', () => {
    select(['c'])
    const text = fire('copy').transfer.getData('text/plain')
    pointAt(1000, 500)
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).toEqual([{ x: 1000, z: 500 }])
    // The pointer has not moved: the next copy stands at the right of the first, 40 units from it, and not on it.
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).toEqual([{ x: 1000 + node('c').size.width + 40, z: 500 }])
    expect(piled()).toEqual([])
    // On the diamond, which it was not copied from: the copy lands on it, its middle under the pointer.
    pointAt(240, 0)
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).toEqual([{ x: 240, z: 0 }])
  })

  it('meets the drawing as it stands now: the copy of a shape that moved since it was copied stands beside it where it stands', () => {
    select(['c'])
    const text = fire('copy').transfer.getData('text/plain')
    useDoc.getState().updateNode('c', { position: { x: 480, z: 400 } })
    const byDuplicate = whereDuplicateLays(['c'])
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).toEqual(byDuplicate)
    // The place that it left is free: a shape cut from there and pasted comes back to it.
    expect(byDuplicate).not.toContainEqual({ x: 480, z: 0 })
  })

  it('is brought into view with the shapes it stands beside, the copies named first; under the pointer it is shown alone', () => {
    const camera = resetApp()
    bridge.store = { getState: () => ({ invalidate: () => {} }) } as never
    select(['a', 'b'])
    const text = fire('copy').transfer.getData('text/plain')
    camera.calls.length = 0
    fire('paste', clipboardWith(text))
    expect(camera.calls).toEqual([['fit', [...ui().selection.nodeIds, 'a', 'b'], { least: true }]])
    pointAt(1000, 500)
    bridge.camera = camera as never
    camera.calls.length = 0
    fire('paste', clipboardWith(text))
    expect(camera.calls).toEqual([['fit', ui().selection.nodeIds, { least: true }]])
  })

  it('keeps a copy in the zone of its original where that has room, and lays it past the zone’s edge where it has none', () => {
    useDoc.getState().updateNode('c', { position: { x: 480, z: 400 } })
    const room = roomOf(node('c'))
    const zoneRound = (width: number) =>
      useDoc.getState().apply((draft) => {
        const zone = createNode({ id: 'z', layerId: 'base', kind: 'zone', x: 480 + (width - 160) / 2, z: 400, label: '' })
        draft.nodes.z = { ...zone, size: { ...zone.size, width, depth: room.maxZ - room.minZ + 40 } }
      })
    const edge = () => node('z').position.x + node('z').size.width / 2
    select(['c'])
    const text = fire('copy').transfer.getData('text/plain')
    // A zone with room for a second cylinder at the right of the first.
    zoneRound(480)
    fire('paste', clipboardWith(text))
    const [inside] = ui().selection.nodeIds.map(node)
    expect(inside.position.z).toBe(400)
    expect(roomOf(inside).maxX).toBeLessThan(edge())
    undo()
    // A zone that holds the one cylinder and no more: the copy stands outside it, clear of its edge.
    zoneRound(160)
    fire('paste', clipboardWith(text))
    const [outside] = ui().selection.nodeIds.map(node)
    const edges = { minX: node('z').position.x - 80, maxX: edge(), minZ: 400 - node('z').size.depth / 2, maxZ: 400 + node('z').size.depth / 2 }
    const copy = roomOf(outside)
    expect(copy.minX >= edges.maxX + 8 || copy.maxX <= edges.minX - 8 || copy.minZ >= edges.maxZ + 8 || copy.maxZ <= edges.minZ - 8).toBe(true)
    expect(piled()).toEqual([])
  })

  it('sees what a Duplicate sees: in the 3D view of Basic a shape of the layer below is in the way of nothing', () => {
    useUI.setState({ appMode: 'basic', viewMode: '3d' })
    ui().setActiveLayer('mid')
    select(['m'])
    const text = fire('copy').transfer.getData('text/plain')
    fire('paste', clipboardWith(text))
    expect(node(ui().selection.nodeIds[0])).toMatchObject({ layerId: 'mid', position: { x: 200, z: 0 } })
  })

  it('meets its original from another layer in the flat view: pasted onto the top layer, the copy stands beside it', () => {
    const byDuplicate = whereDuplicateLays(['a'])
    const text = fire('copy').transfer.getData('text/plain')
    ui().setActiveLayer('top')
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(node)).toMatchObject([{ layerId: 'top', position: byDuplicate[0] }])
  })

  it('lays two copied shapes as one block where one of them was removed since: they keep their places to each other and lie on no shape', () => {
    select(['a', 'b'])
    const text = fire('copy').transfer.getData('text/plain')
    useDoc.getState().removeItems(['a'], [])
    fire('paste', clipboardWith(text))
    const [first, second] = ui().selection.nodeIds.map(position)
    expect({ x: second.x - first.x, z: second.z - first.z }).toEqual({ x: 240, z: 0 })
    expect(second).not.toEqual(position('b'))
    expect(piled()).toEqual([])
  })

  it('in a duplicated tab stands beside the shape that wears the id of its original, where Duplicate lays it there, and a second paste takes a free place of its own', () => {
    select(['c'])
    const text = fire('copy').transfer.getData('text/plain')
    useDoc.getState().setDocument(duplicateOf(doc(), []))
    const byDuplicate = whereDuplicateLays(['c'])
    fire('paste', clipboardWith(text))
    const first = ui().selection.nodeIds.map(position)
    expect(first).toEqual(byDuplicate)
    fire('paste', clipboardWith(text))
    expect(ui().selection.nodeIds.map(position)).not.toEqual(first)
    expect(piled()).toEqual([])
  })

  it('in the 3D view of Basic, pasted with another layer in hand, stands at the place of its original where that is free there, and beside the shape of that layer that has it', () => {
    useUI.setState({ appMode: 'basic', viewMode: '3d' })
    select(['c'])
    const store = fire('copy').transfer.getData('text/plain')
    ui().setActiveLayer('mid')
    fire('paste', clipboardWith(store))
    expect(node(ui().selection.nodeIds[0])).toMatchObject({ layerId: 'mid', position: position('c') })
    // The client of the base layer stands where the cache of the middle layer does.
    const byDuplicate = whereDuplicateLays(['m'])
    select(['a'])
    const client = fire('copy').transfer.getData('text/plain')
    fire('paste', clipboardWith(client))
    expect(ui().selection.nodeIds.map(node)).toMatchObject([{ layerId: 'mid', position: byDuplicate[0] }])
    expect(byDuplicate[0]).not.toEqual(position('m'))
  })

  it('centres the pasted shapes under the pointer when it is over the stage', () => {
    select(['a', 'b'])
    const text = fire('copy').transfer.getData('text/plain')
    pointAt(1003, 497)
    fire('paste', clipboardWith(text))
    // a and b span x from -80 to 315 and z from -55 to 55: their middle is (117.5, 0). The shift to the
    // pointer is snapped to the grid, so both stay on it: (880, 500).
    expect(ui().selection.nodeIds.map(position)).toEqual([
      { x: 880, z: 500 },
      { x: 1120, z: 500 },
    ])
  })

  it('unlocks the copies', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a'])
    fire('paste', clipboardWith(fire('copy').transfer.getData('text/plain')))
    expect(node(ui().selection.nodeIds[0]).locked).toBeUndefined()
  })

  it('accepts a fragment from elsewhere, repairing it', () => {
    fire('paste', clipboardWith('{"superglass":"fragment","nodes":[{"id":"x","kind":"hexagon","position":{"x":100,"z":40}}]}'))
    expect(newNodes()).toHaveLength(1)
    expect(newNodes()[0]).toMatchObject({ kind: 'hexagon', layerId: 'base', label: 'Gateway' })
  })

  it('lays no text shape on a drawing that holds as many shapes as its file may: nothing is selected', () => {
    resetApp(shapesNamed(LIMITS.nodes, 'a'))
    useUI.setState({ activeLayerId: doc().layers[0].id })

    const { event } = fire('paste', clipboardWith('Billing'))

    expect(event.defaultPrevented).toBe(true)
    expect(Object.keys(doc().nodes)).toHaveLength(LIMITS.nodes)
    expect(ui().selection.nodeIds).toEqual([])
  })

  it('turns plain text into a text shape', () => {
    const { event } = fire('paste', clipboardWith('  Billing\nservice  '))
    expect(event.defaultPrevented).toBe(true)
    const [text] = newNodes()
    expect(text).toMatchObject({ kind: 'text', label: 'Billing\nservice', layerId: 'base' })
    expect(ui().selection.nodeIds).toEqual([text.id])
  })

  it('does nothing for an empty clipboard', () => {
    expect(fire('paste', clipboardWith('   ')).event.defaultPrevented).toBe(false)
    expect(newNodes()).toEqual([])
  })

  it('adds a pasted picture as an image shape, even when text came with it', () => {
    const picture = new File(['x'], 'shot.png', { type: 'image/png' })
    const transfer = clipboardWith('https://example.com/shot.png')
    transfer.files = [picture]
    const { event } = fire('paste', transfer)
    expect(event.defaultPrevented).toBe(true)
    expect(addImageFromFile).toHaveBeenCalledWith(picture)
    expect(newNodes()).toEqual([])
  })

  it('finds a picture that only appears among the clipboard items', () => {
    const picture = new File(['x'], 'shot.png', { type: 'image/png' })
    const transfer = new FakeTransfer()
    transfer.items = [
      { kind: 'string', type: 'text/html', getAsFile: () => null },
      { kind: 'file', type: 'image/png', getAsFile: () => picture },
    ]
    fire('paste', transfer)
    expect(addImageFromFile).toHaveBeenCalledWith(picture)
  })

  it('prefers shapes over a picture when the clipboard holds both', () => {
    select(['a'])
    const transfer = clipboardWith(fire('copy').transfer.getData('text/plain'))
    transfer.files = [new File(['x'], 'shot.png', { type: 'image/png' })]
    fire('paste', transfer)
    expect(addImageFromFile).not.toHaveBeenCalled()
    expect(newNodes()).toHaveLength(1)
  })

  it('turns the source of an SVG picture into an artwork shape rather than a text shape', async () => {
    const { event } = fire('paste', clipboardWith(SVG_SOURCE))
    expect(event.defaultPrevented).toBe(true)
    expect(artworkShapeFromFile).toHaveBeenCalledTimes(1)
    const [file] = vi.mocked(artworkShapeFromFile).mock.calls[0]
    expect(file.type).toBe('image/svg+xml')
    expect(await textOf(file)).toBe(SVG_SOURCE)
    expect(newNodes()).toEqual([])
  })

  it('keeps text that only mentions an SVG as text', () => {
    fire('paste', clipboardWith('Icons go in an <svg viewBox="0 0 24 24"> element'))
    expect(artworkShapeFromFile).not.toHaveBeenCalled()
    expect(newNodes().map((n) => n.kind)).toEqual(['text'])
  })

  it('adds a pasted SVG file as an artwork shape', () => {
    const drawing = new File([SVG_SOURCE], 'logo.svg', { type: 'image/svg+xml' })
    const transfer = new FakeTransfer()
    transfer.files = [drawing]
    expect(fire('paste', transfer).event.defaultPrevented).toBe(true)
    expect(artworkShapeFromFile).toHaveBeenCalledWith(drawing)
    expect(addImageFromFile).not.toHaveBeenCalled()
  })

  it('knows an SVG file by its name when the system gave it no type', () => {
    const drawing = new File([SVG_SOURCE], 'Logo.SVG')
    const transfer = new FakeTransfer()
    transfer.files = [new File(['x'], 'notes.txt'), drawing]
    fire('paste', transfer)
    expect(artworkShapeFromFile).toHaveBeenCalledWith(drawing)
  })

  it('prefers the source of an SVG to a bitmap of the same picture', () => {
    const transfer = clipboardWith(SVG_SOURCE)
    transfer.files = [new File(['x'], 'logo.png', { type: 'image/png' })]
    fire('paste', transfer)
    expect(artworkShapeFromFile).toHaveBeenCalledTimes(1)
    expect(addImageFromFile).not.toHaveBeenCalled()
  })

  it('adds an SVG that has nothing to build a shape from as a flat picture, and says so', async () => {
    const failed = (outcome: ArtworkOutcome) => vi.mocked(artworkShapeFromFile).mockResolvedValue(outcome)
    const wrapped = new File([SVG_SOURCE], 'photo.svg', { type: 'image/svg+xml' })
    const transfer = new FakeTransfer()
    transfer.files = [wrapped]
    failed({ failure: 'empty', message: 'It has no shapes to build from.' })
    fire('paste', transfer)
    await vi.waitFor(() => expect(addImageFromFile).toHaveBeenCalledWith(wrapped))
    await vi.waitFor(() => expect(toasts()).toEqual(['“photo.svg” has no shapes to build from, so it was added as a flat picture.']))
    // The same goes for source that was pasted as text, and for a picture too big to read.
    failed({ failure: 'too-big', message: 'It is too big.' })
    fire('paste', clipboardWith(SVG_SOURCE))
    await vi.waitFor(() => expect(toasts().at(-1)).toBe('That SVG is too big to turn into a shape, so it was added as a flat picture.'))
    expect(addImageFromFile).toHaveBeenCalledTimes(2)
    expect(vi.mocked(addImageFromFile).mock.calls[1][0].type).toBe('image/svg+xml')
    // A file's name is a stranger's words: said on one line and cut; one that shows nothing gives way to "That SVG".
    failed({ failure: 'empty', message: 'It has no shapes to build from.' })
    transfer.files = [new File([SVG_SOURCE], `first\nsecond ${'a'.repeat(60)}.svg`, { type: 'image/svg+xml' })]
    fire('paste', transfer)
    await vi.waitFor(() => expect(toasts().at(-1)).toBe(`“first second ${'a'.repeat(26)}…” has no shapes to build from, so it was added as a flat picture.`))
    transfer.files = [new File([SVG_SOURCE], '\u202e \u200b', { type: 'image/svg+xml' })]
    fire('paste', transfer)
    await vi.waitFor(() => expect(toasts().at(-1)).toBe('That SVG has no shapes to build from, so it was added as a flat picture.'))
  })

  it('says why an SVG could not be added at all, once', async () => {
    vi.mocked(artworkShapeFromFile).mockResolvedValue({ failure: 'unreadable', message: 'That picture could not be read.' })
    fire('paste', clipboardWith(SVG_SOURCE))
    await vi.waitFor(() => expect(toasts()).toEqual(['That picture could not be read.']))
    expect(addImageFromFile).not.toHaveBeenCalled()
    // A layer that cannot take shapes was named by the importer: nothing is added to that.
    useUI.setState({ toasts: [] })
    vi.mocked(artworkShapeFromFile).mockResolvedValue({ failure: 'layer', message: '' })
    fire('paste', clipboardWith(SVG_SOURCE))
    await Promise.resolve()
    await Promise.resolve()
    expect(toasts()).toEqual([])
    expect(addImageFromFile).not.toHaveBeenCalled()
  })

  it('leaves the event alone while typing in a field', () => {
    const input = document.createElement('textarea')
    document.body.appendChild(input)
    const { event } = fire('paste', clipboardWith('hello'), input)
    expect(event.defaultPrevented).toBe(false)
    expect(newNodes()).toEqual([])
    input.remove()
  })

  it('refuses a hidden layer and says why', () => {
    useDoc.getState().updateLayer('base', { visible: false })
    fire('paste', clipboardWith('hello'))
    expect(newNodes()).toEqual([])
    expect(toasts()[0]).toMatch(/^Base is hidden/)
  })
})

describe('the size that a connector says for its text, by every way of copying', () => {
  /** The size that the connector `ab` says for its text. */
  const SAID = 40
  /** The size said by each connector that was not there before the copy. */
  const sizesOfCopies = () => Object.values(doc().edges).filter(({ id }) => id !== 'ab' && id !== 'bc').map((copy) => copy.style.fontSize)

  beforeEach(() => {
    useDoc.getState().updateEdge('ab', { style: { fontSize: SAID } })
    select(['a', 'b'])
  })

  it('Copy and Paste by their keys keep it: the text of the clipboard says it and Paste reads it', () => {
    const { transfer } = fire('copy')
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    expect(sizesOfCopies()).toEqual([SAID])
  })

  it('Paste from a menu keeps it where the browser gives the text of the clipboard and the app holds no copy', async () => {
    const text = copySelection()!
    clearClipboard()
    vi.stubGlobal('navigator', { clipboard: { readText: vi.fn(async () => text), writeText: vi.fn(async () => {}) } })
    try {
      await pasteFromMenu()
      expect(sizesOfCopies()).toEqual([SAID])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('Paste from a menu keeps it with the copy that the app holds', async () => {
    copyFromMenu()
    await pasteFromMenu()
    expect(sizesOfCopies()).toEqual([SAID])
  })

  it('Duplicate keeps it', () => {
    expect(duplicateSelection()).toBe(true)
    expect(sizesOfCopies()).toEqual([SAID])
  })
})

describe('cut', () => {
  it('copies, then removes the selection', () => {
    select(['a', 'b'])
    const { event, transfer } = fire('cut')
    expect(event.defaultPrevented).toBe(true)
    expect(Object.keys(doc().nodes).sort()).toEqual(['c', 'm'])
    expect(Object.keys(doc().edges)).toEqual([])
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    expect(newNodes().map((n) => n.label).sort()).toEqual(['Client', 'Route'])
    expect(Object.keys(doc().edges)).toHaveLength(1)
  })

  it('neither copies nor removes locked shapes', () => {
    useDoc.getState().updateNode('a', { locked: true })
    select(['a', 'b'])
    const text = cutSelection()!
    expect(parseFragment(text)!.nodes.map((n) => n.id)).toEqual(['b'])
    expect(node('a')).toBeDefined()
    expect(node('b')).toBeUndefined()
    select(['a'])
    expect(cutSelection()).toBeNull()
  })
})

describe('a shape connected to itself', () => {
  const loops = () => Object.values(doc().edges).filter((e) => e.source.nodeId === e.target.nodeId)
  const endsOf = (loop: EdgeItem) => [loop.source.nodeId, loop.target.nodeId]

  /** A loop on a shape, with a name, two bend points and a role said by hand. */
  function drawLoop(on: string): EdgeItem {
    const id = useDoc.getState().addEdge({ source: on, target: on, sourceSide: 'e', label: 'again', waypoints: [{ x: 150, z: -150 }, { x: -50, z: -150 }] })!
    useDoc.getState().updateEdge(id, { factory: { role: 'flow' } })
    return edge(id)
  }

  it('cut and paste bring the loop back with its shape: its label, its side, its bend points and its role', () => {
    const drawn = drawLoop('a')
    select(['a', 'b'])
    const { transfer } = fire('cut')
    expect(loops()).toEqual([])
    // The cut took the connector between the two shapes and the loop, and its paste puts both back.
    expect(parseFragment(transfer.getData('text/plain'))!.edges).toHaveLength(2)
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    expect(Object.keys(doc().edges)).toHaveLength(2)
    expect(loops()).toHaveLength(1)
    const [back] = loops()
    const shape = node(back.source.nodeId)
    expect(shape.label).toBe('Client')
    expect(endsOf(back)).toEqual([shape.id, shape.id])
    expect(back).toMatchObject({ label: 'again', source: { side: 'e' }, target: { side: 'auto' }, factory: { role: 'flow' } })
    // The bend points come as far from the shape as they were (the shape stood at 0, 0).
    expect(back.waypoints).toEqual(drawn.waypoints!.map((p) => ({ x: p.x + shape.position.x, z: p.z + shape.position.z })))
    expect(toasts()).toEqual([])
    undo()
    expect(Object.keys(doc().nodes).sort()).toEqual(['c', 'm'])
    expect(loops()).toEqual([])
  })

  it('a shape cut alone brings its loop back', () => {
    drawLoop('m')
    select(['m'])
    const { transfer } = fire('cut')
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    expect(loops().map((loop) => node(loop.source.nodeId).label)).toEqual(['Cache'])
  })

  it('a cut pasted into another drawing, where only its text arrives, brings the loop with its shape', () => {
    drawLoop('a')
    select(['a', 'b'])
    const text = fire('cut').transfer.getData('text/plain')
    resetApp(createDocument('Another drawing'))
    fire('paste', clipboardWith(text))
    expect(Object.values(doc().nodes).map((shape) => shape.label).sort()).toEqual(['Client', 'Route'])
    expect(Object.keys(doc().edges)).toHaveLength(2)
    expect(loops().map((loop) => [node(loop.source.nodeId).label, loop.label, loop.factory])).toEqual([['Client', 'again', { role: 'flow' }]])
  })

  it('copy and paste give the copy a loop of its own: it names the copy at both ends, and the first loop is as it was', () => {
    const drawn = drawLoop('a')
    select(['a'])
    const { transfer } = fire('copy')
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    const [copy] = newNodes()
    expect(loops()).toHaveLength(2)
    const own = loops().find((loop) => loop.id !== drawn.id)!
    expect(endsOf(own)).toEqual([copy.id, copy.id])
    expect(own).toMatchObject({ label: 'again', source: { side: 'e' }, factory: { role: 'flow' } })
    expect(edge(drawn.id)).toEqual(drawn)
    undo()
    expect(loops()).toEqual([drawn])
  })

  it('the paste by the key and the menu’s paste of a copy kept in memory bring the same: the shape with its loop', async () => {
    const pasted = () => ({ shapes: newNodes().length, loops: loops().length })
    drawLoop('a')
    select(['a'])
    const { transfer } = fire('copy')
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    const byKey = pasted()
    resetApp()
    drawLoop('a')
    select(['a'])
    // No clipboard is granted here, so the menu pastes the copy it kept.
    copyFromMenu()
    await pasteFromMenu()
    expect(pasted()).toEqual(byKey)
    expect(byKey).toEqual({ shapes: 1, loops: 2 })
  })

  it('Duplicate gives the copy a loop of its own, and one undo takes the copy and its loop back', () => {
    const drawn = drawLoop('a')
    select(['a'])
    expect(duplicateSelection()).toBe(true)
    const copyId = ui().selection.nodeIds[0]
    const own = loops().find((loop) => loop.id !== drawn.id)!
    expect(endsOf(own)).toEqual([copyId, copyId])
    expect(own).toMatchObject({ label: 'again', factory: { role: 'flow' } })
    undo()
    expect(node(copyId)).toBeUndefined()
    expect(loops()).toEqual([drawn])
  })
})

describe('duplicate', () => {
  /** Takes the cylinder out of the row of the three, to a row of its own. */
  const aloneInItsRow = () => useDoc.getState().updateNode('c', { position: { x: 480, z: 400 } })
  const copyOf = () => ui().selection.nodeIds[0]

  it('lays the copy under its original where the place at its right is taken, 40 units under it whatever the grid', () => {
    useDoc.getState().updateSettings({ gridSize: 8 })
    select(['a'])
    expect(duplicateSelection()).toBe(true)
    // The diamond has the place at the right of the box, which is 80 deep with its name on its face.
    expect(position(copyOf())).toEqual({ x: 0, z: 80 + 40 })
    select([])
    expect(duplicateSelection()).toBe(false)
  })

  it('lays the copy to the right of the last shape of a row, level with it, at the gap the row has', () => {
    select(['c'])
    expect(duplicateSelection()).toBe(true)
    // The cylinder stands 105 from the diamond, and is 120 wide.
    expect(position(copyOf())).toEqual({ x: 480 + 120 + 105, z: 0 })
  })

  it('stands 40 units from a shape that has no neighbour in its row, and again and again grows an even row', () => {
    aloneInItsRow()
    select(['c'])
    const copies = [1, 2, 3].map(() => {
      duplicateSelection()
      return position(copyOf())
    })
    expect(copies).toEqual([
      { x: 640, z: 400 },
      { x: 800, z: 400 },
      { x: 960, z: 400 },
    ])
  })

  it('lays several shapes as one block beside their own box, with the connector between them', () => {
    aloneInItsRow()
    select(['a', 'b'])
    duplicateSelection()
    // The box of the two is 395 wide, and nothing stands in its rows: 40 more.
    expect(ui().selection.nodeIds.map(position)).toEqual([
      { x: 435, z: 0 },
      { x: 675, z: 0 },
    ])
    expect(ui().selection.edgeIds).toHaveLength(1)
  })

  it('makes no connector to the copy of one shape', () => {
    const connectors = Object.keys(doc().edges).length
    select(['b'])
    duplicateSelection()
    expect(Object.keys(doc().edges)).toHaveLength(connectors)
  })

  it('keeps the name under the copy clear of the name under its original', () => {
    // A picture 60 wide whose name, written under it, is wider than itself.
    useDoc.getState().apply((draft) => {
      const picture = createNode({ id: 'pic', layerId: 'base', kind: 'image', x: 0, z: 400, label: 'A long name under a small picture' })
      draft.nodes.pic = { ...picture, size: { ...picture.size, width: 60 } }
    })
    select(['pic'])
    duplicateSelection()
    expect(position(copyOf()).z).toBe(400)
    expect(roomOf(node(copyOf())).minX - roomOf(node('pic')).maxX).toBeGreaterThanOrEqual(8)
  })

  it('takes a zone for a backdrop: the copy of a shape may stand on one, and the copy of a zone keeps clear of zones alone', () => {
    aloneInItsRow()
    useDoc.getState().updateNode('b', { position: { x: 1000, z: 400 } })
    useDoc.getState().apply((draft) => {
      draft.nodes.z = createNode({ id: 'z', layerId: 'base', kind: 'zone', x: 700, z: 400 })
    })
    const step = node('z').size.width + 40
    select(['c'])
    duplicateSelection()
    // The zone lies beside the cylinder, where its copy goes: it gives no spacing and is not in the way.
    expect(position(copyOf())).toEqual({ x: 640, z: 400 })
    // The cylinder, its middle on the zone's edge, and its copy stand on the zone and would go with it: both leave, so that the zone is copied alone.
    useDoc.getState().removeItems([copyOf(), 'c'], [])
    // The diamond stands in the zone's row and is not in the way of its copy; the first copy of the zone is in the way of the second, which stands under the zone.
    const copies = [1, 2].map(() => {
      select(['z'])
      duplicateSelection()
      return position(copyOf())
    })
    expect(copies).toEqual([
      { x: 700 + step, z: 400 },
      { x: 700, z: 400 + node('z').size.depth + 40 },
    ])
  })

  it('keeps the copy of a shape in its zone, clear of the zone’s title: the room inside a zone begins under it', () => {
    aloneInItsRow()
    const room = roomOf(node('c'))
    const deep = room.maxZ - room.minZ
    // 20 units round the cylinder, and over it 58 more than its copy takes: room for a copy 40 over it, were it not for the title.
    const top = room.minZ - deep - 58
    const bottom = room.maxZ + 20
    useDoc.getState().apply((draft) => {
      const zone = createNode({ id: 'z', layerId: 'base', kind: 'zone', x: 480, z: (top + bottom) / 2, label: 'Runtime' })
      draft.nodes.z = { ...zone, size: { ...zone.size, width: room.maxX - room.minX + 40, depth: bottom - top } }
    })
    select(['c'])
    duplicateSelection()
    // The title is written 12 units in from the zone's corner, one line of its type deep: the copy stands in the middle of what is left.
    const title = 12 + node('z').style.fontSize * 1.2
    expect(position(copyOf())).toEqual({ x: 480, z: 400 - deep - (58 - title) / 2 })
  })

  it('keeps the copy off a connector of the drawing where a side off it is free', () => {
    aloneInItsRow()
    // A shape far along the row of the cylinder, and a connector to it: the line runs through the place at the cylinder's right.
    useDoc.getState().apply((draft) => {
      draft.nodes.far = createNode({ id: 'far', layerId: 'base', x: 1200, z: 400, label: 'Far' })
      draft.edges.along = createEdge({ id: 'along', source: 'c', target: 'far' })
    })
    const room = roomOf(node('c'))
    select(['c'])
    duplicateSelection()
    expect(position(copyOf())).toEqual({ x: 480, z: 400 + (room.maxZ - room.minZ) + 40 })
  })

  it('stands at the nearest free place of its row, on no shape, in a drawing packed two deep all round, whatever the grid', () => {
    aloneInItsRow()
    // Cylinders two deep round the one, 8 units from it and from each other: no side and no corner has room for one more, and past each neighbour stands another.
    packRound('c', 2)
    useDoc.getState().updateNode('c', { label: '' })
    const { width } = node('c').size
    const lies = (id: string) => {
      const room = roomOf(node(id))
      return Object.values(doc().nodes).filter((other) => other.id !== id && room.minX < roomOf(other).maxX && room.maxX > roomOf(other).minX && room.minZ < roomOf(other).maxZ && room.maxZ > roomOf(other).minZ)
    }
    select(['c'])
    duplicateSelection()
    // Level with its original, 8 units past the second shape at its right: the end of its column is as near, and right comes first.
    expect(position(copyOf())).toEqual({ x: 480 + 3 * (width + 8), z: 400 })
    expect(lies(copyOf())).toEqual([])
    // The next copy stands past the second shape under it, to the unit on a grid of 8 too.
    useDoc.getState().updateSettings({ gridSize: 8 })
    select(['c'])
    duplicateSelection()
    expect(position(copyOf())).toEqual({ x: 480, z: 400 + 3 * (width + 8) })
    expect(lies(copyOf())).toEqual([])
  })

  it('is brought into view with its original: the least move that keeps both, the copy named first', () => {
    const camera = resetApp()
    // Stand in for a mounted scene.
    bridge.store = { getState: () => ({ invalidate: () => {} }) } as never
    select(['a'])
    camera.calls.length = 0
    duplicateSelection()
    expect(camera.calls).toEqual([['fit', [copyOf(), 'a'], { least: true }]])
    // A block: every copy, then every original.
    select(['a', 'b'])
    camera.calls.length = 0
    duplicateSelection()
    expect(camera.calls).toEqual([['fit', [...ui().selection.nodeIds, 'a', 'b'], { least: true }]])
  })

  it('sees the shapes a dropped shape sees: in the 3D view of Basic those of its own layer alone', () => {
    useUI.setState({ appMode: 'basic', viewMode: '3d' })
    select(['m'])
    duplicateSelection()
    // The diamond of the layer below stands there: it is not in the way of a shape of this layer.
    expect(node(copyOf())).toMatchObject({ layerId: 'mid', position: { x: 200, z: 0 } })
  })
})

describe('what was said of a shape and of a connector for a run of the AI factory', () => {
  /** A shape with a time of its own, one that takes no part, and a connector between them that was said to be a call. */
  function sayIt(): void {
    useDoc.getState().apply((draft) => {
      draft.nodes.a.factory = { takes: 120 }
      draft.nodes.b.factory = { role: 'none' }
      draft.edges.ab.factory = { role: 'call', times: 3 }
      draft.edges.ab.flow = { ...draft.edges.ab.flow, enabled: false }
    })
    select(['a', 'b'])
  }
  const copies = () => ({ nodes: ui().selection.nodeIds.map(node), edges: ui().selection.edgeIds.map(edge) })

  it('is kept by copy and paste, as duplicate keeps it', () => {
    sayIt()
    expect(duplicateSelection()).toBe(true)
    const duplicated = copies()
    expect(duplicated.nodes.map((n) => n.factory)).toEqual([{ takes: 120 }, { role: 'none' }])
    expect(duplicated.edges.map((e) => e.factory)).toEqual([{ role: 'call', times: 3 }])

    select(['a', 'b'])
    const { transfer } = fire('copy')
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    const pasted = copies()
    expect(pasted.nodes.map((n) => n.id)).not.toContain('a')
    expect(pasted.nodes.map((n) => n.factory)).toEqual([{ takes: 120 }, { role: 'none' }])
    expect(pasted.edges.map((e) => e.factory)).toEqual([{ role: 'call', times: 3 }])
    // With its look and its data flow, as before: the pasted connector is the call it was said to be.
    expect(pasted.edges[0].style).toEqual(edge('ab').style)
    expect(pasted.edges[0].flow).toMatchObject({ enabled: false })
    // The originals are untouched, and one undo takes the paste away.
    expect(node('a').factory).toEqual({ takes: 120 })
    undo()
    expect(Object.keys(doc().edges)).toHaveLength(3)
  })

  it('is kept by cut and paste', () => {
    sayIt()
    const { transfer } = fire('cut')
    expect(node('a')).toBeUndefined()
    fire('paste', clipboardWith(transfer.getData('text/plain')))
    const back = copies()
    expect(back.nodes.map((n) => n.factory)).toEqual([{ takes: 120 }, { role: 'none' }])
    expect(back.edges.map((e) => e.factory)).toEqual([{ role: 'call', times: 3 }])
  })
})

describe('shapes made of artwork', () => {
  /** The robot as the app stores a picture someone brought in. */
  const ROBOT = serializeArtwork(parseArtwork(robot).artwork!)

  beforeAll(() => {
    registerShapeTheme({ id: 'toys', name: 'Toys', description: '' }, { slack: robot })
  })

  /**
   * Draws the diagram in the Toys theme and adds, joined by a connector: Slack from the concept library (which
   * Toys draws as a robot) and a shape made of a picture of its own, recoloured and stretched.
   */
  beforeEach(() => {
    const store = useDoc.getState()
    store.setShapeTheme('toys')
    store.addNode({ id: 'slack', layerId: 'base', concept: 'slack', x: 0, z: 300 })
    store.addNode({ id: 'own', layerId: 'base', artSvg: ROBOT, label: 'Robot', x: 300, z: 300, size: { width: 144 }, style: { fill: '#ff6b63' } })
    store.addEdge({ id: 'so', source: 'slack', target: 'own' })
    expect(node('slack')).toMatchObject({ kind: 'art', art: 'toys/slack' })
    expect(node('own')).toMatchObject({ kind: 'art', artSvg: ROBOT })
  })

  /** The copies of Slack and of the robot must be made of what their originals are made of, and look the same. */
  function expectSameArtwork(ids: string[]): void {
    const [slack, own] = ids.map(node)
    expect(slack).toMatchObject({ kind: 'art', art: 'toys/slack', concept: 'slack', label: 'Slack', size: node('slack').size })
    expect(slack.style).toEqual(node('slack').style)
    expect('artSvg' in slack).toBe(false)
    expect(own).toMatchObject({ kind: 'art', artSvg: ROBOT, label: 'Robot', size: { width: 144, depth: 96, height: 24 } })
    expect(own.style.fill).toBe('#ff6b63')
    expect('art' in own).toBe(false)
    expect(ids).not.toContain('slack')
    expect(ids).not.toContain('own')
  }

  it('are duplicated with their artwork', () => {
    select(['slack', 'own'])
    expect(duplicateSelection()).toBe(true)
    expectSameArtwork(ui().selection.nodeIds)
    expect(ui().selection.edgeIds).toHaveLength(1)
  })

  it('are copied and pasted with their artwork', () => {
    select(['slack', 'own'])
    const text = fire('copy').transfer.getData('text/plain')
    expect(JSON.parse(text)).toMatchObject({ theme: 'toys' })
    fire('paste', clipboardWith(text))
    expectSameArtwork(ui().selection.nodeIds)
    expect(ui().selection.edgeIds).toHaveLength(1)
  })

  it('are cut and pasted back with their artwork', () => {
    select(['slack', 'own'])
    const text = fire('cut').transfer.getData('text/plain')
    expect(node('slack')).toBeUndefined()
    fire('paste', clipboardWith(text))
    const [slack, own] = ui().selection.nodeIds.map(node)
    expect(slack).toMatchObject({ kind: 'art', art: 'toys/slack', concept: 'slack' })
    expect(own).toMatchObject({ kind: 'art', artSvg: ROBOT })
  })

  it('are pasted from a menu with their artwork', async () => {
    select(['slack', 'own'])
    copyFromMenu()
    await pasteFromMenu()
    expectSameArtwork(ui().selection.nodeIds)
  })

  it('join the shape theme of the diagram they are pasted into', () => {
    select(['slack', 'own'])
    const text = fire('copy').transfer.getData('text/plain')
    useDoc.getState().setShapeTheme('classic')
    fire('paste', clipboardWith(text))
    const [slack, own] = ui().selection.nodeIds.map(node)
    // Slack is the box the classic theme draws; the picture of the shape's own belongs to no theme.
    expect(slack).toMatchObject({ kind: 'roundedBox', concept: 'slack', label: 'Slack' })
    expect('art' in slack).toBe(false)
    expect(own).toMatchObject({ kind: 'art', artSvg: ROBOT })
    // From then on they go with the diagram's theme like every other shape in it.
    useDoc.getState().setShapeTheme('toys')
    expect(node(slack.id)).toMatchObject({ kind: 'art', art: 'toys/slack' })
  })
})

describe('copy and paste from a menu', () => {
  it('pastes the copy kept in memory when the browser gives no clipboard access', async () => {
    const [byDuplicate] = whereDuplicateLays(['c'])
    copyFromMenu()
    await pasteFromMenu()
    expect(newNodes()).toHaveLength(1)
    expect(newNodes()[0]).toMatchObject({ kind: 'cylinder', label: 'Store', position: byDuplicate })
  })

  it('says what to do when there is nothing to paste', async () => {
    await pasteFromMenu()
    expect(newNodes()).toEqual([])
    expect(toasts()[0]).toMatch(/did not let this page read the clipboard/)
  })

  it('reads the system clipboard when it may', async () => {
    const readText = vi.fn(async () => 'From another app')
    vi.stubGlobal('navigator', { clipboard: { readText, writeText: vi.fn(async () => {}) } })
    try {
      await pasteFromMenu()
      expect(newNodes()[0]).toMatchObject({ kind: 'text', label: 'From another app' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('makes an artwork shape of SVG source on the system clipboard, and of an SVG picture there', async () => {
    const readText = vi.fn(async () => SVG_SOURCE)
    vi.stubGlobal('navigator', { clipboard: { readText, writeText: vi.fn(async () => {}) } })
    try {
      await pasteFromMenu()
      expect(artworkShapeFromFile).toHaveBeenCalledTimes(1)
      expect(await textOf(vi.mocked(artworkShapeFromFile).mock.calls[0][0])).toBe(SVG_SOURCE)
      expect(newNodes()).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
    const drawing = new Blob([SVG_SOURCE], { type: 'image/svg+xml' })
    const photo = new Blob(['x'], { type: 'image/png' })
    const item = (picture: Blob) => ({ types: [picture.type], getType: async () => picture })
    const read = vi.fn(async () => [item(drawing)])
    vi.stubGlobal('navigator', { clipboard: { read, readText: vi.fn(), writeText: vi.fn(async () => {}) } })
    try {
      await pasteFromMenu()
      expect(artworkShapeFromFile).toHaveBeenLastCalledWith(drawing)
      expect(addImageFromFile).not.toHaveBeenCalled()
      read.mockResolvedValue([item(photo)])
      await pasteFromMenu()
      expect(addImageFromFile).toHaveBeenLastCalledWith(photo)
      expect(artworkShapeFromFile).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('prefers its own copy when that never reached the system clipboard', async () => {
    const readText = vi.fn(async () => 'Stale text from before')
    vi.stubGlobal('navigator', { clipboard: { readText, writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } })
    try {
      select(['a'])
      copyFromMenu()
      await Promise.resolve()
      await pasteFromMenu()
      expect(readText).not.toHaveBeenCalled()
      expect(newNodes()[0]).toMatchObject({ kind: 'roundedBox', label: 'Client' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('trusts the system clipboard once its copy got there', async () => {
    const readText = vi.fn(async () => 'Newer text')
    vi.stubGlobal('navigator', { clipboard: { readText, writeText: vi.fn(async () => {}) } })
    try {
      select(['a'])
      copyFromMenu()
      await Promise.resolve()
      await Promise.resolve()
      await pasteFromMenu()
      expect(newNodes()[0]).toMatchObject({ kind: 'text', label: 'Newer text' })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('text selected on the page, and a paste that arrives later than the click or the key', () => {
  // The person pasted: what they paste is theirs to go on with, and the sentence they had selected
  // is let go, also when the paste comes after the clipboard was read or a picture was decoded.
  let answer: HTMLElement
  const selectedText = () => String(window.getSelection())

  beforeEach(() => {
    answer = document.createElement('p')
    answer.textContent = 'CI pipeline waits 12 min for a runner.'
    document.body.append(answer)
    const range = document.createRange()
    range.selectNodeContents(answer)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)
  })

  afterEach(() => {
    window.getSelection()?.removeAllRanges()
    answer.remove()
    vi.unstubAllGlobals()
  })

  it('a menu\'s Paste lets go of it when it pastes what the system clipboard holds', async () => {
    vi.stubGlobal('navigator', { clipboard: { readText: vi.fn(async () => 'From another app'), writeText: vi.fn(async () => {}) } })
    await pasteFromMenu()
    expect(newNodes()[0]).toMatchObject({ kind: 'text', label: 'From another app' })
    expect(selectedText()).toBe('')
  })

  it('a menu\'s Paste lets go of it when it pastes its own copy, the system clipboard being empty', async () => {
    vi.stubGlobal('navigator', { clipboard: { readText: vi.fn(async () => ''), writeText: vi.fn(async () => {}) } })
    select(['c'])
    copyFromMenu()
    await Promise.resolve()
    await Promise.resolve()
    expect(selectedText()).toBe(answer.textContent)
    await pasteFromMenu()
    expect(newNodes()).toHaveLength(1)
    expect(selectedText()).toBe('')
  })

  it('a menu\'s Paste with nothing to paste leaves it', async () => {
    await pasteFromMenu()
    expect(newNodes()).toEqual([])
    expect(toasts()[0]).toMatch(/did not let this page read the clipboard/)
    expect(selectedText()).toBe(answer.textContent)
  })

  it('a picture and the source of an SVG pasted with the keyboard let go of it, though the shape comes later', () => {
    const transfer = new FakeTransfer()
    transfer.files = [new File(['x'], 'shot.png', { type: 'image/png' })]
    expect(fire('paste', transfer).event.defaultPrevented).toBe(true)
    expect(addImageFromFile).toHaveBeenCalledTimes(1)
    expect(selectedText()).toBe('')

    const range = document.createRange()
    range.selectNodeContents(answer)
    window.getSelection()?.addRange(range)
    expect(selectedText()).toBe(answer.textContent)
    fire('paste', clipboardWith(SVG_SOURCE))
    expect(artworkShapeFromFile).toHaveBeenCalledTimes(1)
    expect(selectedText()).toBe('')
  })

  it('a paste into a field, and a paste of nothing, leave it', () => {
    const input = document.createElement('input')
    document.body.append(input)
    fire('paste', clipboardWith('typed elsewhere'), input)
    input.remove()
    fire('paste', clipboardWith('   '))
    expect(newNodes()).toEqual([])
    expect(selectedText()).toBe(answer.textContent)
  })
})

describe('text shapes', () => {
  it('sizes the shape to hold its text, within limits', () => {
    expect(textFootprint('Hi', 20)).toEqual({ width: 80, depth: 44 })
    const line = textFootprint('A fairly long line of pasted text', 20)
    expect(line.width).toBeGreaterThan(300)
    expect(line.depth).toBe(44)
    const paragraph = textFootprint('word '.repeat(60).trim(), 20)
    expect(paragraph.width).toBe(520)
    expect(paragraph.depth).toBeGreaterThan(150)
    expect(textFootprint('one\ntwo\nthree', 20).depth).toBeGreaterThan(90)
  })

  it('pastes fragments and text through the same door', () => {
    select(['a'])
    expect(pasteText(copySelection()!)).toBe(true)
    expect(pasteText('note')).toBe(true)
    expect(pasteText('   ')).toBe(false)
    expect(newNodes().map((n) => n.kind)).toEqual(['roundedBox', 'text'])
  })

  it('lays a pasted text without the marks that nobody sees, and a form feed between two words as a blank', () => {
    expect(pasteText(ABC_WITH_MARKS_THAT_GO)).toBe(true)
    expect(pasteText(`a${markOf(0x0c)}b`)).toBe(true)
    expect(newNodes().map((n) => n.label)).toEqual(['abc', 'a b'])
  })

  it('cuts a long pasted text before a character pair, never through it', () => {
    const start = 'x'.repeat(3999)
    expect(pasteText(`${start}${markOf(0x1f600)} and more`)).toBe(true)
    expect(newNodes().map((n) => n.label)).toEqual([start])
  })

  it('lays a text that a person wrote letter for letter, up to the 4,000 characters that a paste lays', () => {
    const full = `${'word\tword\n'.repeat(399)}word\tword.`
    expect(pasteText(TEXT_THAT_STAYS)).toBe(true)
    expect(pasteText(full)).toBe(true)
    expect(newNodes().map((n) => n.label)).toEqual([TEXT_THAT_STAYS, full])
    expect(toasts()).toEqual([])
  })
})
