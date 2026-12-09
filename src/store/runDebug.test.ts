import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import type { ArchDocument, FactoryRun } from '../model/types'
import { useDoc } from './docStore'
import { breakpointsNow, breakpointsToPutBack, clearAllBreakpoints, glideSince, MOST_BREAKPOINTS, notePlayedOn, putBackBreakpoints, putCardAway, setBreakpoints, standsAtStop, useRunDebug } from './runDebug'
import type { RunStop } from './runDebug'
import { memoryStorage } from './testkit'

/**
 * A breakpoint is the tab's, by the drawing's id (the brief's rule 1): never in the document or the undo stack,
 * kept through a reload, another drawing's are its own, and a document that comes onto the stage drops none.
 */

/** A drawing of three shapes, a zone, a text and a note, with a diagram inside the first shape. */
function drawing(): ArchDocument {
  return factoryDoc(
    [
      { id: 'a', inside: 'in' },
      { id: 'b' },
      { id: 'c' },
      { id: 'zone', kind: 'zone' },
      { id: 'words', kind: 'text' },
      { id: 'note', kind: 'note' },
    ],
    [{ id: 'e1', from: 'a', to: 'b' }],
    { in: { shapes: [{ id: 'deep' }], connectors: [] } },
  )
}

const doc = (): ArchDocument => useDoc.getState().doc
const now = (): string[] => [...breakpointsNow(doc())].sort()

let tab: ReturnType<typeof memoryStorage>

beforeEach(() => {
  tab = memoryStorage()
  vi.stubGlobal('sessionStorage', tab)
  useRunDebug.setState({ kept: [], stopped: null, byStop: null })
  useDoc.getState().setDocument(drawing())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a breakpoint on a shape', () => {
  it('is set, cleared and cleared with all the others', () => {
    expect(now()).toEqual([])
    setBreakpoints(doc(), ['a', 'b'], true)
    expect(now()).toEqual(['a', 'b'])
    setBreakpoints(doc(), ['a'], false)
    expect(now()).toEqual(['b'])
    setBreakpoints(doc(), ['c'], true)
    expect(clearAllBreakpoints(doc())).toBe(2)
    expect(now()).toEqual([])
  })

  it('is taken by no zone, text or note', () => {
    expect(setBreakpoints(doc(), ['zone', 'words', 'note', 'b'], true)).toEqual({ refused: false })
    expect(now()).toEqual(['b'])
  })

  it('names a shape of any diagram of the drawing', () => {
    // The shape inside "a" is set while its diagram is the open one, and is read from the main diagram too.
    const inside: ArchDocument = { ...doc(), nodes: doc().diagrams!.in.nodes }
    setBreakpoints(inside, ['deep'], true)
    expect(now()).toEqual(['deep'])
  })

  it(`is refused past ${MOST_BREAKPOINTS}, counted over the shapes that are there`, () => {
    const many = factoryDoc(
      Array.from({ length: MOST_BREAKPOINTS + 2 }, (_, index) => ({ id: `s${index}` })),
      [],
    )
    useDoc.getState().setDocument(many)
    const ids = Object.keys(many.nodes)
    expect(setBreakpoints(doc(), ids.slice(0, MOST_BREAKPOINTS), true)).toEqual({ refused: false })
    expect(setBreakpoints(doc(), [ids[MOST_BREAKPOINTS]], true)).toEqual({ refused: true })
    expect(now()).toHaveLength(MOST_BREAKPOINTS)
    // One whose shape is gone no longer counts: the next is taken.
    useDoc.getState().removeNodes([ids[0]])
    expect(setBreakpoints(doc(), [ids[MOST_BREAKPOINTS]], true)).toEqual({ refused: false })
    expect(now()).toHaveLength(MOST_BREAKPOINTS)
  })

  it('answers the same set for as long as it says the same', () => {
    setBreakpoints(doc(), ['a'], true)
    const first = breakpointsNow(doc())
    useDoc.getState().updateNode('b', { label: 'Renamed' })
    expect(breakpointsNow(doc())).toBe(first)
    setBreakpoints(doc(), ['b'], true)
    expect(breakpointsNow(doc())).not.toBe(first)
  })
})

