import { describe, expect, it } from 'vitest'
import { CUT_MS, HOLD_MS, LEAST_LEVEL, LEAST_STRETCH_MS, levelOf, PAUSE_MS, stretchEdges } from './pause'
import type { Edge } from './pause'

/** Feeds a level every 50 ms from `from` for `ms` and gathers what happened, each with its time. */
function feed(edges: ReturnType<typeof stretchEdges>, level: number, from: number, ms: number): [Edge, number][] {
  const seen: [Edge, number][] = []
  for (let at = from; at < from + ms; at += 50) {
    const edge = edges.hear(level, at)
    if (edge) seen.push([edge, at])
  }
  return seen
}

describe('where a stretch begins and ends', () => {
  it('pins the numbers a person feels', () => {
    expect([PAUSE_MS, HOLD_MS, LEAST_STRETCH_MS, LEAST_LEVEL, CUT_MS]).toEqual([900, 1500, 300, 0.02, 25_000])
  })

  it('begins when the level rises and ends after the pause, not before', () => {
    const edges = stretchEdges()
    expect(feed(edges, 0.01, 0, 500)).toEqual([])
    expect(feed(edges, 0.2, 500, 1000)).toEqual([['began', 500]])
    // 850 ms of quiet is a breath inside a sentence; the next word carries the stretch on.
    expect(feed(edges, 0, 1500, 800)).toEqual([])
    expect(feed(edges, 0.2, 2300, 200)).toEqual([])
    expect(feed(edges, 0, 2500, 1000)).toEqual([['ended', 2450 + PAUSE_MS]])
    expect(edges.speaking()).toBe(false)
  })

  it('never hands over a sound shorter than the least length', () => {
    const edges = stretchEdges()
    expect(feed(edges, 0.5, 0, 250)).toEqual([['began', 0]])
    expect(feed(edges, 0, 250, 1000).map(([edge]) => edge)).toEqual(['too-short'])
  })

  it('cuts a stretch with no pause at 25 seconds, and says "too loud" at the second cut in a row', () => {
    const edges = stretchEdges()
    const seen = feed(edges, 0.3, 0, 51_000)
    expect(seen).toEqual([
      ['began', 0],
      ['cut', CUT_MS],
      ['too-loud', 2 * CUT_MS],
    ])
    // The rest after a cut goes whatever its length, and a pause starts the count of cuts again.
    expect(feed(edges, 0, 51_000, 1000).map(([edge]) => edge)).toEqual(['ended'])
    expect(feed(edges, 0.3, 52_000, 26_000).map(([edge]) => edge)).toEqual(['began', 'cut'])
  })

  it('measures a frame by the root of its mean square', () => {
    expect(levelOf(new Float32Array(0))).toBe(0)
    expect(levelOf(new Float32Array([0.5, -0.5, 0.5, -0.5]))).toBeCloseTo(0.5)
  })
})
