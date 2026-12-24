import { describe, expect, it } from 'vitest'
import { zoneTitle } from '../geometry/zoneTitle'
import { radiusDrawn } from '../model/radiusWord'
import type { ArchDocument, DiagramContent } from '../model/types'
import { loadSample, SAMPLES } from './index'

/** A drawing and every diagram inside it. */
const contentsOf = (doc: ArchDocument): DiagramContent[] => [doc, ...Object.values(doc.diagrams ?? {})]

describe('the title of a zone, over the examples', () => {
  it('lies in every zone of every example where it lay: asked with the style of the zone, the answer is that of a zone with no radius', () => {
    let zones = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      if (!doc) throw new Error(`no example ${id}`)
      for (const node of contentsOf(doc).flatMap((content) => Object.values(content.nodes))) {
        if (node.kind !== 'zone') continue
        zones += 1
        const { width } = node.size
        const { fontSize } = node.style
        for (const sign of [0, 27]) {
          expect(zoneTitle({ width, fontSize, radius: radiusDrawn(node.kind, node.size, node.style) }, sign), `${id} ${node.id}`).toEqual(zoneTitle({ width, fontSize }, sign))
        }
      }
    }
    expect(zones).toBeGreaterThan(100)
  })
})
