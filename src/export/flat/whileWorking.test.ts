import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { buildFlatDiagram } from './build'
import { planSection } from './pages'
import type { DiagramSection } from './sections'
import { crowdedDocument, gridDocument } from './testDiagrams'

/**
 * `whileWorking`: the flat diagram and its pages ask a function that they are handed before each thing that
 * they work on, and end with what it throws.
 */

const STOP = new Error('stop here')
/** A page of a deck, in inches, and the points of an inch. */
const ROOM = { width: 12, height: 5.5 }
const POINTS = 72

function sectionOf(doc: ArchDocument): DiagramSection {
  return { diagramId: null, name: doc.name, title: doc.name, doc, flat: buildFlatDiagram(doc), parent: null }
}

/** How often the pages of a section ask, and what they answer. */
function pagesAsked(section: DiagramSection, perLayer: boolean): { asked: number; pages: number } {
  let asked = 0
  const pages = planSection(section, perLayer, ROOM, POINTS, section.flat, () => void asked++).length
  return { asked, pages }
}

describe('whileWorking: the flat diagram asks before each shape and each connector', () => {
  it('asks once for each shape, once for each connector, and hands the function to the router', () => {
    let asked = 0
    const flat = buildFlatDiagram(gridDocument(30, 30), { whileWorking: () => void asked++ })
    expect(flat.layers[0].shapes).toHaveLength(30)
    // The router asks three times a connector (geometry/routing.whileWorking.test.ts).
    expect(asked).toBe(30 + 30 + 3 * 30)
  })

  it.each([1, 31, 150])('ends with what the function throws at asking %i', (at) => {
    let asked = 0
    const whileWorking = (): void => {
      if (++asked === at) throw STOP
    }
    expect(() => buildFlatDiagram(gridDocument(30, 30), { whileWorking })).toThrow(STOP)
    expect(asked).toBe(at)
  })
})

describe('whileWorking: the pages of a diagram ask before each page and each part', () => {
  it('asks more often for a diagram that is laid out in parts and layer by layer than for one page', () => {
    const one = pagesAsked(sectionOf(gridDocument(4, 3)), false)
    expect(one).toEqual({ asked: 1, pages: 1 })
    const crowded = sectionOf(crowdedDocument(200, 0))
    const whole = pagesAsked(crowded, false)
    expect(whole.pages).toBeGreaterThan(2)
    expect(whole.asked).toBeGreaterThanOrEqual(whole.pages)
    expect(pagesAsked(crowded, true).asked).toBeGreaterThan(whole.asked)
  })

  it('asks for each connector whose label it looks for among the parts', () => {
    const plain = crowdedDocument(200, 0)
    const labelled = crowdedDocument(200, 0)
    for (const edge of Object.values(labelled.edges)) edge.label = 'carries'
    expect(pagesAsked(sectionOf(labelled), false).asked).toBeGreaterThanOrEqual(pagesAsked(sectionOf(plain), false).asked + 200)
  })

  it('ends with what the function throws, at its first asking and at its last', () => {
    const section = sectionOf(crowdedDocument(200, 0))
    const { asked: whole } = pagesAsked(section, true)
    for (const at of [1, whole]) {
      let asked = 0
      const whileWorking = (): void => {
        if (++asked === at) throw STOP
      }
      expect(() => planSection(section, true, ROOM, POINTS, section.flat, whileWorking)).toThrow(STOP)
    }
  })
})
