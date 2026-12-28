import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { MARKS_ALONE, PAYMENTS_WITH_MARKS } from '../model/testing/namesTyped'
import type { ArchDocument, SavedView } from '../model/types'
import { LIMITS, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { readAgain, READ_AS_WRITTEN } from '../testing/readAgain'
import { applyOps } from './ops'
import type { Op } from './ops'
import { refusal } from './testing/refusal'

/**
 * "view" of saveView: the saved view to change, by its id or its name, beside its new "name". A view that is
 * renamed so is the same view: its id, its camera, its place in the list, its mark and its slow turn stay.
 */

const CAMERA = { position: [12, 340, 560], target: [7, 0, 9], projection: 'orthographic', zoom: 1.5 } as const

/** Three saved views: "Deck" (v2) in the middle has a camera of its own, the mark and the slow turn. */
const SHIPYARD = applyOps(createDocument('Shipyard'), [
  { op: 'addShape', id: 'crane', label: 'Crane', position: { x: 300, z: 40 } },
  { op: 'saveView', name: 'Quay' },
  { op: 'saveView', name: 'Deck', position: [500, 400, 300], target: [1, 2, 3], start: true, slowTurn: true },
  { op: 'saveView', name: 'Hold', ...CAMERA },
]).doc

const sent = (op: Partial<Op> & object, doc: ArchDocument = SHIPYARD) => {
  const done = applyOps(doc, [{ op: 'saveView', ...op }])
  return { doc: done.doc, views: done.doc.views, say: (done.results[0] as { say?: string }).say, result: done.results[0], warnings: done.warnings }
}
const deck = (doc: ArchDocument = SHIPYARD): SavedView => doc.views[1]

describe('a saved view is renamed', () => {
  it.each([['its id', 'v2'], ['its name', 'Deck'], ['its name in other capitals, between blanks', '  dECK ']])('by %s: the same view, and not a letter of the file but the name', (_by, view) => {
    const { doc, result } = sent({ view, name: 'Opening' })
    expect(result).toEqual({ op: 'saveView', id: 'v2', say: 'Renamed the saved view v2 from "Deck" to "Opening".' })
    const was = JSON.parse(serializeDocument(SHIPYARD)) as { views: SavedView[] }
    const is = JSON.parse(serializeDocument(doc)) as { views: SavedView[] }
    was.views[1].name = 'Opening'
    expect({ ...is, updatedAt: 0 }).toEqual({ ...was, updatedAt: 0 })
    expect(JSON.stringify(is.views)).toBe(JSON.stringify(was.views))
    expect(deck().name).toBe('Deck')
  })

  it('and no camera is reckoned: its pose stays to the letter, on a drawing with shapes and on an empty one', () => {
    expect(sent({ view: 'Hold', name: 'Cargo' }).views[2].pose).toEqual({ ...CAMERA })
    const empty = applyOps(createDocument('Empty'), [{ op: 'saveView', name: 'Hold', ...CAMERA }]).doc
    expect(sent({ view: 'Hold', name: 'Cargo' }, empty).views).toEqual([{ id: 'v1', name: 'Cargo', pose: { ...CAMERA } }])
  })

  it('answers no sentence where the name was that already', () => {
    expect(sent({ view: 'v2', name: 'Deck' }).result).toEqual({ op: 'saveView', id: 'v2' })
  })

  it('says sixty letters of each name at the most', () => {
    const long = 'q'.repeat(200)
    const { say } = sent({ view: 'v2', name: long })
    expect(say).not.toContain('q'.repeat(61))
    expect(say).toContain('q'.repeat(50))
  })

  it('takes a name of 200 letters and refuses one of 201', () => {
    expect(deck(sent({ view: 'v2', name: 'a'.repeat(200) }).doc).name).toHaveLength(200)
    expect(refusal(SHIPYARD, { op: 'saveView', view: 'v2', name: 'a'.repeat(201) })).toBe('ops[0] (saveView): "name" is too long (201 characters; the limit is 200).')
  })

  it.each([['', '""'], ['   ', 'blanks'], [MARKS_ALONE, 'marks that a file does not keep']])('refuses an empty name (%#)', (name) => {
    expect(refusal(SHIPYARD, { op: 'saveView', view: 'v2', name })).toBe('ops[0] (saveView): "name" must not be empty.')
  })

  it('takes a name that another view has, with no warning: both stay, each by its id, and the name means the first', () => {
    const { doc, warnings, say } = sent({ view: 'v3', name: 'Quay' })
    expect(doc.views.map(({ id, name }) => [id, name])).toEqual([['v1', 'Quay'], ['v2', 'Deck'], ['v3', 'Quay']])
    expect([warnings, say]).toEqual([[], 'Renamed the saved view v3 from "Hold" to "Quay".'])
    expect(sent({ view: 'v3', name: 'Third' }, doc).views.map((view) => view.name)).toEqual(['Quay', 'Deck', 'Third'])
    expect(sent({ view: 'v1', name: 'First' }, doc).views.map((view) => view.name)).toEqual(['First', 'Deck', 'Quay'])
    expect(sent({ view: 'Quay', name: 'First' }, doc).views.map((view) => view.name)).toEqual(['First', 'Deck', 'Quay'])
  })

  it('is taken where the diagram has as many views as it keeps', () => {
    const doc = structuredClone(SHIPYARD)
    doc.views = Array.from({ length: LIMITS.views }, (_, at) => ({ id: `v${at + 1}`, name: `Berth ${at + 1}`, pose: { ...deck().pose } }))
    const { views } = sent({ view: 'Berth 200', name: 'Slip' }, doc)
    expect([views.length, views[LIMITS.views - 1].name]).toEqual([LIMITS.views, 'Slip'])
    expect(refusal(doc, { op: 'saveView', name: 'One more' })).toContain('saved views at most')
  })

  it('inside a shape: in that diagram and in no other', () => {
    const doc = applyOps(SHIPYARD, [
      { op: 'createSubDiagram', shape: 'Crane', name: 'Winch' },
      { op: 'saveView', diagram: 'g1', name: 'Deck' },
    ]).doc
    const [inside] = doc.diagrams!.g1.views
    const done = sent({ view: 'Deck', name: 'Drum', diagram: 'Winch' }, doc)
    expect(done.doc.diagrams!.g1.views).toEqual([{ ...inside, name: 'Drum' }])
    expect(done.views).toEqual(SHIPYARD.views)
    expect(refusal(doc, { op: 'saveView', diagram: 'g1', view: 'Quay', name: 'Drum' })).toBe(refusal(doc, { op: 'removeView', diagram: 'g1', view: 'Quay' }).replace('removeView', 'saveView'))
  })
})

describe('a name that is typed in the app and one that is sent give the same drawing', () => {
  it.each([['an honest one', 'Opening'], ['one with a tab', `Open${String.fromCharCode(9)}ing`], ['one with marks that a file does not keep', PAYMENTS_WITH_MARKS]])('%s', (_what, name) => {
    useDoc.getState().setDocument(SHIPYARD)
    useDoc.getState().renameView('v2', name)
    const { doc, views } = sent({ view: 'v2', name })
    expect(views).toEqual(useDoc.getState().doc.views)
    expect(views[1].name).not.toBe('Deck')
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })
})

describe('"view" that means no saved view', () => {
  it.each(['v9', '__proto__', 'constructor', 'Shipyard', ' '.repeat(3), ''])('%j is refused in the words of removeView, with and without a camera', (view) => {
    const words = refusal(SHIPYARD, { op: 'removeView', view }).replace('(removeView)', '(saveView)')
    expect(words).toContain(view.trim() === '' ? '"view" must not be empty.' : 'is not a saved view of the diagram. Saved views: "Quay" (v1), "Deck" (v2), "Hold" (v3).')
    for (const beside of [{ name: 'Opening' }, { name: 'Opening', look: 'top' }, { look: 'iso' }, { start: true }, {}]) expect(refusal(SHIPYARD, { op: 'saveView', view, ...beside })).toBe(words)
  })

  it('says that there are no saved views, and makes none', () => {
    const empty = createDocument('Empty')
    expect(refusal(empty, { op: 'saveView', view: 'Deck', name: 'Opening', look: 'iso' })).toContain('There are no saved views.')
    expect(empty.views).toEqual([])
  })

  it('refuses the whole batch', () => {
    expect(() => applyOps(SHIPYARD, [{ op: 'saveView', view: 'v2', name: 'Opening' }, { op: 'saveView', view: 'Deck', name: 'Again' }])).toThrow('ops[1] (saveView): "view" "Deck" is not a saved view')
    expect(deck().name).toBe('Deck')
  })
})

describe('what else is sent beside "view"', () => {
  it('a camera is laid on that view and on no other, with a new name or without', () => {
    const [top] = sent({ name: 'Quay', look: 'top' }).views
    const named = sent({ view: 'v2', name: 'Opening', look: 'top' })
    expect(named.views).toEqual([SHIPYARD.views[0], { ...deck(), name: 'Opening', pose: top.pose }, SHIPYARD.views[2]])
    expect(sent({ view: 'Deck', ...CAMERA }).result).toEqual({ op: 'saveView', id: 'v2' })
    expect(sent({ view: 'Deck', ...CAMERA }).views[1]).toEqual({ ...deck(), pose: { ...CAMERA } })
    expect(sent({ view: 'Deck', zoom: 2 }).views[1]).toEqual({ ...deck(), pose: sent({ name: 'Deck', zoom: 2 }).views[1].pose })
    expect(refusal(SHIPYARD, { op: 'saveView', view: 'v2', position: [1, 2, 3] })).toContain('"position" and "target" go together')
  })

  it('"start" and "slowTurn" go to that view, and their sentence says the new name', () => {
    const { views, say } = sent({ view: 'v3', name: 'Cargo', start: true })
    expect(views.map((view) => [view.name, view.start, view.slowTurn])).toEqual([['Quay', undefined, undefined], ['Deck', undefined, undefined], ['Cargo', true, true]])
    expect(views[2].pose).toEqual({ ...CAMERA })
    expect(say).toBe('Renamed the saved view v3 from "Hold" to "Cargo". "Cargo" (v3) is the start view. The slow turn moved here from "Deck" (v2).')
    const still = sent({ view: 'Deck', slowTurn: false })
    expect([still.say, still.views[1].slowTurn, still.views[1].pose]).toEqual(['The drawing no longer opens turning.', undefined, deck().pose])
    expect(refusal(SHIPYARD, { op: 'saveView', view: 'v1', name: 'Pier', slowTurn: true })).toContain('"slowTurn" is for the start view')
  })

  it('nothing is refused in one sentence that says what to send', () => {
    expect(refusal(SHIPYARD, { op: 'saveView', view: 'Deck' })).toBe('ops[0] (saveView): "view" names the saved view to change: send with it "name" (its new name), a camera ("look", or "position" and "target"), "start" or "slowTurn".')
    expect(refusal(SHIPYARD, { op: 'saveView', view: 'Deck', name: null })).toContain('"view" names the saved view to change')
  })

  it('"view" as null is a field left out', () => {
    expect(sent({ view: null as never, name: 'Mast' }).doc.views).toEqual(sent({ name: 'Mast' }).doc.views)
  })
})
