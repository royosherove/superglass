import { describe, expect, it } from 'vitest'
import { opensTurning, startViewOf, turnStartView } from './startView'
import type { SavedView } from './types'

/** `turnStartView`: the writer of the word of a slow turn for a caller that leaves the mark where it is. */

const view = (id: string, more: Partial<SavedView> = {}): SavedView => ({
  id,
  name: id,
  pose: { position: [300, 240, 300], target: [0, 0, 0], projection: 'perspective', zoom: 1 },
  ...more,
})

describe('turnStartView', () => {
  it('lays the word on the view that carries the mark, and on no other', () => {
    const views = [view('pier'), view('mole', { start: true }), view('buoy')]
    expect(turnStartView(views, true)).toBe(true)
    expect(views.map((one) => one.slowTurn)).toEqual([undefined, true, undefined])
    expect(opensTurning(views)).toBe(true)
  })

  it('takes the word off and leaves the mark', () => {
    const views = [view('pier', { start: true, slowTurn: true }), view('mole')]
    expect(turnStartView(views, false)).toBe(true)
    expect(views.some((one) => 'slowTurn' in one)).toBe(false)
    expect(startViewOf(views)?.id).toBe('pier')
  })

  it.each([true, false])('answers false and lays no word where no view carries the mark (asked %o)', (turning) => {
    const views = [view('pier'), view('mole')]
    expect(turnStartView(views, turning)).toBe(false)
    expect(views.some((one) => 'slowTurn' in one || 'start' in one)).toBe(false)
  })

  it('takes a word off a view that carries no mark', () => {
    const views = [view('pier', { slowTurn: true }), view('mole', { start: true })]
    turnStartView(views, true)
    expect(views.map((one) => one.slowTurn)).toEqual([undefined, true])
  })

  it('changes nothing else of a view', () => {
    const views = [view('pier', { start: true })]
    const before = structuredClone(views[0])
    turnStartView(views, true)
    expect(views[0]).toEqual({ ...before, slowTurn: true })
  })
})
