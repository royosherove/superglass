import { beforeEach, describe, expect, it } from 'vitest'
import { shapesNamed } from '../../api/testing/large'
import { FILE_LIMITS } from '../../files/limits'
import { namedTableOf } from '../../files/tableTestkit'
import { fileWords } from '../../files/words'
import type { ID } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { previewNode } from '../../scene/interaction/create'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { baseOf, boxOfModel } from '../../solid/solid'
import type { OwnShape } from './bodies'
import { BRACKET, BRACKET_FORM } from './keptModelTestkit'
import { armOwnShape, placeOwnShape } from './place'

const DRAWING = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect data-role="body" x="10" y="40" width="80" height="55" fill="#2f9e44"/></svg>'
const HOUSE: OwnShape = {
  name: 'House',
  body: { artSvg: DRAWING },
  size: { width: 100, depth: 100, height: 22 },
  fill: '#2f9e44',
}

beforeEach(() => {
  useDoc.getState().newDocument('Shop')
  useUI.setState({ activeLayerId: useDoc.getState().doc.layers[0].id, tool: 'select', placing: null, toasts: [] })
})

describe('a shape of one\'s own, placed again', () => {
  it('is armed whole for the next press on the stage: its name, its body, its size and its fill', () => {
    armOwnShape(HOUSE)
    const { tool, placing } = useUI.getState()
    expect(tool).toBe('place')
    expect(placing?.own).toMatchObject({ label: 'House', artSvg: DRAWING, size: HOUSE.size, style: { fill: '#2f9e44' } })
    // What the press will drop, and what is drawn under the pointer meanwhile.
    expect(previewNode(placing!)).toMatchObject({ kind: 'art', label: 'House', size: HOUSE.size })
    expect(Object.keys(useDoc.getState().doc.nodes)).toEqual([])
  })

  it('is added at once by the keys\' road, with the same name, body and size', () => {
    const id = placeOwnShape(HOUSE, { x: 0, z: 0 })
    expect(useDoc.getState().doc.nodes[id ?? '']).toMatchObject({ kind: 'art', label: 'House', size: HOUSE.size })
    expect(useUI.getState().selection.nodeIds).toEqual([id])
  })

  it('is not added to a drawing that holds as many shapes as its file may: nothing is handed back and nothing is selected', () => {
    useDoc.getState().setDocument(shapesNamed(LIMITS.nodes, 'a'))
    useUI.setState({ activeLayerId: useDoc.getState().doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] } })

    expect(placeOwnShape(HOUSE, { x: 0, z: 0 })).toBeNull()

    expect(Object.keys(useDoc.getState().doc.nodes)).toHaveLength(LIMITS.nodes)
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })

  it('that names a file is not added where the drawing\'s table of files is full: the sentence names the file and says why, and nothing is laid', () => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    const before = useDoc.getState().doc
    const bell: OwnShape = { name: 'Bell icon', body: { file: { name: 'bell-icon.png', type: 'image/png', bytes: 120, hash: 'ab'.repeat(32) } }, size: { width: 64, depth: 64, height: 4 } }
    expect(placeOwnShape(bell)).toBeNull()
    expect(useDoc.getState().doc).toBe(before)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([fileWords.tableFullNamed('bell-icon.png')])
  })

  it('that holds its file\'s bytes inside is not added where they would be more than the drawing keeps inside itself, and is where the drawing keeps the same bytes already', () => {
    const inside = (megabytes: number, hash: string) => ({ name: 'part.bin', type: 'application/octet-stream' as const, bytes: megabytes * 1024 * 1024, hash, data: 'data:application/octet-stream;base64,' })
    const part = (megabytes: number, hash: string): OwnShape => ({ name: 'Part', body: { file: inside(megabytes, hash) }, size: { width: 64, depth: 64, height: 4 } })
    expect(placeOwnShape(part(12, 'ab'.repeat(32)))).not.toBeNull()
    const before = useDoc.getState().doc
    expect(placeOwnShape(part(6, 'cd'.repeat(32)))).toBeNull()
    expect(useDoc.getState().doc).toBe(before)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([fileWords.insideFullKept('part.bin')])
    expect(placeOwnShape(part(12, 'ab'.repeat(32)))).not.toBeNull()
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toEqual(['f1'])
  })

  it('that names a stored file is added at once with its entry, in one undo step, and is not armed: a press on the stage carries no entry', () => {
    const card = { name: 'bell-icon.png', type: 'image/png', bytes: 120, hash: 'ab'.repeat(32) } as const
    const bell: OwnShape = { name: 'Bell icon', body: { file: card }, size: { width: 64, depth: 64, height: 4 } }
    const steps = useDoc.getState().past.length
    expect(armOwnShape(bell)).toBe(false)
    expect(useUI.getState().placing).toBeNull()
    const { doc } = useDoc.getState()
    const [node] = Object.values(doc.nodes)
    expect(node).toMatchObject({ kind: 'image', label: 'Bell icon', size: bell.size })
    expect(doc.files?.[node.file ?? '']).toEqual(card)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    // The same file a second time is a second shape on the one entry.
    placeOwnShape(bell)
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toHaveLength(1)
    expect(Object.keys(useDoc.getState().doc.nodes)).toHaveLength(2)
  })
})