describe('a breakpoint is the tab’s, never the drawing’s', () => {
  it('moves nothing of the document or of the undo stack, whatever is done', () => {
    useDoc.getState().updateNode('b', { label: 'One change' })
    const before = { doc: doc(), past: useDoc.getState().past, future: useDoc.getState().future, text: JSON.stringify(doc()) }
    const same = (): void => {
      expect(useDoc.getState().doc).toBe(before.doc)
      expect(useDoc.getState().past).toBe(before.past)
      expect(useDoc.getState().future).toBe(before.future)
      expect(JSON.stringify(doc())).toBe(before.text)
    }
    setBreakpoints(doc(), ['a', 'b'], true)
    same()
    setBreakpoints(doc(), ['a'], false)
    same()
    clearAllBreakpoints(doc())
    same()
    expect(JSON.stringify(doc())).not.toMatch(/breakpoint/i)
  })

  it('stays when the last change of the drawing is undone: Ctrl+Z undoes the drawing, not the breakpoint', () => {
    useDoc.getState().updateNode('b', { label: 'One change' })
    setBreakpoints(doc(), ['a'], true)
    useDoc.getState().undo()
    expect(doc().nodes.b.label).not.toBe('One change')
    expect(now()).toEqual(['a'])
  })

  it('is passed over while its shape is gone, and is there again when Undo brings the shape back', () => {
    setBreakpoints(doc(), ['a', 'c'], true)
    useDoc.getState().removeNodes(['c'])
    expect(now()).toEqual(['a'])
    useDoc.getState().undo()
    expect(now()).toEqual(['a', 'c'])
    useDoc.getState().redo()
    expect(now()).toEqual(['a'])
  })

  it('is kept when the same drawing comes onto the stage again, as every change of another person does', () => {
    setBreakpoints(doc(), ['a', 'b'], true)
    const theirs = drawing()
    useDoc.getState().setDocument({ ...theirs, id: doc().id, name: 'Changed by somebody else' })
    expect(now()).toEqual(['a', 'b'])
  })

  it('another drawing has none, and back on the first its own stand again', () => {
    const first = doc()
    setBreakpoints(first, ['a'], true)
    const other = drawing()
    expect(other.id).not.toBe(first.id)
    useDoc.getState().setDocument(other)
    expect(now()).toEqual([])
    setBreakpoints(doc(), ['b', 'c'], true)
    useDoc.getState().setDocument(first)
    expect(now()).toEqual(['a'])
    useDoc.getState().setDocument(other)
    expect(now()).toEqual(['b', 'c'])
  })

  it('is found again after a reload of the tab, for the last eight drawings', async () => {
    const drawings = Array.from({ length: 9 }, () => drawing())
    for (const one of drawings) setBreakpoints(one, ['a'], true)
    expect(tab.items.get('superglass.breakpoints')).toBeDefined()
    // A reload: the module is read anew, and with it what the tab kept.
    vi.resetModules()
    const reloaded = await import('./runDebug')
    expect([...reloaded.breakpointsNow(drawings[8])]).toEqual(['a'])
    expect([...reloaded.breakpointsNow(drawings[1])]).toEqual(['a'])
    // The first of the nine is the one that gave way.
    expect([...reloaded.breakpointsNow(drawings[0])]).toEqual([])
  })

  it('reads what the tab kept as carefully as anything a browser hands back', async () => {
    tab.items.set('superglass.breakpoints', JSON.stringify([['d1', ['a']], 'nonsense', ['d2', 'a'], [3, ['a']], ['d3', ['b', 4]]]))
    vi.resetModules()
    const reloaded = await import('./runDebug')
    expect(reloaded.useRunDebug.getState().kept).toEqual([['d1', ['a']]])
  })
})

