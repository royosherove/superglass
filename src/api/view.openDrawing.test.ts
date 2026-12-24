import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { LONGEST_FOUND_ID } from './fields'
import { HELD_WHILE_PRESENTING, resolveUiActions, TO_ONE_PAGE, UI_ACTION_TYPES, UiActionError } from './view'

/*
 * The action that brings another diagram of the workspace to the stage of a page: it names the diagram by the
 * id the workspace knows it by, and is the last action of its list. Whether the workspace has that diagram is
 * asked by the server: a document knows nothing of its neighbours.
 */

const doc = createDocument('Test')
const read = (...actions: unknown[]) => resolveUiActions(doc, actions)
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

describe('the action that opens another diagram of the workspace', () => {
  it('stands after "closeDiagram" in the list of actions, goes to one page as a breakpoint does, and is held back while a person presents', () => {
    expect(UI_ACTION_TYPES.slice(UI_ACTION_TYPES.indexOf('closeDiagram'), UI_ACTION_TYPES.indexOf('closeDiagram') + 2)).toEqual(['closeDiagram', 'openDrawing'])
    expect(TO_ONE_PAGE).toEqual(['breakpoint', 'openDrawing', 'open'])
    expect(HELD_WHILE_PRESENTING).toContain('openDrawing')
  })

  it('names one diagram by its id, as it was written, and has no other field', () => {
    expect(read({ type: 'openDrawing', drawing: 'checkout' })).toEqual([{ type: 'openDrawing', drawing: 'checkout' }])
    expect(read({ type: 'openDrawing', drawing: 'x'.repeat(LONGEST_FOUND_ID) })).toHaveLength(1)
    for (const field of ['evenPresenting', 'shape', 'path', 'file', 'view']) {
      expect(refusal({ type: 'openDrawing', drawing: 'checkout', [field]: true })).toBe(`actions[0] (openDrawing): unknown field "${field}". Fields here: "drawing".`)
    }
  })

  it.each([undefined, null, 7, true, ['checkout'], { id: 'checkout' }, '', '   '])('refuses %j as no id of a diagram, and says where the ids are', (drawing) => {
    expect(refusal({ type: 'openDrawing', drawing })).toMatch(/^actions\[0\] \(openDrawing\): "drawing" must be the id of a diagram of the workspace \(list_diagrams and GET \/api\/diagrams name them\), not .+\.$/)
  })

  it('refuses a text longer than any id that finds a diagram, and says back none of it', () => {
    const long = 'x'.repeat(LONGEST_FOUND_ID + 1)
    expect(refusal({ type: 'openDrawing', drawing: long })).toBe(`actions[0] (openDrawing): "drawing" is ${LONGEST_FOUND_ID + 1} letters long: the id of a diagram is ${LONGEST_FOUND_ID} at the most.`)
    expect(refusal({ type: 'openDrawing', drawing: 'x'.repeat(1_000_000) }).length).toBeLessThan(200)
  })

  it('writes out a mark that is not seen where it says a value back', () => {
    const said = refusal({ type: 'openDrawing', drawing: [mark(0x202e, 0x0a)] })
    expect(said).not.toContain(mark(0x202e))
    expect(said).not.toContain(mark(0x0a))
  })

  it('is the last action of its list: with one after it the whole list is refused', () => {
    expect(read({ type: 'showAll' }, { type: 'openDrawing', drawing: 'checkout' })).toHaveLength(2)
    expect(refusal({ type: 'openDrawing', drawing: 'checkout' }, { type: 'showAll' })).toBe(
      'actions[0] (openDrawing): another diagram comes to the stage, and an action after it would be about that one: send "openDrawing" last in its list.',
    )
    expect(refusal({ type: 'openDrawing', drawing: 'checkout' }, { type: 'openDrawing', drawing: 'billing' })).toContain('send "openDrawing" last in its list.')
  })

  it('builds nothing from the id: a text that reads as a path is passed on as the text it is, for the workspace to answer', () => {
    for (const drawing of ['../secret', '/etc/passwd', 'C:\\x', '%2e%2e%2fx', 'https://diagrams.example/x']) {
      expect(read({ type: 'openDrawing', drawing })).toEqual([{ type: 'openDrawing', drawing }])
    }
  })
})
