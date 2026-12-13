import { describe, expect, it } from 'vitest'
import { archPoints } from '../geometry/homeLoopArch'
import { goesRoundItsPair, layoutHomeLoops } from '../geometry/homeLoopLayout'
import { leanOf } from '../geometry/testing/homeLoops'
import { createHomeLoop, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, ID } from '../model/types'
import { piecesOfHalf } from '../scene/homeLoops/drawn'
import { loopsToDraw } from '../scene/homeLoops/sheaves'
import { loadSample, SAMPLES } from './index'

/** Loops on the examples as the 3D view draws them: every arch stands in an upright plane. */

/**
 * The example with more loops than its own: one from each shape to the next shape of the document, and one from
 * the first shape of each layer to the first of the layer above, wherever the rules of a loop allow one.
 */
function withMoreLoops(doc: ArchDocument): ArchDocument {
  const shapes = Object.keys(doc.nodes)
  const firstOf = doc.layers.map((layer) => shapes.find((id) => doc.nodes[id].layerId === layer.id))
  const pairs: [ID | undefined, ID | undefined][] = [...shapes.map((id, at): [ID, ID | undefined] => [id, shapes[at + 1]]), ...firstOf.map((id, at): [ID | undefined, ID | undefined] => [id, firstOf[at + 1]])]
  pairs.forEach(([home, end], at) => {
    const loop = home && end ? createHomeLoop(doc, { id: `walked_${at}`, home, end }, doc) : null
    if (loop) putHomeLoop(doc, loop)
  })
  return doc
}

describe('the arches of loops on the examples', () => {
  it('in every example every arch stands upright', () => {
    let arches = 0
    for (const { id } of SAMPLES) {
      const doc = withMoreLoops(loadSample(id) as ArchDocument)
      for (const { laid, home, end, arch } of loopsToDraw(doc, layoutHomeLoops(doc), 1, true)) {
        // A loop round its pair winds with its ring, and a way back that never comes out has no arch.
        const points = arch && !goesRoundItsPair(home, end) ? archPoints(laid, home, end, arch, Math.PI / piecesOfHalf(laid), 'wayBack') : []
        if (points.length === 0) continue
        arches++
        expect(leanOf(points), `${id}: from ${home.id} to ${end.id}`).toBeLessThan(0.01)
      }
    }
    expect(arches).toBeGreaterThan(SAMPLES.length)
  })
})