describe('a file added where the drawing\'s table of files is full and a card was deleted', () => {
  const INSIDE = 'data:image/png;base64,iVBORw0KGgo='
  const BEFORE_LAST = `f${FILE_LIMITS.entries - 1}`
  const LAST = `f${FILE_LIMITS.entries}`
  const AFTER = `f${FILE_LIMITS.entries + 1}`
  const card = (name: string, at: number): OwnShape => ({
    name,
    body: { file: { name: `${name}.png`, type: 'image/png', bytes: 8, hash: at.toString(16).padStart(64, 'a'), data: INSIDE } },
    size: { width: 64, depth: 64, height: 4 },
  })
  const table = () => useDoc.getState().doc.files ?? {}
  const shape = (id: ID | null) => useDoc.getState().doc.nodes[id ?? '']

  /** A table of so many entries: its last two are named by cards on the stage, whose bytes are inside, and the others inside the drawing. */
  function endsInTwoCards(entries: number): [first: ID, last: ID] {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(entries - 2)))
    const cards: [ID, ID] = [placeOwnShape(card('First', 1))!, placeOwnShape(card('Last', 2))!]
    useUI.setState({ toasts: [] })
    return cards
  }

  it('takes the room that the deleted card left, in one step: Undo once lays the entry that was let go back with its bytes, and Undo twice its card', () => {
    const [first] = endsInTwoCards(FILE_LIMITS.entries)
    useDoc.getState().removeNodes([first])
    const deleted = useDoc.getState().doc
    expect(shape(placeOwnShape(card('New', 3)))).toMatchObject({ file: AFTER })
    expect(table()[BEFORE_LAST]).toBeUndefined()
    expect(Object.keys(table())).toHaveLength(FILE_LIMITS.entries)

    useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(deleted)
    expect(table()[BEFORE_LAST]).toMatchObject({ name: 'First.png', data: INSIDE })

    useDoc.getState().undo()
    expect(shape(first)).toMatchObject({ file: BEFORE_LAST })
  })

  it('lets go of the entry that the table made last too: with both cards deleted both entries go, and the new file\'s id is higher than every id that the drawing gave', () => {
    const [first, last] = endsInTwoCards(FILE_LIMITS.entries)
    useDoc.getState().removeNodes([first, last])
    expect(shape(placeOwnShape(card('New', 3)))).toMatchObject({ file: AFTER })
    expect([table()[BEFORE_LAST], table()[LAST]]).toEqual([undefined, undefined])
  })

  it('gives each new file an id above every id that the drawing gave in this sitting, also after the newest entry was let go twice; after Undo an id is given again as before', () => {
    const [, last] = endsInTwoCards(FILE_LIMITS.entries)
    useDoc.getState().removeNodes([last])
    const added = placeOwnShape(card('New', 3))
    expect(shape(added)).toMatchObject({ file: AFTER })
    expect(table()[LAST]).toBeUndefined()

    useDoc.getState().removeNodes([added!])
    expect(shape(placeOwnShape(card('Another', 4)))).toMatchObject({ file: `f${FILE_LIMITS.entries + 2}` })
    expect(table()[AFTER]).toBeUndefined()

    useDoc.getState().undo()
    expect(shape(placeOwnShape(card('Third', 5)))).toMatchObject({ file: `f${FILE_LIMITS.entries + 2}` })
  })

  it('lets nothing go where the table has room: at one entry under the bound the deleted card\'s entry stays when a file is added', () => {
    const [first] = endsInTwoCards(FILE_LIMITS.entries - 1)
    useDoc.getState().removeNodes([first])
    expect(shape(placeOwnShape(card('New', 3)))).toMatchObject({ file: LAST })
    expect(table()[`f${FILE_LIMITS.entries - 2}`]).toMatchObject({ name: 'First.png', data: INSIDE })
    expect(Object.keys(table())).toHaveLength(FILE_LIMITS.entries)
  })

  /** Opens the diagram inside this shape; its first layer is the one that new shapes go to. */
  function enter(host: ID): void {
    useDoc.getState().enterDiagram(host)
    useUI.setState({ activeLayerId: useDoc.getState().doc.layers[0].id })
  }

  it('takes the room of a card that was deleted inside the open diagram while that diagram is still open, though the copy of it that the drawing keeps is as it was entered: one Undo lays the entry back with its bytes', () => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries - 1)))
    const host = placeOwnShape(HOUSE)!
    useDoc.getState().createSubDiagram(host)
    enter(host)
    const inner = placeOwnShape(card('Inner', 1))!
    useDoc.getState().exitDiagram()
    enter(host)
    useDoc.getState().removeNodes([inner])
    const deleted = useDoc.getState().doc
    expect(shape(placeOwnShape(card('New', 3)))).toMatchObject({ file: AFTER })
    expect(table()[LAST]).toBeUndefined()

    useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(deleted)
    expect(table()[LAST]).toMatchObject({ name: 'Inner.png', data: INSIDE })
  })
})

