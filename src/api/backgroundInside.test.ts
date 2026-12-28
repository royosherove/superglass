import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import type { Op } from './ops'
import { describeDocument } from './outline'

const LINEN = '#f4f1e8'
const COAL = '#14202e'

/** A linen drawing whose shed has a diagram inside, `g1`. */
function works(more: Op[] = []): ArchDocument {
  const plain = createDocument('Works')
  return applyOps({ ...plain, settings: { ...plain.settings, background: LINEN } }, [{ op: 'addShape', label: 'Shed' }, { op: 'createSubDiagram', shape: 'Shed', name: 'Inside the shed' }, ...more]).doc
}
const set = (doc: ArchDocument, ops: Array<Record<string, unknown>>) => applyOps(doc, ops.map((op) => ({ op: 'setSettings', ...op })))
const says = (doc: ArchDocument, ...ops: Array<Record<string, unknown>>) => {
  const { doc: after, results } = set(doc, ops)
  return { says: results.at(-1)!.say, inside: after.diagrams!.g1.background, drawing: after.settings.background }
}
const outlined = (doc: ArchDocument) => describeDocument(doc).split('\n').find((line) => line.startsWith('Sub-diagram'))
const refusal = (doc: ArchDocument, op: Record<string, unknown>): string => {
  try {
    set(doc, [op])
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

describe('setSettings with "diagram" and "background"', () => {
  it.each(['g1', 'Inside the shed', 'inside the shed'])('gives the sub-diagram %s a background of its own and leaves the one of the drawing', (diagram) => {
    expect(says(works(), { diagram, background: COAL })).toEqual({ says: `The background of sub-diagram "Inside the shed" (g1) is now ${COAL}.`, inside: COAL, drawing: LINEN })
  })

  it('takes a colour by the name that the drawing takes it by', () => {
    expect(says(works(), { diagram: 'g1', background: 'graphite' }).inside).toBe('#1b1e24')
  })

  it('takes it off with null, and says which one is drawn', () => {
    const doc = set(works(), [{ diagram: 'g1', background: COAL }]).doc
    const after = set(doc, [{ diagram: 'g1', background: null }])
    expect(after.results[0].say).toBe(`The background of sub-diagram "Inside the shed" (g1) is that of the drawing again: ${LINEN}.`)
    expect('background' in after.doc.diagrams!.g1).toBe(false)
    expect(says(works(), { diagram: 'g1', background: null }).says).toBe(`The background of sub-diagram "Inside the shed" (g1) is that of the drawing: ${LINEN}.`)
  })

  it('keeps it under a look and says that it is not seen; the outline says the same', () => {
    const doc = set(works(), [{ palette: 'dark' }]).doc
    const after = set(doc, [{ diagram: 'g1', background: COAL }])
    expect(after.results[0].say).toBe(`The background of sub-diagram "Inside the shed" (g1) is now ${COAL}. It is kept and not seen: the look Dark colours the whole drawing until "palette": "none".`)
    expect(outlined(after.doc)).toBe(`Sub-diagram "Inside the shed" (g1), opened from n1 "Shed", background ${COAL} (not seen under the look dark)`)
    expect(outlined(set(after.doc, [{ palette: 'none' }]).doc)).toBe(`Sub-diagram "Inside the shed" (g1), opened from n1 "Shed", background ${COAL}`)
  })

  it('says that the gradient of the canvas is not drawn there', () => {
    const doc = set(works(), [{ backgroundFrom: '#204060', backgroundTo: '#d0e8ff' }]).doc
    expect(says(doc, { diagram: 'g1', background: COAL }).says).toBe(`The background of sub-diagram "Inside the shed" (g1) is now ${COAL}. The picture and the gradient of the canvas are not drawn there.`)
  })

  it.each([{ showGrid: false }, { background: COAL, showGrid: false }, { background: COAL, palette: 'dark' }, { background: COAL, backgroundPicture: null }, {}])('refuses anything else beside "diagram": %o', (more) => {
    const doc = works()
    expect(refusal(doc, { diagram: 'g1', ...more })).toBe('ops[0] (setSettings): a sub-diagram says "background" for itself and no other setting. The other settings belong to the whole document, not to one sub-diagram: remove "diagram".')
    expect(doc.diagrams!.g1.background).toBeUndefined()
  })

  it('refuses what is no colour and a sub-diagram that is not there', () => {
    expect(refusal(works(), { diagram: 'g1', background: 'url(x)' })).toMatch(/"background"/)
    expect(refusal(works(), { diagram: 'cellar', background: COAL })).toMatch(/"diagram" "cellar" is not a sub-diagram/)
  })

  it('is told by what changed, and by the outline of a drawing that says none in no word', () => {
    const doc = works()
    const after = set(doc, [{ diagram: 'g1', background: COAL }]).doc
    expect(describeChanges(doc, after).join('\n')).toContain(`background is now ${COAL}`)
    expect(outlined(doc)).toBe('Sub-diagram "Inside the shed" (g1), opened from n1 "Shed"')
  })
})
