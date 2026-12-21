import { describe, expect, it } from 'vitest'
import { readRun, simulate } from '../factory/engine'
import type { RunFrame, RunReader } from '../factory/engine'
import { doorway, heldByTimer, waitingPlace, waitInLine } from '../factory/engine/testcases'
import type { CaseSpec, ScenarioSpec } from '../factory/engine/testcases'
import { factory, scenario } from '../factory/engine/testkit'
import type { StationId } from '../model/types'
import { afterRing, afterShare, arrivingAt, atWork, beatAt, lastShownAtWork, ownShapes, restBeat, ringGone, shownAtWork, workedSince, workingLook } from './working'

/** A fixture of the engine worked out: its reader, and the picture of a diagram of it at a moment. */
function worked(spec: CaseSpec & { scenario?: ScenarioSpec }): { reader: RunReader; at: (time: number, scope?: StationId) => RunFrame } {
  const graph = factory(spec.shapes, spec.connectors, spec.inner)
  const reader = readRun(simulate(graph, scenario(spec.scenario)), graph)
  return { reader, at: (time, scope = '') => reader.frameAt({ at: 'time', time, glide: 0 }, { scope }) }
}

const HOUR = 3600
/** The figures a person sees, as the brief gives them: a ring fades through 0.6 s of watching; a beat lasts 1.2 s; three beats play at rest. */
const LEAST = 0.6
const BEAT = 1.2
const REST_BEATS = 3

describe('a shape is at work', () => {
  it('while a piece of work is worked on there, with others in line or without', () => {
    // Three tickets for a desk that takes one at a time: at 50 s one is at work and two stand in line.
    const desk = worked(waitInLine()).at(50).stations.get('desk')
    expect(desk).toMatchObject({ working: 1, waiting: 2 })
    expect(atWork(desk ?? null)).toBe(true)
  })

  it('not while work only waits there', () => {
    // Two requests wait in an inbox over a weekend for a reviewer who is closed.
    const inbox = worked(waitingPlace()).at(20 * HOUR).stations.get('inbox')
    expect(inbox).toMatchObject({ working: 0, waiting: 2 })
    expect(atWork(inbox ?? null)).toBe(false)
  })

  it('not while work is only held there', () => {
    // Two files are held by a timer for ten minutes.
    const pause = worked(heldByTimer()).at(300).stations.get('pause')
    expect(pause).toMatchObject({ working: 0, held: 2 })
    expect(atWork(pause ?? null)).toBe(false)
  })

  it('while work is in the diagram inside it, and inside, the shape the work is at', () => {
    // The change is compiled inside "Build" from the start, for 40 s.
    const run = worked(doorway())
    const outside = run.at(20).stations.get('first')
    expect(outside?.inside).toBe(1)
    expect(atWork(outside ?? null)).toBe(true)
    expect(atWork(run.at(20, 'first').stations.get('build') ?? null)).toBe(true)
    expect(atWork(run.at(20, 'first').stations.get('test') ?? null)).toBe(false)
  })

  it('not where the picture has nothing of the shape', () => {
    expect(atWork(null)).toBe(false)
  })
})

describe('work was done at a shape between two pictures', () => {
  it('where a visit that worked ended in between', () => {
    // The desk's third ticket is done at 300 s: at 310 s the desk is at work no more.
    const run = worked(waitInLine())
    expect(atWork(run.at(310).stations.get('desk') ?? null)).toBe(false)
    expect(run.at(310).stations.get('desk')?.finished).toBeGreaterThan(run.at(290).stations.get('desk')?.finished ?? 0)
    expect(workedSince(run.reader, 'desk', 290, 310)).toBe(true)
    expect(workedSince(run.reader, 'desk', 310, 400)).toBe(false)
  })

  it('not where the visit that ended only waited', () => {
    // On Monday at 09:00, 65 h in, the reviewer takes the first request out of the inbox.
    const run = worked(waitingPlace())
    expect(run.at(66 * HOUR).stations.get('inbox')?.finished).toBeGreaterThan(run.at(64 * HOUR).stations.get('inbox')?.finished ?? 0)
    expect(workedSince(run.reader, 'inbox', 64 * HOUR, 66 * HOUR)).toBe(false)
  })

  it('not where the visit that ended was only held', () => {
    // The timer lets both files go at 600 s.
    const run = worked(heldByTimer())
    expect(run.at(610).stations.get('pause')?.finished).toBeGreaterThan(run.at(590).stations.get('pause')?.finished ?? 0)
    expect(workedSince(run.reader, 'pause', 590, 610)).toBe(false)
  })

  it('not where the visit that ended had no length', () => {
    // The first ticket reaches "Done" at 100 s, and that shape takes no time.
    const run = worked(waitInLine())
    expect(run.at(110).stations.get('out')?.finished).toBeGreaterThan(run.at(90).stations.get('out')?.finished ?? 0)
    expect(workedSince(run.reader, 'out', 90, 110)).toBe(false)
  })
})

