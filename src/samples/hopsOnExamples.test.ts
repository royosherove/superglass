import { describe, expect, it } from 'vitest'
import { archHops } from '../geometry/homeLoopArch'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import { betweenFeet, HOP_FLATTEST, HOP_STEEPEST, riseOverFeet } from '../geometry/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { loopsToDraw } from '../scene/homeLoops/sheaves'
import { loadSample, SAMPLES } from './index'

/** Loops that pass more shapes on the examples, as the 3D view draws them: every hop reads as an arch. */

describe('the hops of loops on the examples', () => {
  it('in every example no hop is a spike and none lies flat: each rises less than half the way between its two feet and more than three tenths of it, with either trip as the arch', () => {
    const hopping: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      for (const loop of loopsToDraw(doc, layoutHomeLoops(doc), 1, true)) {
        if (!loop.arch) continue
        for (const trip of ['wayOut', 'wayBack'] as const) {
          for (const [at, hop] of archHops(loop.laid, loop.home, loop.end, loop.arch, loop.passed, trip).entries()) {
            hopping.push(`${id}: ${loop.id}`)
            expect(riseOverFeet(loop.laid, hop), `${id}: hop ${at} of the ${trip} of ${loop.id}`).toBeLessThan(HOP_STEEPEST)
            expect(riseOverFeet(loop.laid, hop), `${id}: hop ${at} of the ${trip} of ${loop.id}`).toBeGreaterThan(HOP_FLATTEST)
          }
        }
      }
    }
    // The testing example of loops through shapes: four loops of two hops each.
    expect(hopping).toEqual(['h_merge', 'h_merge', 'h_approve', 'h_approve', 'h_ship', 'h_ship', 'h_answer', 'h_answer'].map((id) => `loops-through: ${id}`))
  })

  it('on the example of loops through shapes the short hop from "Check" to "Merge" rises 49 over the 106 between its feet and the long one before it 95 over 222: every hop of the example between 0.42 and 0.47 of the way between its feet', () => {
    const doc = loadSample('loops-through') as ArchDocument
    const said: number[][] = []
    for (const loop of loopsToDraw(doc, layoutHomeLoops(doc), 1, true)) {
      for (const trip of ['wayOut', 'wayBack'] as const) {
        for (const hop of loop.arch ? archHops(loop.laid, loop.home, loop.end, loop.arch, loop.passed, trip) : []) {
          said.push([Math.round(betweenFeet(loop.laid, hop.outside)), Math.round(hop.heights.rise)])
          expect(riseOverFeet(loop.laid, hop)).toBeGreaterThan(0.42)
          expect(riseOverFeet(loop.laid, hop)).toBeLessThan(0.47)
        }
      }
    }
    expect(said).toEqual([[222, 95], [106, 49], [199, 87], [199, 87], [168, 74], [168, 74], [121, 56], [121, 56]])
  })
})