describe('what “clear all” took can be put back, until a breakpoint is next set or cleared', () => {
  /** Two breakpoints set and all cleared. */
  const twoCleared = (): void => {
    setBreakpoints(doc(), ['a', 'b'], true)
    clearAllBreakpoints(doc())
  }

  it('is put back by one call, the breakpoints of shapes that are gone too: Undo brings such a shape back with its breakpoint', () => {
    setBreakpoints(doc(), ['a', 'b', 'c'], true)
    useDoc.getState().removeNodes(['c'])
    expect(clearAllBreakpoints(doc())).toBe(2)
    expect(now()).toEqual([])
    expect(breakpointsToPutBack(doc())).toBe(2)
    expect(putBackBreakpoints(doc())).toBe(2)
    expect(now()).toEqual(['a', 'b'])
    useDoc.getState().undo()
    expect(now()).toEqual(['a', 'b', 'c'])
    // Put back, they are not there to put back a second time.
    expect(breakpointsToPutBack(doc())).toBe(0)
    expect(putBackBreakpoints(doc())).toBe(0)
  })

  it('is let go once a breakpoint is set or cleared since: nothing is put back then, also when the list is again as the clear left it', () => {
    twoCleared()
    setBreakpoints(doc(), ['c'], true)
    expect(breakpointsToPutBack(doc())).toBe(0)
    expect(putBackBreakpoints(doc())).toBe(0)
    expect(now()).toEqual(['c'])
    setBreakpoints(doc(), ['c'], false)
    expect(breakpointsToPutBack(doc())).toBe(0)
    expect(now()).toEqual([])
  })

  it('is the drawing’s it was taken from: another drawing has nothing to put back', () => {
    twoCleared()
    const first = doc()
    useDoc.getState().setDocument(drawing())
    expect(breakpointsToPutBack(doc())).toBe(0)
    expect(putBackBreakpoints(doc())).toBe(0)
    expect(breakpointsToPutBack(first)).toBe(2)
  })

  it('is let go once the store is told other breakpoints by anything but its own functions', () => {
    twoCleared()
    useRunDebug.setState({ kept: [] })
    expect(breakpointsToPutBack(doc())).toBe(0)
  })

  it('counts those of shapes that are there: none where every shape that had one is gone, and all again when Undo brings the shapes back', () => {
    setBreakpoints(doc(), ['b', 'c'], true)
    clearAllBreakpoints(doc())
    useDoc.getState().removeNodes(['b', 'c'])
    expect(breakpointsToPutBack(doc())).toBe(0)
    useDoc.getState().undo()
    expect(breakpointsToPutBack(doc())).toBe(2)
  })

  it('moves nothing of the document or of the undo stack, cleared and put back', () => {
    useDoc.getState().updateNode('b', { label: 'One change' })
    const before = { doc: doc(), past: useDoc.getState().past, future: useDoc.getState().future, text: JSON.stringify(doc()) }
    twoCleared()
    putBackBreakpoints(doc())
    expect(now()).toEqual(['a', 'b'])
    expect(useDoc.getState().doc).toBe(before.doc)
    expect(useDoc.getState().past).toBe(before.past)
    expect(useDoc.getState().future).toBe(before.future)
    expect(JSON.stringify(doc())).toBe(before.text)
  })

  it('is never in the tab’s storage: the tab holds the breakpoints that stand, and after a reload nothing is put back', async () => {
    setBreakpoints(doc(), ['a', 'b'], true)
    const held = tab.items.get('superglass.breakpoints')
    clearAllBreakpoints(doc())
    expect(JSON.parse(tab.items.get('superglass.breakpoints') ?? 'null')).toEqual([])
    expect([...tab.items.keys()]).toEqual(['superglass.breakpoints'])
    putBackBreakpoints(doc())
    expect(tab.items.get('superglass.breakpoints')).toBe(held)
    clearAllBreakpoints(doc())
    vi.resetModules()
    const reloaded = await import('./runDebug')
    expect(reloaded.breakpointsToPutBack(doc())).toBe(0)
  })
})

