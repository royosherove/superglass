import { describe, expect, it } from 'vitest'
import { createDocument } from './defaults'
import { keepFirstStartView, markStartView, opensTurning, START_VIEW_NAME, startViewOf } from './startView'
import type { CameraPose, SavedView } from './types'
import { parseDocument, serializeDocument } from './validate'

const pose = (x: number): CameraPose => ({ position: [x, 800, 600], target: [0, 0, 0], projection: 'perspective', zoom: 1 })
const view = (id: string, name: string, start = false): SavedView => ({ id, name, pose: pose(1), ...(start ? { start: true as const } : {}) })
/** A start view that says the drawing opens turning slowly. */
const turning = (id: string, name: string): SavedView => ({ ...view(id, name, true), slowTurn: true })
/** Which views carry the mark, by their ids. */
const marked = (views: readonly SavedView[]) => views.filter((one) => one.start).map((one) => one.id)

describe('the start view of a diagram', () => {
  it('is the saved view that carries the mark', () => {
    expect(startViewOf([view('a', 'Overview'), view('b', 'Along the line', true)])?.id).toBe('b')
  })

  it('is none while no saved view carries the mark', () => {
    expect(startViewOf([view('a', 'Overview')])).toBeUndefined()
  })
})

describe('marking a saved view by its id', () => {
  it('marks that view and answers its id', () => {
    const views = [view('a', 'Overview'), view('b', 'Along the line')]
    expect(markStartView(views, 'b')).toBe('b')
    expect(marked(views)).toEqual(['b'])
  })

  it('takes the mark off the view that had it', () => {
    const views = [view('a', 'Overview', true), view('b', 'Along the line')]
    markStartView(views, 'b')
    expect(marked(views)).toEqual(['b'])
    expect('start' in views[0]).toBe(false)
  })

  it('changes nothing for an id that is no view’s, and answers the view that is marked', () => {
    const views = [view('a', 'Overview', true)]
    expect(markStartView(views, 'gone')).toBe('a')
    expect(views).toEqual([view('a', 'Overview', true)])
  })
})

describe('marking with a camera', () => {
  it('makes a saved view named “Start view” with that camera and marks it', () => {
    const views = [view('a', 'Overview')]
    const id = markStartView(views, pose(7))
    expect(views[1]).toEqual({ id, name: START_VIEW_NAME, pose: pose(7), start: true })
    expect(marked(views)).toEqual([id])
  })

  it('never changes a view the person named: the one that was marked keeps its camera and its name', () => {
    const views = [view('a', 'Overview', true)]
    markStartView(views, pose(7))
    expect(views[0]).toEqual(view('a', 'Overview'))
  })

  it('writes the camera into “Start view” when there is one already, and makes no second', () => {
    const views = [view('a', 'Overview', true), view('s', START_VIEW_NAME)]
    expect(markStartView(views, pose(9))).toBe('s')
    expect(views).toEqual([view('a', 'Overview'), { id: 's', name: START_VIEW_NAME, pose: pose(9), start: true }])
  })
})

describe('taking the mark off', () => {
  it('leaves no view marked, and the saved view where it was', () => {
    const views = [view('a', 'Overview', true)]
    expect(markStartView(views, null)).toBeNull()
    expect(views).toEqual([view('a', 'Overview')])
  })
})

describe('a file with several marks', () => {
  it('keeps the first and says how many were taken off', () => {
    const views = [view('a', 'Overview'), view('b', 'Along the line', true), view('c', 'Close up', true), view('d', 'Back', true)]
    expect(keepFirstStartView(views)).toBe(2)
    expect(marked(views)).toEqual(['b'])
  })

  it('takes nothing off where one view or none is marked', () => {
    expect(keepFirstStartView([view('a', 'Overview', true), view('b', 'Along the line')])).toBe(0)
    expect(keepFirstStartView([view('a', 'Overview')])).toBe(0)
  })
})