describe('the ring a shape keeps after its work', () => {
  it('is the faint one from the moment the work ends, a little over half of a steady ring at work, and is gone after 0.6 s of watching', () => {
    expect(afterRing(0)).toBe(0.55)
    expect(afterRing(LEAST / 2)).toBeCloseTo(0.275, 12)
    expect(afterRing(LEAST - 0.001)).toBeGreaterThan(0)
    expect(afterRing(LEAST)).toBe(0)
    expect(afterRing(10)).toBe(0)
  })

  it('is never as strong as the ring of a shape at work, which is whole', () => {
    for (let since = 0; since < LEAST; since += 0.05) expect(afterRing(since)).toBeLessThan(workingLook({ working: 1 }, 0, false, false)?.strength ?? 0)
  })

  it('is none for a shape that was never seen at work', () => {
    expect(afterRing(Number.POSITIVE_INFINITY)).toBe(0)
    expect(afterRing(-1)).toBe(0)
  })

  it('is a share of that moment that goes down evenly from 1 to none: a sixtieth of a second takes a thirty-sixth of it', () => {
    expect(afterShare(0)).toBe(1)
    expect(afterShare(LEAST / 2)).toBeCloseTo(0.5, 12)
    expect(afterShare(LEAST)).toBe(0)
    expect(afterShare(-1)).toBe(0)
    for (let since = 0; since + 1 / 60 < LEAST; since += 1 / 60) expect(afterShare(since) - afterShare(since + 1 / 60)).toBeCloseTo(1 / 36, 9)
    for (const since of [0, 0.1, 0.35, 0.59]) expect(afterRing(since)).toBe(0.55 * afterShare(since))
  })

  it('is gone 0.6 s after the shape was last shown at work: after its work, or after the beat its work is shown for, whichever is later', () => {
    expect(ringGone(undefined, undefined)).toBe(Number.NEGATIVE_INFINITY)
    expect(ringGone(7, undefined)).toBeCloseTo(7 + LEAST, 12)
    expect(ringGone(undefined, 7)).toBeCloseTo(7 + BEAT + LEAST, 12)
    expect(ringGone(7.02, 7)).toBeCloseTo(7 + BEAT + LEAST, 12)
    expect(ringGone(9, 7)).toBeCloseTo(9 + LEAST, 12)
    for (const [last, began] of [[7, undefined], [7.02, 7], [9, 7]] as const) {
      const gone = ringGone(last, began)
      expect(afterRing(gone - 0.001 - lastShownAtWork(last, began, gone - 0.001)!)).toBeGreaterThan(0)
      expect(afterRing(gone + 0.001 - lastShownAtWork(last, began, gone + 0.001)!)).toBe(0)
    }
  })
})

