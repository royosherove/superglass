import { describe, expect, it } from 'vitest'
import { appliedText, diagramListText, outlineDescription, pictureOfText, workOfPictureText } from './text'

/**
 * A diagram's name, the label of a shape and a layer's name come from a drawing's file or from a caller, and
 * the sentences of these tools say them to a language model: each as a message says any text, sixty units of
 * it at the most, on one line, with every mark that no person sees written out.
 */

/** A name with a line break, a turn of the line's direction and a mark of no width, longer than a sentence says. */
const MARKED = `Pay\nments\u202e\u200b${'m'.repeat(80)}`
const MARKED_SAID = `"Pay\\nments\\u202e\\u200b${'m'.repeat(49)}…"`

const listed = (name: string) => ({ id: 'd1', name, file: 'd1.superglass.json', revision: 3, modified: '', layers: 1, shapes: 2, connectors: 1, subDiagrams: 0 })
const applied = { id: 'd1', revision: 3, results: [{ op: 'addShape' as const, id: 'n1', position: { x: 0, z: 0 } }], warnings: [], summary: { name: 'x', shapeTheme: 'tiles', layers: 1, shapes: 1, connectors: 0, views: 0, subDiagrams: 0, totalShapes: 1, totalConnectors: 0 } }

describe('a name in what the tools answer', () => {
  it('is said short, on one line and with its unseen marks written out in the list of diagrams', () => {
    expect(diagramListText([listed(MARKED)], '/ws', 'http://x')).toContain(`- d1: ${MARKED_SAID}, 1 layer, 2 shapes, 1 connector, revision 3`)
  })

  it('is said so where it is the label of a shape that a batch added', () => {
    expect(appliedText(applied, [MARKED]).split('\n')[0]).toBe(`1. added shape n1 at 0,0 (${MARKED_SAID})`)
  })

  it('is said so under a picture: the document, the diagram inside and the shape it is inside', () => {
    expect(pictureOfText(MARKED, undefined)).toBe(MARKED_SAID)
    expect(pictureOfText(MARKED, { diagram: 'g1', name: MARKED, inside: MARKED })).toBe(`${MARKED_SAID}, the diagram inside ${MARKED_SAID} (g1) of ${MARKED_SAID},`)
  })

  it('is said so in the words under a picture of a run, where it is the scenario and the what-if that were typed', () => {
    expect(workOfPictureText({ scenario: MARKED, beat: 3, whatIf: MARKED })).toBe(`, with the work of ${MARKED_SAID} at step 3 (the what-if ${MARKED_SAID})`)
  })

  it('is said so in the description of a diagram\'s outline', () => {
    expect(outlineDescription(listed(MARKED))).toBe(`The outline of ${MARKED_SAID}: 1 layer, 2 shapes, 1 connector.`)
  })

  it('reads to the letter where it is an honest name', () => {
    expect(diagramListText([listed('Orders')], '/ws', 'http://x')).toContain('- d1: "Orders", 1 layer, 2 shapes, 1 connector, revision 3')
    expect(appliedText(applied, ['Orders']).split('\n')[0]).toBe('1. added shape n1 at 0,0 ("Orders")')
    expect(pictureOfText('orders', undefined)).toBe('"orders"')
    expect(pictureOfText('orders', { diagram: 'g1', name: 'Inside CI', inside: 'CI' })).toBe('"Inside CI", the diagram inside "CI" (g1) of "orders",')
    expect(pictureOfText('orders', { diagram: 'g1', name: 'Inside CI' })).toBe('"Inside CI", the diagram inside a shape (g1) of "orders",')
    expect(outlineDescription(listed('Orders'))).toBe('The outline of "Orders": 1 layer, 2 shapes, 1 connector.')
    expect(workOfPictureText({ scenario: 'A busy day', time: 7200, part: 'load', whatIf: 'Two reviewers', lens: 'people', work: 'slowest' })).toBe(', with the work of "A busy day" 7200 s in (its load, the what-if "Two reviewers", lens people, following slowest)')
    expect(workOfPictureText({ whatIf: 'none', work: 'first' })).toBe(', with the work of the first scenario at step 1 (following lead)')
  })
})