describe('a file whose bytes are kept inside, added where the drawing keeps all that it may and a card was deleted', () => {
  const MB = 1024 * 1024
  const INSIDE = 'data:application/octet-stream;base64,AAAA'
  const large = (name: string, at: number): OwnShape => ({
    name,
    body: { file: { name: `${name}.bin`, type: 'application/octet-stream', bytes: 10 * MB, hash: at.toString(16).padStart(64, 'b'), data: INSIDE } },
    size: { width: 64, depth: 64, height: 4 },
  })
  const table = () => useDoc.getState().doc.files ?? {}
  const shape = (id: ID | null) => useDoc.getState().doc.nodes[id ?? '']

  it('takes a file of 10 MB in the room of the deleted card of 10 MB, in one step: Undo once lays that entry back with its bytes', () => {
    const first = placeOwnShape(large('First', 1))!
    useDoc.getState().removeNodes([first])
    const deleted = useDoc.getState().doc
    expect(shape(placeOwnShape(large('Second', 2)))).toMatchObject({ file: 'f2' })
    expect(table()).toEqual({ f2: { name: 'Second.bin', type: 'application/octet-stream', bytes: 10 * MB, hash: (2).toString(16).padStart(64, 'b'), data: INSIDE } })

    useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(deleted)
    expect(table().f1).toMatchObject({ name: 'First.bin', bytes: 10 * MB, data: INSIDE })
  })

  it('refuses it with the sentence of the bound where the card of 10 MB still stands', () => {
    placeOwnShape(large('First', 1))
    useUI.setState({ toasts: [] })
    expect(placeOwnShape(large('Second', 2))).toBeNull()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([fileWords.insideFullKept('Second.bin')])
  })

  it('lets nothing go where the bytes fit: a file of 10 MB beside a deleted card of 2 MB keeps that card\'s entry', () => {
    const small: OwnShape = { ...large('Small', 3), body: { file: { name: 'Small.bin', type: 'application/octet-stream', bytes: 2 * MB, hash: 'cc'.repeat(32), data: INSIDE } } }
    useDoc.getState().removeNodes([placeOwnShape(small)!])
    expect(shape(placeOwnShape(large('Second', 2)))).toMatchObject({ file: 'f2' })
    expect(Object.keys(table())).toEqual(['f1', 'f2'])
  })
})

describe('a kept 3D model, placed again', () => {
  const nodes = () => Object.values(useDoc.getState().doc.nodes)

  it('stands as an artwork shape with its name, its size and its fill that names its entry, selected, in 1 undo step, and is not armed', () => {
    const steps = useDoc.getState().past.length
    expect(armOwnShape({ ...BRACKET, body: { file: { ...BRACKET_FORM, preview: 'data:image/png;base64,AAAA' } } })).toBe(false)
    expect(useUI.getState().placing).toBeNull()
    const [node] = nodes()
    expect(node).toMatchObject({ kind: 'art', label: 'Bracket', size: BRACKET.size, style: { fill: BRACKET.fill } })
    // The entry is as a drop lays it: the small picture stays with the kept tile.
    expect(useDoc.getState().doc.files?.[node.file ?? '']).toEqual(BRACKET_FORM)
    expect(useUI.getState().selection.nodeIds).toEqual([node.id])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(nodes()).toEqual([])
    expect(useDoc.getState().doc.files).toBeUndefined()
  })

  it('placed twice is 2 shapes on 1 entry', () => {
    placeOwnShape(BRACKET)
    placeOwnShape(BRACKET, { x: 400, z: 0 })
    expect(nodes().map((node) => node.kind)).toEqual(['art', 'art'])
    expect(new Set(nodes().map((node) => node.file)).size).toBe(1)
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toHaveLength(1)
  })

  it('that was kept with no size stands on the base of its box', () => {
    placeOwnShape({ name: 'Bracket', body: BRACKET.body })
    expect(nodes()[0].size).toEqual(baseOf(boxOfModel(BRACKET_FORM.solid)))
    expect(nodes()[0].size).not.toEqual(BRACKET.size)
  })

  it('is not placed at a full table of files: the drawing is the same and the sentence is the file\'s', () => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    const full = useDoc.getState().doc
    expect(placeOwnShape(BRACKET)).toBeNull()
    expect(useDoc.getState().doc).toBe(full)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([fileWords.tableFullNamed(BRACKET_FORM.name)])
  })

  it('is not placed where its bytes inside are more than the drawing keeps inside itself: the drawing is the same and the sentence is the file\'s', () => {
    const inside = (megabytes: number, hash: string): OwnShape => ({
      ...BRACKET,
      body: { file: { ...BRACKET_FORM, bytes: megabytes * 1024 * 1024, hash, data: 'data:application/octet-stream;base64,' } },
    })
    expect(placeOwnShape(inside(12, 'ab'.repeat(32)))).not.toBeNull()
    const kept = useDoc.getState().doc
    expect(placeOwnShape(inside(6, 'cd'.repeat(32)))).toBeNull()
    expect(useDoc.getState().doc).toBe(kept)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([fileWords.insideFullKept(BRACKET_FORM.name)])
  })
})