describe('the run stands at a stop', () => {
  const run = { id: 'run' } as FactoryRun
  const stop = (over: Partial<RunStop> = {}): RunStop => ({ run, time: 120, beat: null, station: 'b', shape: 'b', scope: '', case: 0, item: 0, does: 'stays', why: 'breakpoint', ...over })

  it('only while the playhead is at the stop’s moment of that run', () => {
    expect(standsAtStop(run, 120, 3)).toBe(false)
    useRunDebug.setState({ stopped: stop() })
    expect(standsAtStop(run, 120, 3)).toBe(true)
    expect(standsAtStop(run, 120.01, 3)).toBe(false)
    expect(standsAtStop(run, 119, 3)).toBe(false)
    expect(standsAtStop({ id: 'another' } as FactoryRun, 120, 3)).toBe(false)
    expect(standsAtStop(null, 120, 3)).toBe(false)
  })

  it('in steps only on the stop’s step: two steps may begin in one moment', () => {
    useRunDebug.setState({ stopped: stop({ beat: 5 }) })
    expect(standsAtStop(run, 120, 5)).toBe(true)
    expect(standsAtStop(run, 120, 6)).toBe(false)
  })

  it('hands the picture no glide at the stop, then no more than the time gone since as the clock plays on from it, then the whole glide again', () => {
    expect(glideSince(run, 30, 120)).toBe(30)
    useRunDebug.setState({ stopped: stop() })
    expect(glideSince(run, 30, 120)).toBe(0)
    notePlayedOn(run, 120, 124)
    expect(glideSince(run, 30, 124)).toBe(4)
    notePlayedOn(run, 124, 131)
    expect(glideSince(run, 30, 131)).toBe(11)
    notePlayedOn(run, 131, 150)
    expect(glideSince(run, 30, 150)).toBe(30)
    // A whole glide has passed: the stop is over, also for a playhead that comes back into the stretch after it.
    notePlayedOn(run, 150, 400)
    expect(glideSince(run, 30, 400)).toBe(30)
    expect(glideSince(run, 30, 131)).toBe(30)
  })

  it('shortens the glide only for the play that goes on from the stop: a playhead put elsewhere by hand, or played past the stop’s moment from before it, finds the glide as it was', () => {
    useRunDebug.setState({ stopped: stop() })
    // The scrubber, with nothing played: after the stop and before it.
    expect(glideSince(run, 30, 131)).toBe(30)
    expect(glideSince(run, 30, 100)).toBe(30)
    // Played through the old stop's moment from before it.
    notePlayedOn(run, 110, 125)
    expect(glideSince(run, 30, 125)).toBe(30)
    // Gone on from the stop, put elsewhere, played on from there.
    notePlayedOn(run, 120, 124)
    notePlayedOn(run, 126, 131)
    expect(glideSince(run, 30, 131)).toBe(30)
    // In another run, and for a stop of a run in steps, the glide is as it was.
    notePlayedOn({ id: 'another' } as FactoryRun, 120, 124)
    expect(glideSince({ id: 'another' } as FactoryRun, 30, 124)).toBe(30)
    useRunDebug.setState({ stopped: stop({ beat: 2 }) })
    notePlayedOn(run, 120, 124)
    expect(glideSince(run, 30, 120)).toBe(30)
    expect(glideSince(run, 30, 124)).toBe(30)
  })

  it('reads a stop that a debugger’s step wrote as it reads a breakpoint’s: the run stands there, and the picture is the record’s', () => {
    useRunDebug.setState({ stopped: stop({ why: 'step' }) })
    expect(standsAtStop(run, 120, 3)).toBe(true)
    expect(glideSince(run, 30, 120)).toBe(0)
    expect(standsAtStop(run, 121, 3)).toBe(false)
  })
})

describe('the card that steps a piece of work, put away', () => {
  it('is put away and brought back for the tab, whatever drawing is on the stage', () => {
    expect(useRunDebug.getState().cardAway).toBe(false)
    putCardAway(true)
    expect(useRunDebug.getState().cardAway).toBe(true)
    expect(tab.getItem('superglass.stepCardAway')).toBe('true')
    useDoc.getState().setDocument(drawing())
    expect(useRunDebug.getState().cardAway).toBe(true)
    putCardAway(false)
    expect(useRunDebug.getState().cardAway).toBe(false)
    expect(tab.getItem('superglass.stepCardAway')).toBe('false')
  })

  it('is no breakpoint’s: setting and clearing breakpoints leaves it as it is', () => {
    putCardAway(true)
    setBreakpoints(doc(), ['a'], true)
    clearAllBreakpoints(doc())
    expect(useRunDebug.getState().cardAway).toBe(true)
    putCardAway(false)
  })
})
