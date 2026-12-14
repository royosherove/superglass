// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLayer, createNode } from '../model/defaults'
import { asDrawn, stageGapsOf } from '../model/stageGaps'
import { storeys } from '../model/testing/drawing'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useRemote } from './status'
import { disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { leavesOut, workspace } from './testkit'

/*
 * The room under layers of a diagram that is linked to a workspace file: what another hand writes into the file
 * comes onto the stage with the room of the stage, on every frame while shapes are on their way and where they
 * land, and nothing of the room is sent. The drawing is three layers (low, mid, top) with a box on each.
 */

const RAISED = { mid: 120, top: 40 }
const TEN_SECONDS = 10_000
const stage = (): ArchDocument => useDoc.getState().doc
const room = (doc: ArchDocument = stage()): Record<string, number> => ({ ...stageGapsOf(doc) })
const link = (): string => useRemote.getState().state
const tick = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

type Workspace = ReturnType<typeof workspace>

/** A tab linked to the drawing in a workspace, with room laid under two of its layers unless `raised` is false. */
async function linked(raised = true): Promise<{ server: Workspace; drawing: ArchDocument }> {
  const drawing = storeys()
  const server = workspace({ checkout: drawing })
  expect(await openWorkspaceDiagram('checkout')).toBe(true)
  if (raised) {
    useDoc.getState().setLayerGap('mid', RAISED.mid)
    useDoc.getState().setLayerGap('top', RAISED.top)
  }
  return { server, drawing }
}

/** The file as another hand leaves it with the box a moved to `x`. */
const moved = (held: ArchDocument, x: number): ArchDocument => ({ ...held, nodes: { ...held.nodes, a: { ...held.nodes.a, position: { x, z: 0 } } } })

/** Every document that a listener of the store is shown from here on. */
function watched(): ArchDocument[] {
  const shown: ArchDocument[] = []
  useDoc.subscribe((state) => shown.push(state.doc))
  return shown
}

/** What the tab then holds: the link, the unsaved mark, the saves that the workspace took. */
const held = (server: Workspace): unknown[] => [link(), useDoc.getState().dirty, server.written]

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  disconnectFromWorkspace()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('what another hand writes into the file, with room laid on the stage', () => {
  it('comes onto the stage with the room of now, and nothing is sent back', async () => {
    const { server, drawing } = await linked()
    const shown = watched()
    const file = { ...drawing, nodes: { ...drawing.nodes, added: createNode({ id: 'added', layerId: 'mid', kind: 'box', label: 'Added' }) } }
    server.change('checkout', file)
    await tick(100)
    expect(stage().nodes.added.label).toBe('Added')
    expect(shown.map((doc) => room(doc))).toEqual(shown.map(() => RAISED))
    expect(serializeDocument(stage())).toBe(serializeDocument(file))
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, []])
  })

  it('comes under an edit that is not sent yet with the room of now, and that edit is sent once', async () => {
    const { server, drawing } = await linked()
    useDoc.getState().renameDocument('Mine, not sent yet')
    server.change('checkout', { ...drawing, nodes: { ...drawing.nodes, added: createNode({ id: 'added', layerId: 'mid', kind: 'box', label: 'Added' }) } })
    await tick(100)
    expect([stage().name, stage().nodes.added.label]).toEqual(['Mine, not sent yet', 'Added'])
    expect(room()).toEqual(RAISED)
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, ['checkout']])
    expect(room()).toEqual(RAISED)
  })

  it('is held to the layers of the file: a layer that it removed, added or made the lowest has none', async () => {
    const { server, drawing } = await linked()
    const [low, mid, top] = drawing.layers
    const { c: _gone, ...rest } = drawing.nodes
    server.change('checkout', { ...drawing, layers: [low, mid], nodes: rest })
    await tick(100)
    expect(room()).toEqual({ mid: 120 })
    server.change('checkout', { ...drawing, layers: [low, mid, createLayer('Roof', 2, 'roof'), top] })
    await tick(100)
    expect(stage().layers.map((layer) => layer.id)).toEqual(['low', 'mid', 'roof', 'top'])
    expect(room()).toEqual({ mid: 120 })
    server.change('checkout', { ...drawing, layers: [mid, low, top] })
    await tick(100)
    expect(room()).toEqual({})
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, []])
  })

  it('moves shapes that travel with the room on every frame and lands them where the file has them; nothing is sent back', async () => {
    const { server, drawing } = await linked()
    const shown = watched()
    const file = moved(drawing, 900)
    server.change('checkout', file)
    await tick(100)
    const onTheWay = stage().nodes.a.position.x
    expect(onTheWay).toBeGreaterThan(0)
    expect(onTheWay).toBeLessThan(900)
    await tick(2000)
    expect(stage().nodes.a.position).toEqual({ x: 900, z: 0 })
    expect(shown.length).toBeGreaterThan(3)
    expect(shown.map((doc) => room(doc))).toEqual(shown.map(() => RAISED))
    expect(serializeDocument(stage())).toBe(serializeDocument(file))
    expect(useDoc.getState().past).toHaveLength(1)
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, []])
  })

  it('lands shapes at a key press with the room of now, as one step, and nothing is sent back', async () => {
    const { server, drawing } = await linked()
    server.change('checkout', moved(drawing, 900))
    await tick(100)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    expect(stage().nodes.a.position).toEqual({ x: 900, z: 0 })
    expect(room()).toEqual(RAISED)
    expect(useDoc.getState().past).toHaveLength(1)
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, []])
    useDoc.getState().undo()
    expect(stage().nodes.a.position.x).toBe(drawing.nodes.a.position.x)
    expect(room()).toEqual(RAISED)
  })

  it('lets room change while shapes are on their way: they land, the room of now stands, nothing is sent back', async () => {
    const { server, drawing } = await linked()
    server.change('checkout', moved(drawing, 900))
    await tick(100)
    useDoc.getState().setLayerGap('top', 60)
    await tick(100)
    useDoc.getState().lowerAllLayers()
    useDoc.getState().setLayerGap('mid', 30)
    await tick(2000)
    expect(stage().nodes.a.position).toEqual({ x: 900, z: 0 })
    expect(room()).toEqual({ mid: 30 })
    expect(useDoc.getState().past).toHaveLength(1)
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, []])
  })

  it('lands shapes under a drag that is held, which then ends with no step of its own', async () => {
    const { server, drawing } = await linked()
    server.change('checkout', moved(drawing, 900))
    await tick(100)
    useDoc.getState().begin()
    await tick(100)
    expect(stage().nodes.a.position).toEqual({ x: 900, z: 0 })
    useDoc.getState().commit()
    expect(useDoc.getState().past).toHaveLength(1)
    expect(room()).toEqual(RAISED)
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, []])
  })
})