describe('work that a picture has shown is shown for one whole beat', () => {
  const BEAT = 1.2

  it('a shape is shown at work from the picture that first showed its work until one beat after it, and no longer', () => {
    expect(shownAtWork(10, 10)).toBe(true)
    expect(shownAtWork(10, 10.02)).toBe(true)
    expect(shownAtWork(10, 10 + BEAT - 0.001)).toBe(true)
    expect(shownAtWork(10, 10 + BEAT + 0.001)).toBe(false)
    expect(shownAtWork(10, 20)).toBe(false)
  })

  it('a shape no picture has shown at work is not shown: work that fell between two pictures keeps the faint ring alone', () => {
    expect(shownAtWork(undefined, 10)).toBe(false)
    // A clock that went back knows nothing of work that began after it.
    expect(shownAtWork(10, 9)).toBe(false)
  })

  it('the ring fades from the end of that beat, or from the end of the work where the work outlasts it', () => {
    // Work of a fiftieth of a second: while its beat plays the shape was last shown now; after it, at the beat's end.
    expect(lastShownAtWork(10.02, 10, 10.5)).toBe(10.5)
    expect(lastShownAtWork(10.02, 10, 12)).toBe(10 + BEAT)
    expect(afterRing(12 - lastShownAtWork(10.02, 10, 12)!)).toBe(0)
    expect(afterRing(10 + BEAT + LEAST / 2 - lastShownAtWork(10.02, 10, 10 + BEAT + LEAST / 2)!)).toBeCloseTo(0.275, 9)
    // Work of five seconds: from where it ended.
    expect(lastShownAtWork(15, 10, 15.3)).toBe(15)
    // Work no picture showed: from where the stage noted it. A shape that never worked: never.
    expect(lastShownAtWork(10.02, undefined, 12)).toBe(10.02)
    expect(lastShownAtWork(undefined, undefined, 12)).toBeUndefined()
    expect(lastShownAtWork(undefined, 10, 10.5)).toBe(10.5)
  })

  it('the cases generated: whatever the length of the work, the whole ring is shown for one beat at the least, without a gap, and the faint one for 0.6 s after it', () => {
    const FRAME = 1 / 60
    for (const length of [0, 0.005, 0.019, 0.1, 0.217, 0.6, 1.19, 1.2, 1.21, 3]) {
      const began = 4
      const ended = began + length
      let whole = 0
      let faint = 0
      let gaps = 0
      let after = false
      for (let now = began; now < began + 8; now += FRAME) {
        const atWorkNow = now <= ended
        const shown = atWorkNow || shownAtWork(began, now)
        const left = shown ? 0 : afterRing(now - lastShownAtWork(Math.min(now, ended), began, now)!)
        if (shown) {
          whole++
          if (after) gaps++
        } else {
          after = true
          if (left > 0) faint++
        }
      }
      expect(whole * FRAME, `work of ${length} s`).toBeGreaterThanOrEqual(BEAT - FRAME)
      expect(whole * FRAME, `work of ${length} s`).toBeLessThanOrEqual(Math.max(BEAT, length) + 2 * FRAME)
      expect(faint * FRAME, `work of ${length} s`).toBeCloseTo(LEAST, 1)
      expect(gaps, `work of ${length} s`).toBe(0)
    }
  })
})

describe('the shapes that work on the piece of work in hand', () => {
  it('are the shapes at which that piece is worked on, not those where it waits', () => {
    const { resting } = worked(waitInLine()).at(50)
    const atDesk = resting.find((item) => item.doing === 'working')
    const inLine = resting.find((item) => item.doing === 'waiting')
    expect(atDesk && inLine && atDesk.case !== inLine.case).toBe(true)
    expect([...ownShapes(resting, atDesk?.case ?? null)]).toEqual(['desk'])
    expect([...ownShapes(resting, inLine?.case ?? null)]).toEqual([])
  })

  it('are the shape that holds the diagram the piece is in', () => {
    const { resting } = worked(doorway()).at(20)
    expect([...ownShapes(resting, resting[0].case)]).toEqual(['first'])
  })

  it('are none with no piece in hand', () => {
    expect(ownShapes(worked(waitInLine()).at(50).resting, null).size).toBe(0)
  })
})

