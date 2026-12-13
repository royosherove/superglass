import { describe, expect, it } from 'vitest'
import { layerElevation } from '../../model/layers'
import { asDrawn, withStageGaps } from '../../model/stageGaps'
import { storeys } from '../../model/testing/drawing'
import type { ArchDocument } from '../../model/types'
import { diagramOf } from './director'

/** The diagram of a scope with how high its layers stand, in their order. */
function standing(doc: ArchDocument, scope: string): { diagram: ArchDocument; heights: number[] } {
  const diagram = diagramOf(doc, scope)
  if (!diagram) throw new Error(`no diagram for the scope "${scope}"`)
  return { diagram, heights: diagram.layers.map((layer) => layerElevation(diagram, layer.id)) }
}

describe('the diagram of a scope while the stage carries room under its layers', () => {
  it('is without that room and stands as it is drawn, but for the main diagram while that is the open one', () => {
    const main = withStageGaps(storeys(), { mid: 120, top: 40 })
    expect(standing(main, '').diagram).toBe(main)
    expect(standing(main, '').heights).toEqual([-240, 120, 400])
    const within = standing(main, 'b')
    expect(asDrawn(within.diagram)).toBe(within.diagram)
    expect(within.heights).toEqual([-240, 0, 240])

    const inside = withStageGaps(storeys(true), { mid: 120, top: 40 })
    for (const scope of ['', 'b']) {
      const { diagram, heights } = standing(inside, scope)
      expect(asDrawn(diagram), `scope "${scope}"`).toBe(diagram)
      expect(heights, `scope "${scope}"`).toEqual([-240, 0, 240])
    }
  })
})