describe('room that is laid or let down on a linked diagram', () => {
  it('leaves the link saying saved and asks the workspace nothing more', async () => {
    const { server } = await linked()
    const asked = [...server.asked]
    useDoc.getState().setLayerGap('mid', 300)
    useDoc.getState().lowerAllLayers()
    useDoc.getState().setLayerGap('top', 60)
    await tick(TEN_SECONDS)
    expect(server.asked).toEqual(asked)
    expect(held(server)).toEqual(['saved', false, []])
  })

  it('goes with no edit: an edit, its sending and Undo back to what the file holds read as they do with none laid', async () => {
    const walked: unknown[][] = []
    for (const raised of [false, true]) {
      const { server } = await linked(raised)
      const said: unknown[] = []
      useDoc.getState().renameDocument('Edited over room')
      said.push(link())
      await tick(TEN_SECONDS)
      said.push(held(server).join())
      expect(serializeDocument(server.holds('checkout') as ArchDocument)).toBe(serializeDocument(asDrawn(stage())))
      useDoc.getState().updateNode('a', { label: 'Not sent' })
      said.push(link())
      useDoc.getState().undo()
      await tick(TEN_SECONDS)
      said.push(link(), server.written.join(), room())
      walked.push(said)
      disconnectFromWorkspace()
    }
    expect(walked[0]).toEqual(['unsaved', 'saved,false,checkout', 'unsaved', 'saved', 'checkout', {}])
    expect(walked[1]).toEqual([...walked[0].slice(0, -1), RAISED])
  })
})

describe('an edit that is taken back to what the file holds', () => {
  it.each([false, true])('leaves no unsaved mark once the link has found nothing to send (room laid: %s)', async (raised) => {
    const { server } = await linked(raised)
    useDoc.getState().updateNode('a', { label: 'Not sent' })
    useDoc.getState().undo()
    await tick(TEN_SECONDS)
    expect(held(server)).toEqual(['saved', false, []])
  })
})

describe('after a save that the reader of the workspace repaired, while the look at the file that follows fails', () => {
  const LOOKS: Record<string, () => Promise<Response>> = {
    'gets no answer': () => Promise.reject(new TypeError('Failed to fetch')),
    'is answered with a 500': () => Promise.resolve(new Response(JSON.stringify({ error: 'Down.' }), { status: 500 })),
  }
  const ROADS: Record<string, () => void> = {
    'a name is typed and typed back': () => {
      useDoc.getState().renameDocument('Typed')
      useDoc.getState().renameDocument('Storeys')
    },
    'an edit is made and undone': () => {
      useDoc.getState().renameDocument('Typed')
      useDoc.getState().undo()
    },
    'Undo and Redo are pressed with nothing typed': () => {
      useDoc.getState().undo()
      useDoc.getState().redo()
    },
  }
  const shapes = (doc: ArchDocument | undefined): string[] => Object.keys(doc?.nodes ?? {})
  const CASES = Object.keys(LOOKS).flatMap((look) => Object.keys(ROADS).map((road) => [look, road]))

  it.each(CASES)('the unsaved mark stays while the file holds another drawing than the stage: the look %s, then %s', async (look, road) => {
    const { server } = await linked(false)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const ask = globalThis.fetch
    let looks = 0
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const looksAtTheFile = String(input) === '/api/diagrams/checkout' && (init?.method ?? 'GET') === 'GET'
      if (looksAtTheFile && looks++ === 0) return LOOKS[look]()
      return ask(input, init)
    })
    server.reader = leavesOut('Left out')
    useDoc.getState().updateNode('a', { label: 'Left out' })
    await tick(1000)
    expect([server.written, looks, shapes(server.holds('checkout'))]).toEqual([['checkout'], 1, ['b', 'c']])
    ROADS[road]()
    for (const wait of [2000, TEN_SECONDS, 60_000]) {
      await tick(wait)
      expect([shapes(stage()), shapes(server.holds('checkout')), useDoc.getState().dirty]).toEqual([['a', 'b', 'c'], ['b', 'c'], true])
    }
    expect(server.written).toEqual(['checkout'])
    vi.restoreAllMocks()
  })
})
