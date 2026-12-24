import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import { LINKED_DIAGRAM_CONCEPT } from '../model/linkedDiagram'
import type { ArchDocument } from '../model/types'
import { goesToOnePage, resolveUiActions, TO_ONE_PAGE, UiActionError } from './view'

/*
 * The action that opens the diagram inside a shape takes one more word, `tab`, whose only value is true: the
 * diagram then also gets a tab of its own on the strip of open diagrams, on one page. Without the word the
 * action is read as it always was.
 */

/** A pottery with a diagram inside the kiln, a shape with none, and a Diagram shape that opens its link. */
function pottery(): ArchDocument {
  const doc = factoryDoc(
    [{ id: 'kiln', label: 'Kiln' }, { id: 'glaze', label: 'Glaze bench' }, { id: 'atlas', label: 'Atlas' }],
    [],
    { firing: { shapes: [{ id: 'ramp', label: 'Ramp up' }], connectors: [] } },
  )
  doc.nodes.kiln.explodesTo = 'firing'
  doc.diagrams!.firing.name = 'Firing plan'
  doc.nodes.atlas.concept = LINKED_DIAGRAM_CONCEPT
  return doc
}

const read = (...actions: unknown[]) => resolveUiActions(pottery(), actions)
const refusal = (...actions: unknown[]): string => {
  try {
    read(...actions)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}
/** Text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)

const WRONG_VALUE = /^actions\[0\] \(openDiagram\): "tab" must be true \(the diagram inside also gets a tab of its own on the strip of open diagrams, on one page\) or left out, not .+\.$/

describe('the word "tab" of the action that opens the diagram inside a shape', () => {
  it.each([
    ['the id of the shape', 'kiln'],
    ['the label of the shape', 'Kiln'],
    ['the id of the diagram inside', 'firing'],
    ['the name of the diagram inside', 'Firing plan'],
  ])('is not there where it was not asked: by %s the action is read as it always was', (_by, shape) => {
    expect(JSON.stringify(read({ type: 'openDiagram', shape }))).toBe('[{"type":"openDiagram","shape":"kiln"}]')
    expect(JSON.stringify(read({ type: 'openDiagram', shape, evenPresenting: true }))).toBe('[{"type":"openDiagram","shape":"kiln","evenPresenting":true}]')
  })

  it.each(['kiln', 'Kiln', 'firing', 'Firing plan'])('is passed on with the id of the shape where it is true: asked by %j', (shape) => {
    expect(JSON.stringify(read({ type: 'openDiagram', shape, tab: true }))).toBe('[{"type":"openDiagram","shape":"kiln","tab":true}]')
  })

  it.each([false, 'true', 'yes', 1, 0, null, [true], { tab: true }])('has one value: %j is refused by the one sentence', (tab) => {
    expect(refusal({ type: 'openDiagram', shape: 'kiln', tab })).toMatch(WRONG_VALUE)
  })

  it('writes out a mark that is not seen where it says the value back', () => {
    const said = refusal({ type: 'openDiagram', shape: 'kiln', tab: mark(0x202e, 0x0a, 0x74) })
    expect(said).toMatch(WRONG_VALUE)
    expect(said).not.toContain(mark(0x202e))
    expect(said).not.toContain(mark(0x0a))
  })

  it.each([true, false])('does not go with "evenPresenting" (%j): a tab is given on one page, which is no part of a talk', (evenPresenting) => {
    expect(refusal({ type: 'openDiagram', shape: 'kiln', tab: true, evenPresenting })).toBe(
      'actions[0] (openDiagram): "tab" and "evenPresenting" do not go together: a tab is given on one page, which is no part of a talk.',
    )
  })

  it('changes nothing of what is refused before a page is asked: a shape with no diagram inside and a Diagram shape that opens its link', () => {
    for (const shape of ['glaze', 'atlas']) {
      const plain = refusal({ type: 'openDiagram', shape })
      expect(plain).toContain('has no sub-diagram to open.')
      expect(refusal({ type: 'openDiagram', shape, tab: true })).toBe(plain)
    }
  })

  it('leaves the actions after it about the diagram inside, as without it', () => {
    const [, after] = read({ type: 'openDiagram', shape: 'kiln', tab: true }, { type: 'select', shapes: ['Ramp up'] })
    expect(after).toEqual({ type: 'select', shapes: ['ramp'], connectors: [] })
  })
})

describe('whether an action goes to one page alone', () => {
  it('says yes for the types of the list, which stays as it was', () => {
    expect(TO_ONE_PAGE).toEqual(['breakpoint', 'openDrawing', 'open'])
    for (const type of TO_ONE_PAGE) expect(goesToOnePage({ type })).toBe(true)
  })

  it('says yes for the opening of a diagram inside with the word exactly true, and no without it', () => {
    expect(goesToOnePage({ type: 'openDiagram', shape: 'kiln', tab: true })).toBe(true)
    for (const tab of [undefined, false, 'true', 1, null]) expect(goesToOnePage({ type: 'openDiagram', shape: 'kiln', tab })).toBe(false)
    expect(goesToOnePage({ type: 'closeDiagram', tab: true })).toBe(false)
  })

  it.each([undefined, null, 'openDrawing', 7, []])('says no for %j, which is no action', (action) => {
    expect(goesToOnePage(action)).toBe(false)
  })
})
