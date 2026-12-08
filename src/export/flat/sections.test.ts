import { describe, expect, it } from 'vitest'
import { contentOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { buildFlatDiagram } from './build'
import { collectSections, linkTargets, sectionPageCount, sectionStarts } from './sections'
import { nestedDocument } from './testDiagrams'

const sectionsOf = (doc: ArchDocument, include = true, title = 'Shop') => collectSections(doc, title, (diagram) => buildFlatDiagram(diagram), include)

describe('collectSections', () => {
  it('lists the open diagram, then every diagram inside it, breadth first and each once', () => {
    const sections = sectionsOf(nestedDocument())
    // Orders and Billing share one diagram; the nested one points back at it
    expect(sections.map((s) => s.diagramId)).toEqual([null, 'g_service', 'g_loop'])
    expect(sections.map((s) => s.title)).toEqual(['Shop', 'Inside: Service internals', 'Inside: Worker loop'])
    expect(sections.map((s) => s.name)).toEqual(['Shop', 'Service internals', 'Worker loop'])
    expect(sections.map((s) => s.parent?.diagramId)).toEqual([undefined, null, 'g_service'])
    expect(sections[1].flat.layers.flatMap((l) => l.shapes).map((s) => s.name)).toEqual(['Queue', 'Worker'])
    expect(sections[2].doc.name).toBe('Worker loop')
    expect(sections[2].doc.layers.map((l) => l.name)).toEqual(['Steps', 'Checks'])
  })

  it('goes level by level', () => {
    const doc = nestedDocument()
    // a second diagram at the first level, linked from a shape that is drawn after Orders and Billing
    doc.diagrams!.g_shopper = { id: 'g_shopper', name: 'Shopper journey', ...contentOf(nestedDocument().diagrams!.g_loop) }
    doc.diagrams!.g_shopper.edges = {}
    doc.nodes.shopper.explodesTo = 'g_shopper'
    expect(sectionsOf(doc).map((s) => s.diagramId)).toEqual([null, 'g_service', 'g_shopper', 'g_loop'])
  })

  it('leaves out a diagram in which nothing is drawn: no pages for a shape that was only looked into', () => {
    const doc = nestedDocument()
    doc.diagrams!.g_shopper = { id: 'g_shopper', name: 'Inside Shopper', ...contentOf(nestedDocument().diagrams!.g_loop) }
    doc.diagrams!.g_shopper.nodes = {}
    doc.diagrams!.g_shopper.edges = {}
    doc.nodes.shopper.explodesTo = 'g_shopper'
    const sections = sectionsOf(doc)
    expect(sections.map((s) => s.diagramId)).toEqual([null, 'g_service', 'g_loop'])
    // the shape keeps its mark, and leads nowhere
    const shopper = sections[0].flat.layers.flatMap((l) => l.shapes).find((s) => s.id === 'shopper')!
    expect(shopper.inside?.diagramId).toBe('g_shopper')
    expect(linkTargets(sectionStarts(sections, true, 1)).has('g_shopper')).toBe(false)
    // shapes that are all on hidden layers draw nothing either
    const hidden = nestedDocument()
    for (const layer of hidden.diagrams!.g_loop.layers) layer.visible = false
    expect(sectionsOf(hidden).map((s) => s.diagramId)).toEqual([null, 'g_service'])
    // the diagram that is open always has its pages, empty or not
    const empty = nestedDocument()
    empty.nodes = {}
    empty.edges = {}
    expect(sectionsOf(empty).map((s) => s.diagramId)).toEqual([null])
  })

  it('has only the open diagram when sub-diagrams are not wanted, or there are none', () => {
    expect(sectionsOf(nestedDocument(), false).map((s) => s.diagramId)).toEqual([null])
    const doc = nestedDocument()
    for (const node of Object.values(doc.nodes)) delete node.explodesTo
    expect(sectionsOf(doc).map((s) => s.diagramId)).toEqual([null])
  })

  it('follows only the shapes that are drawn', () => {
    const doc = nestedDocument()
    doc.layers[0].visible = false // Orders and Billing are on it
    expect(sectionsOf(doc).map((s) => s.diagramId)).toEqual([null])
  })

  it('starts from the sub-diagram that is open, with what is on the stage right now', () => {
    useDoc.getState().setDocument(nestedDocument())
    expect(useDoc.getState().enterDiagram('orders')).toBe(true)
    useDoc.getState().updateNode('queue', { label: 'Inbox' }) // an edit made while the sub-diagram is open
    const open = useDoc.getState().doc
    expect(open.openDiagramId).toBe('g_service')

    const sections = sectionsOf(open, true, 'Service internals')
    // the nested diagram points back at the open one, which is not listed twice
    expect(sections.map((s) => s.diagramId)).toEqual(['g_service', 'g_loop'])
    expect(sections.map((s) => s.title)).toEqual(['Service internals', 'Inside: Worker loop'])
    expect(sections[0].flat.name).toBe('Service internals')
    expect(sections[0].flat.layers.flatMap((l) => l.shapes).map((s) => s.name)).toEqual(['Inbox', 'Worker'])
    expect(sections[1].parent).toBe(sections[0])

    // one level deeper, the diagram above is reached through the link back to it, as edited
    expect(useDoc.getState().enterDiagram('worker')).toBe(true)
    const deeper = sectionsOf(useDoc.getState().doc, true, 'Worker loop')
    expect(deeper.map((s) => s.diagramId)).toEqual(['g_loop', 'g_service'])
    expect(deeper[1].flat.layers.flatMap((l) => l.shapes).map((s) => s.name)).toEqual(['Inbox', 'Worker'])
  })
})

describe('page numbers', () => {
  it('counts a page for the diagram and one per layer when it has several', () => {
    const [shop, service, loop] = sectionsOf(nestedDocument())
    expect([shop, service, loop].map((s) => sectionPageCount(s, true))).toEqual([3, 1, 3])
    expect([shop, service, loop].map((s) => sectionPageCount(s, false))).toEqual([1, 1, 1])
  })

  it('knows where each section starts and where each diagram is found', () => {
    const sections = sectionsOf(nestedDocument())
    const starts = sectionStarts(sections, true, 1) // after a title slide
    expect(sections.map((s) => starts.get(s))).toEqual([2, 5, 6])
    expect([...linkTargets(starts)]).toEqual([['g_service', 5], ['g_loop', 6]])
    expect(sections.map((s) => sectionStarts(sections, false, 0).get(s))).toEqual([1, 2, 3])
  })
})
