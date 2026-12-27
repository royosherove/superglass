// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GLOW_BOUNDS, HALO_GONE } from '../look/glow'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { flattenToRoot } from '../model/diagrams'
import { sheetShapeOf } from '../model/layerSheet'
import type { ArchDocument, ID, Layer } from '../model/types'
import { LIMITS, serializeDocument } from '../model/validate'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../remote/sync'
import { Stream } from '../remote/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { READ_AS_WRITTEN, readAgain } from '../testing/readAgain'
import { roomFor } from '../testing/time'
import { applyOps } from './ops'

/*
 * `updateLayer` with "sheetGlow": the glowing edge of the sheet of a layer, written by an operation. The drawing
 * is a mill of three floors (cellar, loom, attic) with a shape on each; the shape of the cellar holds a diagram
 * inside, the vault, with two floors of its own.
 */
function mill(): ArchDocument {
  const doc = createDocument('Mill')
  doc.layers = [createLayer('Cellar', 0, 'cellar'), createLayer('Loom', 1, 'loom'), createLayer('Attic', 2, 'attic')]
  doc.groundLayerId = 'cellar'
  doc.nodes = {}
  doc.layers.forEach((layer, at) => (doc.nodes[`sack${at}`] = createNode({ id: `sack${at}`, layerId: layer.id, x: at * 200, z: 0 })))
  doc.nodes.sack0.explodesTo = 'vault'
  doc.diagrams = { vault: { id: 'vault', name: 'Vault', layers: [createLayer('Crypt', 0, 'crypt'), createLayer('Niche', 1, 'niche')], groundLayerId: 'crypt', views: [], nodes: {}, edges: {} } }
  return doc
}

const layerOf = (doc: ArchDocument, id: ID): Layer => [...doc.layers, ...(doc.diagrams?.vault.layers ?? [])].find((layer) => layer.id === id) as Layer

/** The drawing after one `updateLayer` of that layer. */
function set(doc: ArchDocument, layer: string, fields: Record<string, unknown>): ArchDocument {
  return applyOps(doc, [{ op: 'updateLayer', layer, ...fields }]).doc
}

/** What an operation is refused with; the drawing is not changed by it. */
function refusal(doc: ArchDocument, op: Record<string, unknown>): string {
  const before = serializeDocument(doc)
  try {
    applyOps(doc, [op])
  } catch (error) {
    expect(serializeDocument(doc)).toBe(before)
    return (error as Error).message
  }
  return 'taken'
}

const TOO_FAINT = `ops[0] (updateLayer): "sheetGlow" is too faint to show: a glowing edge shows from over ${HALO_GONE}. Send a larger number, or 0 to take it off.`

