// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { contentOf, subDiagramsOf } from '../model/diagrams'
import { homeLoopsInAll, homeLoopsOf } from '../model/homeLoop'
import { homeLoopsNotCopiedSentence } from '../model/homeLoopTravel'
import { withLoopedDiagrams, withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { copySelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

/**
 * A pasted shape brings the diagram inside it, and the loops of that diagram share the room of the document
 * with every loop that stands: a paste lays no more loops than a file keeps. The kit's drawing: Client (a),
 * Route (b), Store (c).
 */

/** The text of a copy of these shapes of the kit, each opening a diagram of its own with so many loops inside. */
function copyOpening(carried: Record<string, { diagram: string; loops: number }>, relay = false): string {
  resetApp()
  useDoc.getState().apply((draft) => {
    draft.diagrams = {}
    for (const [shape, { diagram, loops }] of Object.entries(carried)) {
      draft.diagrams[diagram] = { id: diagram, name: diagram, ...contentOf(withManyHomeLoops(createDocument(diagram), loops)) }
      draft.nodes[shape].explodesTo = diagram
    }
    if (relay) withManyHomeLoops(draft as ArchDocument, 1)
  })
  select(relay ? [...Object.keys(carried), 's0', 's1'] : Object.keys(carried))
  return copySelection()!
}

/** A document that holds so many loops: whole diagrams of as many as a diagram keeps, and the rest in the main one. */
function taking(held: number): ArchDocument {
  const whole = Math.floor(held / LIMITS.loops)
  return withManyHomeLoops(withLoopedDiagrams(createDocument('Taking'), whole, LIMITS.loops), held - whole * LIMITS.loops)
}

const inAll = () => homeLoopsInAll(doc())
const carriedLoops = (diagram: string) => homeLoopsOf(subDiagramsOf(doc())[diagram])
const saidOfLoops = () => toasts().filter((said) => /not copied/.test(said))

describe('a pasted shape that opens a diagram with as many loops as a diagram keeps', () => {
  it('into a document five loops short of its bound: the first five come, and one sentence counts the rest', () => {
    const text = copyOpening({ a: { diagram: 'g_in', loops: LIMITS.loops } })
    resetApp(taking(LIMITS.loopsInAll - 5))
    expect(pasteText(text)).toBe(true)
    expect(inAll()).toBe(LIMITS.loopsInAll)
    expect(carriedLoops('g_in').map((loop) => loop.id)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4'])
    expect(saidOfLoops()).toEqual([homeLoopsNotCopiedSentence(LIMITS.loops - 5)])
  })

  it('keeps its shapes where its loops found no room', () => {
    const text = copyOpening({ a: { diagram: 'g_in', loops: LIMITS.loops } })
    const shapes = Object.keys(subDiagramsOf(doc()).g_in.nodes)
    resetApp(taking(LIMITS.loopsInAll))
    pasteText(text)
    expect(Object.keys(subDiagramsOf(doc()).g_in.nodes)).toEqual(shapes)
    expect(carriedLoops('g_in')).toEqual([])
    expect(inAll()).toBe(LIMITS.loopsInAll)
    expect(saidOfLoops()).toEqual([homeLoopsNotCopiedSentence(LIMITS.loops)])
  })

  it('into a document with room: every loop comes and nothing is said of loops', () => {
    const text = copyOpening({ a: { diagram: 'g_in', loops: LIMITS.loops } })
    resetApp(taking(LIMITS.loopsInAll - LIMITS.loops))
    pasteText(text)
    expect(inAll()).toBe(LIMITS.loopsInAll)
    expect(carriedLoops('g_in')).toHaveLength(LIMITS.loops)
    expect(saidOfLoops()).toEqual([])
  })

  it('is taken back by one Undo: the document counts what it counted', () => {
    const text = copyOpening({ a: { diagram: 'g_in', loops: LIMITS.loops } })
    resetApp(taking(LIMITS.loopsInAll - 5))
    pasteText(text)
    useDoc.getState().undo()
    expect(inAll()).toBe(LIMITS.loopsInAll - 5)
    expect(subDiagramsOf(doc()).g_in).toBeUndefined()
  })

  it('saved after the paste and opened again: no loop is lost and nothing is repaired', () => {
    const text = copyOpening({ a: { diagram: 'g_in', loops: LIMITS.loops } })
    resetApp(taking(LIMITS.loopsInAll - 5))
    pasteText(text)
    const opened = parseDocument(serializeDocument(doc()))
    expect(opened.warnings).toEqual([])
    expect(homeLoopsInAll(opened.doc)).toBe(LIMITS.loopsInAll)
  })
})

describe('three pastes, each of a shape that opens a diagram of its own', () => {
  it('fill the document to its bound and no further, and three Undos give the count before', () => {
    const texts = ['g_one', 'g_two', 'g_three'].map((diagram) => copyOpening({ a: { diagram, loops: 40 } }))
    resetApp(taking(LIMITS.loopsInAll - 50))
    for (const text of texts) pasteText(text)
    expect(inAll()).toBe(LIMITS.loopsInAll)
    expect(['g_one', 'g_two', 'g_three'].map((diagram) => carriedLoops(diagram).length)).toEqual([40, 10, 0])
    expect(saidOfLoops()).toEqual([homeLoopsNotCopiedSentence(30), homeLoopsNotCopiedSentence(40)])
    for (const _text of texts) useDoc.getState().undo()
    expect(inAll()).toBe(LIMITS.loopsInAll - 50)
  })
})

describe('one paste of two shapes that each open a diagram, with a loop between two more', () => {
  it('serves the diagrams first, one after the other, and one sentence counts every loop that stayed out', () => {
    const text = copyOpening({ a: { diagram: 'g_one', loops: 10 }, b: { diagram: 'g_two', loops: 10 } }, true)
    resetApp(taking(LIMITS.loopsInAll - 15))
    pasteText(text)
    expect(inAll()).toBe(LIMITS.loopsInAll)
    expect([carriedLoops('g_one').length, carriedLoops('g_two').length].sort((a, b) => a - b)).toEqual([5, 10])
    expect(saidOfLoops()).toEqual([homeLoopsNotCopiedSentence(6)])
  })
})

describe('a paste from inside the diagram of a shape', () => {
  it('counts the loops of the whole document: five come, and after the way out the document holds its bound', () => {
    const text = copyOpening({ a: { diagram: 'g_in', loops: LIMITS.loops } })
    const whole = taking(LIMITS.loopsInAll - 5)
    whole.diagrams!.room = { id: 'room', name: 'room', ...contentOf(createDocument('room')) }
    whole.nodes.s0.explodesTo = 'room'
    resetApp(whole)
    expect(useDoc.getState().enterDiagram('s0')).toBe(true)
    expect(pasteText(text)).toBe(true)
    expect(saidOfLoops()).toEqual([homeLoopsNotCopiedSentence(LIMITS.loops - 5)])
    useDoc.getState().exitDiagram()
    expect(inAll()).toBe(LIMITS.loopsInAll)
    expect(parseDocument(serializeDocument(doc())).warnings).toEqual([])
  })
})