describe('the shapes a piece of work is still drawn on its way to', () => {
  /** Three tickets set out for the desk at 0: drawn with a glide of 4 s, a second later all three are still on the connector. */
  const onTheWay = () => worked(waitInLine()).reader.frameAt({ at: 'time', time: 1, glide: 4 })
  const ends: Record<string, { from: string; to: string }> = { a: { from: 'src', to: 'desk' }, b: { from: 'desk', to: 'out' } }
  const endOf = (edgeId: string, back: boolean) => (back ? ends[edgeId]?.from : ends[edgeId]?.to)

  it('are where its tiles on a connector arrive: the picture counts it there and draws it at none', () => {
    const { moving, resting, stations } = onTheWay()
    expect(moving).toHaveLength(3)
    expect(resting).toHaveLength(0)
    expect(stations.get('desk')).toMatchObject({ working: 1, waiting: 2 })
    expect(arrivingAt(moving, moving[0].case, endOf)).toEqual(['desk'])
  })

  it('are the shape a connector comes from for an answer on its way back', () => {
    const [tile] = onTheWay().moving
    expect(arrivingAt([{ ...tile, back: true }], tile.case, endOf)).toEqual(['src'])
  })

  it('are none for another piece, for no piece and for a connector the drawing does not have', () => {
    const { moving } = onTheWay()
    expect(arrivingAt(moving, -5, endOf)).toEqual([])
    expect(arrivingAt(moving, null, endOf)).toEqual([])
    expect(arrivingAt(moving, moving[0].case, () => undefined)).toEqual([])
  })
})

describe('the ring of a shape', () => {
  const working = { working: 1 }
  const idle = { working: 0 }

  it('is whole and beats at every shape at work while no piece of work is in hand', () => {
    expect(workingLook(working, 0, false, false)).toEqual({ own: false, strength: 1, beats: true })
  })

  it('beats at the shape that works on the piece in hand, and stands steady at the others at work', () => {
    expect(workingLook(working, 0, true, true)).toEqual({ own: true, strength: 1, beats: true })
    expect(workingLook(working, 0, false, true)).toEqual({ own: false, strength: 1, beats: false })
  })

  it('is whole while the shape works, whatever it kept of an earlier visit', () => {
    expect(workingLook(working, 0.3, false, false)?.strength).toBe(1)
  })

  it('is the faint one after the work: it never beats', () => {
    expect(workingLook(idle, 0.3, false, false)).toEqual({ own: false, strength: 0.3, beats: false })
  })

  it('is none at a shape that neither works nor has just worked, with a picture of the shape and without one', () => {
    expect(workingLook(idle, 0, false, false)).toBeUndefined()
    expect(workingLook(null, 0, false, false)).toBeUndefined()
  })

  it('is the faint one where no picture has the shape and something has just happened at it: a live event with no run on the stage', () => {
    expect(workingLook(null, 0.3, false, false)).toEqual({ own: false, strength: 0.3, beats: false })
  })
})

describe('the beat', () => {
  it('is at its top where it begins and ends, and at its foot half way', () => {
    expect(beatAt(0)).toBe(1)
    expect(beatAt(BEAT / 2)).toBeCloseTo(0, 12)
    expect(beatAt(BEAT / 4)).toBeCloseTo(0.5, 12)
    expect(beatAt(BEAT)).toBeCloseTo(1, 12)
  })

  it('is not the rhythm of the sign of a wait, which beats every 1.6 s: half way through one of those it is not at its foot', () => {
    expect(beatAt(1.6 / 2)).toBeGreaterThan(0.2)
    expect(beatAt(1.6)).toBeLessThan(0.8)
  })

  it('plays three times once the picture has come to rest, then stands at its fullest', () => {
    const end = REST_BEATS * BEAT
    expect(restBeat(BEAT / 2)).toBeCloseTo(0, 12)
    expect(restBeat(BEAT * 2.5)).toBeCloseTo(0, 12)
    expect(restBeat(end - 0.01)).toBeLessThan(1)
    expect(restBeat(end)).toBe(1)
    expect(restBeat(end + 60)).toBe(1)
  })

  it('is under 1 for as long as it plays, at the very top of a beat too: 1 says that it stands', () => {
    for (const seconds of [0, BEAT, 2 * BEAT]) {
      expect(restBeat(seconds)).toBeLessThan(1)
      expect(restBeat(seconds)).toBeGreaterThan(0.999)
    }
  })
})