describe('updateLayer with "sheetGlow"', () => {
  it.each([
    ['by the name of the layer, on the main diagram', { layer: 'Loom' }, 'loom'],
    ['by the id of the layer, on the main diagram', { layer: 'loom' }, 'loom'],
    ['by the name of the layer, on a diagram inside a shape', { layer: 'Niche', diagram: 'Vault' }, 'niche'],
    ['by the id of the layer, on a diagram inside a shape', { layer: 'niche', diagram: 'vault' }, 'niche'],
  ])('keeps 0.6 and 1 to the digit %s', (_how, target, id) => {
    for (const glow of [0.6, GLOW_BOUNDS.most]) {
      const after = applyOps(mill(), [{ op: 'updateLayer', ...target, sheetGlow: glow }]).doc
      expect(layerOf(after, id).sheetGlow).toBe(glow)
      expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
    }
  })

  it.each([0, null])('%s takes the glowing edge off and leaves no key', (off) => {
    const plain = set(mill(), 'Loom', { locked: false })
    const lit = set(plain, 'Loom', { sheetGlow: 0.6 })
    const after = set(lit, 'Loom', { sheetGlow: off })
    expect(layerOf(lit, 'loom').sheetGlow).toBe(0.6)
    expect('sheetGlow' in layerOf(after, 'loom')).toBe(false)
    expect(serializeDocument(after)).toBe(serializeDocument(plain))
  })

  it.each([
    ['a number over 1', 1.5, '"sheetGlow" must be between 0 and 1, not 1.5.'],
    ['a number under 0', -0.2, '"sheetGlow" must be between 0 and 1, not -0.2.'],
    ['a text that looks like a number', '0.5', '"sheetGlow" must be a number, not "0.5".'],
    ['true', true, '"sheetGlow" must be a number, not true.'],
    ['a list', [0.5], '"sheetGlow" must be a number, not'],
    ['an object', { glow: 0.5 }, '"sheetGlow" must be a number, not'],
    ['the name of what every object has', String.fromCodePoint(95, 95) + 'proto' + String.fromCodePoint(95, 95), '"sheetGlow" must be a number, not'],
  ])('refuses %s in the sentence of a number, and nothing changes', (_what, value, says) => {
    expect(refusal(mill(), { op: 'updateLayer', layer: 'Loom', sheetGlow: value })).toContain(`ops[0] (updateLayer): ${says}`)
  })

  it.each([5e-324, 0.001, HALO_GONE])('refuses %s, a number too small to show, in one fixed sentence that carries nothing of what was sent', (glow) => {
    expect(refusal(mill(), { op: 'updateLayer', layer: 'Loom', sheetGlow: glow })).toBe(TOO_FAINT)
  })

  it('a layer that glows keeps its number where the number sent is refused', () => {
    const lit = set(mill(), 'Loom', { sheetGlow: 0.6 })
    expect(refusal(lit, { op: 'updateLayer', layer: 'Loom', sheetGlow: HALO_GONE })).toBe(TOO_FAINT)
    expect(layerOf(lit, 'loom').sheetGlow).toBe(0.6)
  })

  it('a locked layer takes it, as it takes how solid its sheet is', () => {
    const doc = mill()
    layerOf(doc, 'loom').locked = true
    expect(layerOf(set(doc, 'Loom', { sheetGlow: 0.4 }), 'loom')).toMatchObject({ locked: true, sheetGlow: 0.4 })
  })

  it('goes beside every other look of the sheet and a move in one operation', () => {
    const before = mill()
    const after = set(before, 'Loom', { solid: 0.5, sheetShape: 'hexagon', sheet: null, moveBy: { x: 40 }, index: 2, sheetGlow: 0.6 })
    const loom = layerOf(after, 'loom')
    expect([after.layers.at(-1)?.id, loom.solid, sheetShapeOf(loom), loom.sheetGlow]).toEqual(['loom', 0.5, 'hexagon', 0.6])
    expect(after.nodes.sack1.position.x - before.nodes.sack1.position.x).toBe(40)
    const outline = set(after, 'Loom', { outlineOnly: true, sheetGlow: 1 })
    expect(layerOf(outline, 'loom')).toMatchObject({ outlineOnly: true, sheetGlow: 1 })
  })

  it('the file after the operation is read and written again to the letter, the word the last key of its layer', () => {
    const after = set(mill(), 'Loom', { sheetGlow: 0.6 })
    expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
    const written = JSON.parse(serializeDocument(after)) as { layers: object[] }
    expect(Object.keys(written.layers[1]).at(-1)).toBe('sheetGlow')
    expect(written.layers.map((layer) => 'sheetGlow' in layer)).toEqual([false, true, false])
  })

  it('addLayer does not take the word', () => {
    expect(refusal(mill(), { op: 'addLayer', name: 'Vane', sheetGlow: 0.6 })).toContain('unknown field "sheetGlow"')
  })

  // Measured at 0.2 s for the batch and its two readings.
  it('as many layers as a drawing holds, by one batch: every one keeps its own number', () => {
    const doc = mill()
    doc.layers = Array.from({ length: LIMITS.layers }, (_none, at) => createLayer(`Floor ${at + 1}`, at, `floor${at}`))
    doc.groundLayerId = 'floor0'
    doc.nodes = {}
    const glows = doc.layers.map((_layer, at) => (at + 1) / LIMITS.layers)
    const after = applyOps(doc, doc.layers.map((layer, at) => ({ op: 'updateLayer', layer: layer.id, sheetGlow: glows[at] }))).doc
    expect(after.layers.map((layer) => layer.sheetGlow)).toEqual(glows)
    expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
  }, roomFor(2))
})

/** A stand-in for the server that holds the mill as "mill": an agent changes the file by a batch, and the page is told. */
function fakeServer(doc: ArchDocument): { agentSends: (ops: readonly unknown[]) => void } {
  let held = doc
  let revision = 1
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  Stream.open = []
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (path === '/api/diagrams/mill' && method === 'GET') return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    if (path === '/api/diagrams/mill' && method === 'PUT') {
      held = JSON.parse(String(init?.body)) as ArchDocument
      revision += 1
      return answer({ revision })
    }
    if (path === '/api/diagrams/mill/ui') return answer({})
    return answer({ error: 'Not here.' }, 404)
  })
  return {
    agentSends: (ops) => {
      held = applyOps(held, ops).doc
      revision += 1
      for (const stream of Stream.open) stream.emit('change', { kind: 'updated', revision, by: 'mcp' })
    },
  }
}

describe('an agent\'s batch that gives every sheet a glowing edge, in the page', () => {
  const steps = (): number => useDoc.getState().past.length
  const shown = (): Array<number | undefined> => flattenToRoot(useDoc.getState().doc).layers.map((layer) => layer.sheetGlow)

  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one undo step: one Undo takes every glowing edge off again', async () => {
    const server = fakeServer(applyOps(createDocument('Mill'), ['Cellar', 'Loom', 'Attic'].map((name) => ({ op: 'addLayer', name }))).doc)
    expect(await openWorkspaceDiagram('mill')).toBe(true)
    const before = steps()
    server.agentSends(['Cellar', 'Loom', 'Attic'].map((layer) => ({ op: 'updateLayer', layer, sheetGlow: 0.6 })))
    await vi.advanceTimersByTimeAsync(2000)
    expect(shown()).toEqual([undefined, 0.6, 0.6, 0.6])
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(shown()).toEqual([undefined, undefined, undefined, undefined])
  })
})
