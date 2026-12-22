// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { contentOf, subDiagramsOf } from '../model/diagrams'
import { homeLoopsOf } from '../model/homeLoop'
import { homeLoopsNotCopiedSentence } from '../model/homeLoopTravel'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument, HomeLoop, NodeItem } from '../model/types'
import { LIMITS } from '../model/validate'
import { useDoc } from '../store/docStore'
import { copySelection, cutSelection, duplicateSelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'
import { parseFragment } from './fragment'

/**
 * Copy, Cut, Paste and Duplicate bring the loop between two shapes into their copies, and a zone that is copied
 * with what stands on it brings the loops of its shapes. The kit's drawing: Client (a), Route (b), Store (c).
 */

/** From Client to Route and back, with everything that a loop can hold. */
const RELAY: HomeLoop = { id: 'r1', home: 'a', end: 'b', color: '#c4a7ff', wide: 0.5, outBends: [{ at: 0.5, by: 24 }], outLabel: 'ask', backLabel: 'answer', hidden: 'out' }
/** From Route to Store: one of its shapes stands beside the zone. */
const ASIDE: HomeLoop = { id: 'r2', home: 'b', end: 'c', color: '#3ddc97' }

function layLoops(...loops: HomeLoop[]): void {
  useDoc.getState().apply((draft) => {
    draft.loops = { ...draft.loops, ...Object.fromEntries(loops.map((loop) => [loop.id, loop])) }
  })
}

/** A zone round Client and Route alone. */
function layDock(): void {
  useDoc.getState().apply((draft) => {
    const { a, b } = draft.nodes
    const dock = createNode({ id: 'dock', layerId: a.layerId, kind: 'zone', x: (a.position.x + b.position.x) / 2, z: (a.position.z + b.position.z) / 2, label: 'Dock' })
    draft.nodes.dock = { ...dock, size: { ...dock.size, width: Math.abs(a.position.x - b.position.x) + 260, depth: Math.abs(a.position.z - b.position.z) + 200 } }
  })
}

const loops = () => homeLoopsOf(doc())
/** The copy of a shape of the kit, by its name: the one that was not there before. */
const copyOf = (id: string): NodeItem => Object.values(doc().nodes).find((shape) => shape.label === STOOD[id] && !Object.hasOwn(STOOD, shape.id))!
let STOOD: Record<string, string> = {}
/** `RELAY` as it comes between the copies of its two shapes. */
const relayCopied = (id: string) => ({ ...RELAY, id, home: copyOf('a').id, end: copyOf('b').id })

beforeEach(() => {
  resetApp()
  STOOD = Object.fromEntries(Object.values(doc().nodes).map((shape) => [shape.id, shape.label]))
})

describe('two shapes with a loop between them', () => {
  beforeEach(() => layLoops(RELAY))

  it('copied and pasted in their drawing: a second loop between the copies, as the first but for its id and its shapes', () => {
    select(['a', 'b'])
    pasteText(copySelection()!)
    expect(loops()).toEqual([RELAY, relayCopied(loops()[1].id)])
    expect(loops()[1].id).not.toBe('r1')
  })

  it('cut and pasted: one loop, under a new id, between the shapes that arrived', () => {
    select(['a', 'b'])
    pasteText(cutSelection()!)
    expect(loops()).toHaveLength(1)
    expect(loops()[0].id).not.toBe('r1')
    expect(loops()[0]).toMatchObject({ outLabel: 'ask', backLabel: 'answer', hidden: 'out', wide: 0.5 })
    expect(Object.keys(doc().nodes)).toContain(loops()[0].home)
  })

  it('duplicated: a second loop between the copies', () => {
    select(['a', 'b'])
    duplicateSelection()
    expect(loops()).toEqual([RELAY, relayCopied(loops()[1].id)])
  })

  it('one of the two copied alone, pasted or duplicated: no loop comes', () => {
    select(['a', 'c'])
    pasteText(copySelection()!)
    duplicateSelection()
    expect(loops()).toEqual([RELAY])
  })

  it('the text of the clipboard holds the loop, and read back it is the loop', () => {
    select(['a', 'b'])
    expect(parseFragment(copySelection()!)?.homeLoops).toEqual({ r1: RELAY })
  })

  it('pasted into another drawing whose shapes bear the same ids with a loop of their own: the loop of the copy comes, and the loop of that drawing is not copied', () => {
    select(['a', 'b'])
    const text = copySelection()!
    const other = createDocument('Another drawing')
    other.nodes.a = createNode({ id: 'a', layerId: other.layers[0].id, label: 'Their first' })
    other.nodes.b = createNode({ id: 'b', layerId: other.layers[0].id, x: 300, label: 'Their second' })
    const theirs: HomeLoop = { id: 'r1', home: 'b', end: 'a', color: '#ff9d5c' }
    other.loops = { r1: theirs }
    resetApp(other)
    pasteText(text)
    expect(loops()).toHaveLength(2)
    expect(loops()[0]).toEqual(theirs)
    expect(loops()[1]).toMatchObject({ color: RELAY.color, outLabel: 'ask' })
    expect(['a', 'b']).not.toContain(loops()[1].home)
  })
})

describe('a zone that is selected alone, with two shapes on it and their loop', () => {
  beforeEach(() => {
    layLoops(RELAY, ASIDE)
    layDock()
  })

  it('copied and pasted: the loop of its shapes comes, and the loop to a shape beside the zone does not', () => {
    select(['dock'])
    pasteText(copySelection()!)
    expect(loops()).toEqual([RELAY, ASIDE, relayCopied(loops()[2].id)])
  })

  it('cut and pasted: the loop of its shapes comes back between the shapes that arrived', () => {
    select(['dock'])
    pasteText(cutSelection()!)
    expect(loops().map((loop) => [loop.outLabel, loop.home === 'a'])).toEqual([['ask', false]])
  })

  it('duplicated: the loop of its shapes comes, and the loop to a shape beside the zone does not', () => {
    select(['dock'])
    duplicateSelection()
    expect(loops()).toEqual([RELAY, ASIDE, relayCopied(loops()[2].id)])
  })
})

describe('a copy with no loop among its shapes', () => {
  it('writes the text that it wrote before: no word of loops', () => {
    layLoops(ASIDE)
    select(['a', 'b'])
    const text = copySelection()!
    expect(text).not.toContain('homeLoops')
    expect(parseFragment(text)?.homeLoops).toBeUndefined()
  })

  it('brings no loop where it is pasted into its drawing after a loop was laid between its originals', () => {
    select(['a', 'b'])
    const text = copySelection()!
    layLoops(RELAY)
    pasteText(text)
    expect(Object.keys(doc().nodes)).toHaveLength(Object.keys(STOOD).length + 2)
    expect(loops()).toEqual([RELAY])
    expect(toasts().join(' ')).not.toMatch(/not copied/)
  })
})

describe('a copied shape that opens a diagram with loops inside', () => {
  it('brings the diagram with its loops into another drawing', () => {
    const inside = createDocument('Inside')
    inside.nodes.p = createNode({ id: 'p', layerId: inside.layers[0].id, label: 'p' })
    inside.nodes.q = createNode({ id: 'q', layerId: inside.layers[0].id, x: 300, label: 'q' })
    inside.loops = { r9: { id: 'r9', home: 'p', end: 'q', color: '#41e0ff' } }
    useDoc.getState().apply((draft) => {
      draft.diagrams = { g_in: { id: 'g_in', name: 'Inside', ...contentOf(inside) } }
      draft.nodes.a.explodesTo = 'g_in'
    })
    select(['a'])
    const text = copySelection()!
    resetApp(createDocument('Another drawing'))
    pasteText(text)
    expect(Object.values(subDiagramsOf(doc())).map((diagram) => homeLoopsOf(diagram).map((loop) => [loop.home, loop.end]))).toEqual([[['p', 'q']]])
  })
})

describe('loops of copied shapes that find no room', () => {
  const SAID = homeLoopsNotCopiedSentence(1)

  /** The kit's drawing with as many loops as a diagram keeps, `RELAY` among them. */
  function full(): void {
    layLoops(RELAY)
    useDoc.getState().apply((draft) => void withManyHomeLoops(draft as ArchDocument, LIMITS.loops - 1))
    expect(loops()).toHaveLength(LIMITS.loops)
  }

  it('are counted once in a toast after a paste, and the drawing keeps as many loops as it kept', () => {
    full()
    select(['a', 'b'])
    pasteText(copySelection()!)
    expect(toasts().filter((said) => said === SAID)).toHaveLength(1)
    expect(loops()).toHaveLength(LIMITS.loops)
  })

  it('are counted once in a toast after Duplicate', () => {
    full()
    select(['a', 'b'])
    duplicateSelection()
    expect(toasts().filter((said) => said === SAID)).toHaveLength(1)
  })

  it('nothing is said where every loop came', () => {
    layLoops(RELAY)
    select(['a', 'b'])
    duplicateSelection()
    expect(toasts().join(' ')).not.toMatch(/not copied/)
  })
})