describe('the word of a slow turn goes where the mark goes', () => {
  it('moves with the mark to the view of another id', () => {
    const views = [turning('a', 'Overview'), view('b', 'Along the line')]
    expect(markStartView(views, 'b')).toBe('b')
    expect(views).toEqual([view('a', 'Overview'), turning('b', 'Along the line')])
  })

  it('moves with the mark to the view of a camera', () => {
    const views = [turning('a', 'Overview')]
    const id = markStartView(views, pose(7))
    expect(views).toEqual([view('a', 'Overview'), { id, name: START_VIEW_NAME, pose: pose(7), start: true, slowTurn: true }])
  })

  it('stays where the view that carries the mark is marked again', () => {
    const views = [turning('a', 'Overview'), view('b', 'Along the line')]
    markStartView(views, 'a')
    expect(views).toEqual([turning('a', 'Overview'), view('b', 'Along the line')])
  })

  it('is taken off with the mark', () => {
    const views = [turning('a', 'Overview')]
    markStartView(views, null)
    expect(views).toEqual([view('a', 'Overview')])
  })

  it('stays as it is for an id that is no view’s', () => {
    const views = [turning('a', 'Overview')]
    markStartView(views, 'gone')
    expect(views).toEqual([turning('a', 'Overview')])
  })

  it('is never left on a view without the mark: a move of the mark takes a stray one off', () => {
    const views = [view('a', 'Overview', true), { ...view('b', 'Along the line'), slowTurn: true as const }]
    markStartView(views, 'a')
    expect(views).toEqual([view('a', 'Overview', true), view('b', 'Along the line')])
  })

  it('is not carried by the first of several marked views when only the second said it', () => {
    const views = [view('a', 'Overview', true), turning('b', 'Along the line')]
    expect(keepFirstStartView(views)).toBe(1)
    expect(views).toEqual([view('a', 'Overview', true), view('b', 'Along the line')])
  })

  it('stays on the first of several marked views that said it, and on no other', () => {
    const views = [turning('a', 'Overview'), turning('b', 'Along the line')]
    expect(keepFirstStartView(views)).toBe(1)
    expect(views).toEqual([turning('a', 'Overview'), view('b', 'Along the line')])
  })
})

describe('whether saved views open turning', () => {
  it('is yes where the view that carries the mark carries the word', () => {
    expect(opensTurning([view('a', 'Overview'), turning('b', 'Along the line')])).toBe(true)
  })

  it.each<[string, SavedView[]]>([
    ['no saved view', []],
    ['no marked view', [view('a', 'Overview')]],
    ['a marked view without the word', [view('a', 'Overview', true)]],
    ['the word on a view without the mark', [{ ...view('a', 'Overview'), slowTurn: true }, view('b', 'Along the line', true)]],
  ])('is no for %s', (_what, views) => {
    expect(opensTurning(views)).toBe(false)
  })

  /** A view that has these of its own and those from what it was made of. */
  const inheriting = (from: object, own: SavedView): SavedView => Object.assign(Object.create(from) as SavedView, own)

  it.each<[string, SavedView]>([
    ['a mark and a word', inheriting({ start: true, slowTurn: true }, view('a', 'Overview'))],
    ['a mark, under a word of its own', inheriting({ start: true }, { ...view('a', 'Overview'), slowTurn: true })],
    ['a word, under a mark of its own', inheriting({ slowTurn: true }, view('a', 'Overview', true))],
  ])('is no for a view that only inherits %s', (_what, inherits) => {
    expect(opensTurning([inherits])).toBe(false)
  })

  it('is no, and throws nothing, for a list with empty places', () => {
    const views = [view('a', 'Overview')]
    views.length = 3
    expect(opensTurning(views)).toBe(false)
  })

  it('passes an empty place by on the way to the start view', () => {
    const views = [view('a', 'Overview'), turning('b', 'Along the line')]
    delete views[0]
    expect(opensTurning(views)).toBe(true)
  })
})

describe('the mark in a file', () => {
  /** A document's file with these saved views, written by hand: a mark may be anything. */
  const file = (views: unknown[]) => ({ ...JSON.parse(serializeDocument(createDocument('Test'))), views })
  const raw = (id: string, start?: unknown) => ({ id, name: id, pose: pose(1), ...(start === undefined ? {} : { start }) })

  it('is written and read back on the view that carries it, and on no other', () => {
    const doc = createDocument('Test')
    doc.views = [view('v_a', 'Overview'), view('v_b', 'Along the line', true)]
    const back = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(back.doc.views).toEqual(doc.views)
    expect(back.repairs).toBe(0)
  })

  it('is not there in a file from before, which opens with nothing repaired', () => {
    const { doc, repairs } = parseDocument(file([raw('v_a')]))
    expect(startViewOf(doc.views)).toBeUndefined()
    expect(repairs).toBe(0)
  })

  it('is kept only as true: a view that says false carries nothing', () => {
    const { doc, repairs } = parseDocument(file([raw('v_a', false)]))
    expect('start' in doc.views[0]).toBe(false)
    expect(repairs).toBe(0)
  })

  it('is ignored, and that is said, where it is neither true nor false', () => {
    const { doc, warnings } = parseDocument(file([raw('v_a', 'yes')]))
    expect('start' in doc.views[0]).toBe(false)
    expect(warnings).toEqual(['Saved view "v_a": "start" was "yes", not true or false; ignored.'])
  })

  it('stays on the first of two marked views, and the repair says so in one line', () => {
    const { doc, warnings } = parseDocument(file([raw('v_a'), { ...raw('v_b', true), name: 'Along the line' }, raw('v_c', true)]))
    expect(marked(doc.views)).toEqual(['v_b'])
    // The view by its name, as the list of saved views shows it: a person reads the line.
    expect(warnings).toEqual(['2 saved views were marked as the start view; kept the first, "Along the line".'])
  })
})
