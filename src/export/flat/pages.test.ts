import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { buildFlatDiagram } from './build'
import { backPage, MAX_NAME_POINTS, MIN_NAME_POINTS, planPages, planSection } from './pages'
import type { PagePlan } from './pages'
import { collectSections } from './sections'
import type { DiagramSection } from './sections'
import type { FlatConnector, FlatDiagram } from './types'

/** The room for a diagram on a 16:9 slide, in inches, and on a slide-sized PDF page, in points. */
const SLIDE = { width: 12.433, height: 6.15 }
const PAGE = { width: 900, height: 446 }

function docWith(nodes: NodeItem[]): ArchDocument {
  const doc = createDocument('Pages')
  for (const n of nodes) doc.nodes[n.id] = { ...n, layerId: n.layerId === 'x' ? doc.layers[0].id : n.layerId }
  return doc
}

/** `columns` by `rows` boxes with names of 15 units, 400 apart across and 300 down. */
function boxes(columns: number, rows: number, layerId = 'x', dx = 0): NodeItem[] {
  const nodes: NodeItem[] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) nodes.push(createNode({ id: `n${layerId}${r}_${c}`, layerId, x: dx + c * 400, z: r * 300, label: `Box ${r}.${c}` }))
  return nodes
}

const fit = (flat: FlatDiagram, room: { width: number; height: number }) => Math.min(room.width / flat.bounds.width, room.height / flat.bounds.height)
/** The size the usual names (15 units) have on a page, in points. */
const namePoints = (plan: PagePlan, pointsPerUnit: number) => 15 * plan.scale * pointsPerUnit
const shapeCount = (plan: PagePlan) => plan.flat.layers.reduce((n, l) => n + l.shapes.length, 0)

describe('planPages', () => {
  it('keeps a diagram that can be read on one page on one page, fitted to it', () => {
    const flat = buildFlatDiagram(docWith(boxes(5, 3)))
    const plans = planPages(flat, 'Five by three', SLIDE, 72)
    expect(plans).toHaveLength(1)
    expect(plans[0]).toEqual({ flat, title: 'Five by three', scale: fit(flat, SLIDE), readable: true })
    expect(namePoints(plans[0], 72)).toBeGreaterThan(MIN_NAME_POINTS)
    expect(namePoints(plans[0], 72)).toBeLessThan(MAX_NAME_POINTS)
  })

  it('does not blow a diagram of a shape or two up to fill the page', () => {
    const flat = buildFlatDiagram(docWith(boxes(2, 1)))
    // fitted to the slide, the names of these two boxes would be well over 20 points
    expect(15 * fit(flat, SLIDE) * 72).toBeGreaterThan(20)
    const [slide, ...more] = planPages(flat, 'Two', SLIDE, 72)
    expect(more).toEqual([])
    expect(namePoints(slide, 72)).toBeCloseTo(MAX_NAME_POINTS, 9)
    expect(slide.readable).toBe(true)
    // the same on a PDF page, whose units are points
    expect(namePoints(planPages(flat, 'Two', PAGE, 1)[0], 1)).toBeCloseTo(MAX_NAME_POINTS, 9)
  })

  it('keeps a diagram whole when its names come within a fifth of the smallest size', () => {
    // seven boxes across: fitted to the slide the names are a little under 6 points, and over 5
    const flat = buildFlatDiagram(docWith(boxes(7, 2)))
    const whole = 15 * fit(flat, SLIDE) * 72
    expect(whole).toBeLessThan(MIN_NAME_POINTS)
    expect(whole).toBeGreaterThan(MIN_NAME_POINTS / 1.2)
    const plans = planPages(flat, 'Seven', SLIDE, 72)
    expect(plans).toHaveLength(1)
    // readable: a deck holds the names on such a slide at the smallest size
    expect(plans[0]).toMatchObject({ flat, title: 'Seven', scale: fit(flat, SLIDE), readable: true })
  })

  it('shows a diagram that is too large whole first, then in parts that are all at one scale', () => {
    const flat = buildFlatDiagram(docWith(boxes(12, 8)))
    expect(15 * fit(flat, SLIDE) * 72).toBeLessThan(4)
    const [overview, ...parts] = planPages(flat, 'Large', SLIDE, 72)
    // the overview: the whole diagram, fitted, not something to read names on
    expect(overview).toEqual({ flat, title: 'Large', scale: fit(flat, SLIDE), readable: false, overview: true })
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.map((p) => p.title)).toEqual(parts.map((_, i) => `Large (part ${i + 1} of ${parts.length})`))
    expect(parts.reduce((n, p) => n + shapeCount(p), 0)).toBe(96)
    for (const part of parts) {
      expect(part.overview).toBeUndefined()
      expect(part.readable).toBe(true)
      // one scale for all: a box is as large on one part as on the next, and nothing is drawn larger than fits
      expect(part.scale).toBeCloseTo(parts[0].scale, 12)
      expect(part.scale).toBeLessThanOrEqual(fit(part.flat, SLIDE) + 1e-12)
      expect(namePoints(part, 72)).toBeGreaterThanOrEqual(MIN_NAME_POINTS - 1e-9)
    }
    // the common scale is that of the part with the least room
    expect(parts[0].scale).toBeCloseTo(Math.min(...parts.map((p) => fit(p.flat, SLIDE))), 12)
  })

  it('gives a lone shape no page of its own when it can nearly be read with the part next to it', () => {
    // two blocks of nine boxes far apart, and a single box between them: 1300 past the left block
    const lone = createNode({ id: 'lone', layerId: 'x', x: 2100, z: 0, label: 'Alone' })
    const flat = buildFlatDiagram(docWith([...boxes(3, 3), lone, ...boxes(3, 3, 'x', 3800).map((n) => ({ ...n, id: `far${n.id}` }))]))
    const [overview, ...parts] = planPages(flat, 'Sparse', SLIDE, 72)
    expect(overview.overview).toBe(true)
    // held to 6 points the single box would be a page of its own; within a fifth of it, it joins the left block
    expect(parts.map(shapeCount)).toEqual([10, 9])
    expect(parts[0].flat.layers[0].shapes.map((s) => s.id)).toContain('lone')
    for (const part of parts) {
      // one scale for both, that of the part that took the box in: a little under 6 points, and still readable
      expect(part.scale).toBeCloseTo(fit(parts[0].flat, SLIDE), 12)
      expect(namePoints(part, 72)).toBeLessThan(MIN_NAME_POINTS)
      expect(namePoints(part, 72)).toBeGreaterThanOrEqual(MIN_NAME_POINTS / 1.2)
      expect(part.readable).toBe(true)
    }
  })

  it('plans a section as the diagram and then its layers from the top down, each layer in parts when it needs them', () => {
    const doc = createDocument('Layers')
    const upper = createLayer('Upper', 1)
    doc.layers.push(upper)
    for (const n of [...boxes(12, 8, doc.layers[0].id), ...boxes(2, 1, upper.id, 6000)]) doc.nodes[n.id] = n
    const flat = buildFlatDiagram(doc)
    const section: DiagramSection = { diagramId: null, name: 'Layers', title: 'Layers', doc, flat, parent: null }
    const plans = planSection(section, true, PAGE, 1)
    const titles = plans.map((p) => p.title)
    const parts = titles.filter((t) => t.startsWith('Layers (part')).length
    expect(parts).toBeGreaterThan(1)
    const lower = titles.filter((t) => t.startsWith('Layer 1 (part')).length
    expect(lower).toBeGreaterThan(1)
    expect(titles).toEqual([
      'Layers',
      ...Array.from({ length: parts }, (_, i) => `Layers (part ${i + 1} of ${parts})`),
      // two boxes in the far corner of a large diagram: one page, framed on the layer itself
      'Upper',
      'Layer 1',
      ...Array.from({ length: lower }, (_, i) => `Layer 1 (part ${i + 1} of ${lower})`),
    ])
    const upperPage = plans[titles.indexOf('Upper')]
    expect(upperPage.chip).toBe(flat.layers[1].color)
    expect(upperPage.flat.bounds.width).toBeLessThan(1000)
    expect(namePoints(upperPage, 1)).toBeCloseTo(MAX_NAME_POINTS, 9)
    // without pages per layer: the diagram alone
    expect(planSection(section, false, PAGE, 1).map((p) => p.title)).toEqual(titles.slice(0, parts + 1))
  })

  it('leads "Back" to the part that shows the shape, not to the overview before it', () => {
    const doc = docWith(boxes(12, 8))
    const flat = buildFlatDiagram(doc)
    const last = flat.layers[0].shapes.find((s) => s.id === 'nx7_11') as FlatDiagram['layers'][0]['shapes'][0]
    last.inside = { diagramId: 'g_inner', diagramName: 'Inner', x: 0, y: 0, radius: 8, parts: [{ role: 'plate', path: [], fill: null, stroke: null, strokeWidth: 0, dash: null }] }
    const parent: DiagramSection = { diagramId: null, name: 'Outer', title: 'Outer', doc, flat, parent: null }
    const child: DiagramSection = { diagramId: 'g_inner', name: 'Inner', title: 'Inside: Inner', doc, flat, parent }
    const plans = new Map([[parent, planPages(flat, 'Outer', SLIDE, 72)]])
    const starts = new Map([[parent, 2]])
    const index = (plans.get(parent) as PagePlan[]).findIndex((p) => !p.overview && p.flat.layers[0].shapes.some((s) => s.id === 'nx7_11'))
    expect(index).toBeGreaterThan(1)
    expect(backPage(child, plans, starts)).toBe(2 + index)
    expect(backPage(parent, plans, starts)).toBeNull()
  })
})

describe('the pages of the layers of a diagram that is on one page', () => {
  const sectionOf = (doc: ArchDocument): DiagramSection => ({ diagramId: null, name: doc.name, title: doc.name, doc, flat: buildFlatDiagram(doc), parent: null })
  /** What decides where a page draws a shape and how large, and how small a deck lets its names be. */
  const drawnAs = (plan: PagePlan) => ({ bounds: plan.flat.bounds, scale: plan.scale, readable: plan.readable })

  it.each([
    ['a slide', SLIDE, 72],
    ['a PDF page', PAGE, 1],
  ] as const)('draws each layer in the frame and at the scale of the whole diagram on %s', (_, room, pointsPerUnit) => {
    const doc = createDocument('Desk')
    const people = createLayer('People', 1)
    doc.layers.push(people)
    const writers = ['Writer', 'Reviewer'].map((label, i) => createNode({ id: `p${i}`, layerId: people.id, kind: 'person', x: i * 400, label }))
    for (const n of [...boxes(2, 1, doc.layers[0].id), ...writers]) doc.nodes[n.id] = n
    const section = sectionOf(doc)
    // the case: the names of a person are set smaller than those of a box, so each layer alone has a scale of its own
    expect(section.flat.layers.map((layer) => layer.shapes[0].label?.fontSize)).toEqual([15, 13])
    expect(planPages(section.flat, 'Desk', room, pointsPerUnit)[0].scale).not.toBeCloseTo(planPages({ ...section.flat, layers: [section.flat.layers[0]] }, 'Boxes', room, pointsPerUnit)[0].scale, 6)

    const [whole, ...layers] = planSection(section, true, room, pointsPerUnit)
    expect(layers.map((plan) => plan.title)).toEqual(['People', 'Layer 1'])
    for (const plan of layers) {
      expect(plan.flat.layers).toHaveLength(1)
      expect(plan.chip).toBe(plan.flat.layers[0].color)
      expect(drawnAs(plan)).toEqual(drawnAs(whole))
    }
  })

  // Planned alone, such a layer is framed on itself (its two shapes side by side) or cut into parts (far apart).
  it.each([
    ['side by side', 400],
    ['far apart', 2400],
  ] as const)('gives a layer whose names are smaller than the usual ones of the diagram one page, as the diagram has: two shapes %s', (_, apart) => {
    const doc = createDocument('Print')
    const upper = createLayer('Upper', 1)
    doc.layers.push(upper)
    const notes = [0, apart].map((x, i) => createNode({ id: `s${i}`, layerId: doc.layers[0].id, x, z: 600, label: `Note ${i}`, style: { fontSize: 12 } }))
    for (const n of [...boxes(7, 2, upper.id), ...notes]) doc.nodes[n.id] = n
    const plans = planSection(sectionOf(doc), true, SLIDE, 72)
    expect(plans.map((plan) => plan.title)).toEqual(['Print', 'Upper', 'Layer 1'])
    const [whole, , lower] = plans
    // the usual names of the diagram can be read on its one page; names of 12 units alone could not be, at that scale
    expect(whole.readable).toBe(true)
    expect(12 * whole.scale * 72).toBeLessThan(MIN_NAME_POINTS / 1.2)
    expect(lower.flat.layers.map((layer) => layer.shapes.map((shape) => shape.id))).toEqual([['s0', 's1']])
    expect(drawnAs(lower)).toEqual(drawnAs(whole))
  })
})

describe('the slides of the examples that are shown in parts', () => {
  const connectorsOf = (flat: FlatDiagram): FlatConnector[] => flat.layers.flatMap((layer) => layer.connectors)
  const same = (a: FlatConnector, b: FlatConnector) => a.points.length === b.points.length && a.points.every((p, i) => Math.abs(p.x - b.points[i].x) < 1e-6 && Math.abs(p.y - b.points[i].y) < 1e-6)

  /**
   * Every slide of the example's deck but the overviews, with the connectors of the diagram that slide draws
   * from. `change`: what a person did to the example before exporting it.
   */
  function slidesOf(id: string, change?: (doc: ArchDocument) => void): Array<{ plan: PagePlan; from: FlatConnector[]; names: Map<string, string> }> {
    const doc = loadSample(id)
    if (!doc) throw new Error(`No sample "${id}"`)
    change?.(doc)
    return collectSections(doc, doc.name, (diagram) => buildFlatDiagram(diagram), true).flatMap((section) => {
      const names = new Map(section.flat.layers.flatMap((layer) => layer.shapes.map((shape) => [shape.id, shape.name] as const)))
      return planSection(section, true, SLIDE, 72)
        .filter((plan) => !plan.overview)
        .map((plan) => {
          // A layer's slide has the connectors of that layer only.
          const layers = new Set(plan.flat.layers.map((layer) => layer.id))
          return { plan, names, from: section.flat.layers.filter((layer) => layers.has(layer.id)).flatMap((layer) => layer.connectors) }
        })
    })
  }

  // The first check of the flat exports found Developer to Chat message in two stubs on two slides of this deck,
  // and Planning to its three agents without the run they share: a part was framed on its shapes alone.
  it.each(['ai-software-factory', 'agent-platform-2027'])('draw a connector whose two shapes are on a slide whole on that slide: %s', (id) => {
    const cut: string[] = []
    let between = 0
    let split = 0
    for (const { plan, from, names } of slidesOf(id)) {
      if (/\(part \d+ of \d+\)$/.test(plan.title)) split++
      const drawn = new Set(plan.flat.layers.flatMap((layer) => layer.shapes.map((shape) => shape.id)))
      for (const whole of from) {
        if (!drawn.has(whole.sourceId) || !drawn.has(whole.targetId)) continue
        between++
        const here = connectorsOf(plan.flat).filter((piece) => piece.id === whole.id)
        if (!(here.length === 1 && same(here[0], whole))) cut.push(`${plan.title}: ${names.get(whole.sourceId)} to ${names.get(whole.targetId)}, ${here.length} piece(s)`)
      }
    }
    // The example is one that is split, with connectors to try: else this would say nothing.
    expect(split).toBeGreaterThan(1)
    expect(between).toBeGreaterThan(40)
    expect(cut).toEqual([])
  })

  it('draws the connectors the first check found cut, on the slides it found them on', () => {
    const found = [
      ['AI software factory (part 1 of 2)', 'Developer', 'Chat message'],
      ['People and channels', 'Developer', 'Chat message'],
      ['Agents', 'Planning', 'Coding agent'],
      ['Agents', 'Planning', 'Review agent'],
      ['Agents', 'Planning', 'Infra agent'],
    ]
    const slides = slidesOf('ai-software-factory')
    for (const [title, source, target] of found) {
      const slide = slides.find(({ plan }) => plan.title === title)
      expect(slide, title).toBeDefined()
      const { plan, from, names } = slide!
      const whole = from.find((connector) => names.get(connector.sourceId) === source && names.get(connector.targetId) === target)
      expect(whole, `${source} to ${target}`).toBeDefined()
      const here = connectorsOf(plan.flat).filter((piece) => piece.id === whole!.id)
      expect(here, `${title}: ${source} to ${target}`).toHaveLength(1)
      expect(same(here[0], whole!)).toBe(true)
      expect(here[0].endHead).toBe(whole!.endHead)
    }
  })

  // The same check found the head of "loads" (Always-on agent to the zone "Loaded on demand") in empty space on
  // part 1 of this deck, where the zone is not drawn: the frames of neighbouring parts overlap.
  it.each(['ai-software-factory', 'agent-platform-2027'])('draw a head only on a slide that also draws what it points at: %s', (id) => {
    const astray: string[] = []
    let heads = 0
    let parts = 0
    for (const { plan, names } of slidesOf(id)) {
      // A slide of a whole layer draws the connectors that leave for another layer as the document has them.
      if (!/\(part \d+ of \d+\)$/.test(plan.title)) continue
      parts++
      const drawn = new Set(plan.flat.layers.flatMap((layer) => layer.shapes.map((shape) => shape.id)))
      for (const piece of connectorsOf(plan.flat)) {
        const ends = [
          [piece.startHead, piece.sourceId],
          [piece.endHead, piece.targetId],
        ] as const
        for (const [head, at] of ends) {
          if (head === 'none') continue
          heads++
          if (!drawn.has(at)) astray.push(`${plan.title}: ${names.get(piece.sourceId)} to ${names.get(piece.targetId)}`)
        }
      }
    }
    expect(parts).toBeGreaterThan(1)
    expect(heads).toBeGreaterThan(20)
    expect(astray).toEqual([])
  })

  it('draws the head of "loads" on the part that draws the zone it points at, and on no other', () => {
    const slides = slidesOf('ai-software-factory').filter(({ plan }) => /^AI software factory \(part \d of 2\)$/.test(plan.title))
    expect(slides).toHaveLength(2)
    const withHead = slides.filter(({ plan, names }) =>
      connectorsOf(plan.flat).some((piece) => names.get(piece.sourceId) === 'Always-on agent' && names.get(piece.targetId) === 'Loaded on demand' && piece.endHead !== 'none'),
    )
    expect(withHead).toHaveLength(1)
    expect(withHead[0].plan.flat.layers.flatMap((layer) => layer.shapes).some((shape) => shape.name === 'Loaded on demand')).toBe(true)
  })

  // And a label that was on no slide of the shape pack ("link 10", on a connector a person had drawn): its
  // place lay between the frames of two parts. The row draws such a connector between two shapes that it
  // chooses from the plan of the example as it is: two shapes of two parts that stand on one level, the
  // middle between them in no part's frame; of those pairs, the first whose label stands in no part's frame.
  it('keeps the label of a connector whose label lies between the parts, on one of its stretches', () => {
    const inParts = (slides: ReturnType<typeof slidesOf>) => slides.filter(({ plan }) => /\(part \d+ of \d+\)$/.test(plan.title))
    const inFrame = (plan: PagePlan, at: { x: number; y: number }) => {
      const { x, y, width, height } = plan.flat.bounds
      return at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height
    }
    const linked = (source: string, target: string) =>
      inParts(
        slidesOf('factory-pack', (doc) => {
          const edge = createEdge({ id: 'e_link10', source, target, label: 'link 10' })
          doc.edges[edge.id] = edge
        }),
      )
    const parts = inParts(slidesOf('factory-pack'))
    const shapes = parts.map(({ plan }) => plan.flat.layers.flatMap((layer) => layer.shapes))
    const between = shapes.flatMap((ofOne, at) =>
      shapes.slice(at + 1).flatMap((ofAnother) =>
        ofOne.flatMap((a) =>
          ofAnother
            .filter((b) => b.id !== a.id && Math.abs(a.cy - b.cy) < 1 && !parts.some(({ plan }) => inFrame(plan, { x: (a.cx + b.cx) / 2, y: a.cy })))
            .map((b) => [a.id, b.id] as const),
        ),
      ),
    )
    let slides: ReturnType<typeof slidesOf> = []
    for (const [source, target] of between) {
      const drawn = linked(source, target)
      const label = drawn[0]?.from.find((connector) => connector.id === 'e_link10')?.label
      if (!label || drawn.some(({ plan }) => inFrame(plan, label))) continue
      slides = drawn
      break
    }
    // The case: where the label stands on the whole diagram is in no part's frame.
    expect(slides.length, 'no two shapes of the example make the case').toBeGreaterThan(1)
    const whole = slides[0].from.find((connector) => connector.id === 'e_link10')
    expect(whole?.label?.text).toBe('link 10')
    expect(slides.filter(({ plan }) => inFrame(plan, whole!.label!))).toEqual([])
    const pieces = slides.flatMap(({ plan }) => connectorsOf(plan.flat).filter((piece) => piece.id === 'e_link10').map((piece) => ({ plan, piece })))
    // It runs through more than one part, and one of its stretches carries the label, inside that part's frame.
    expect(new Set(pieces.map(({ plan }) => plan.title)).size).toBeGreaterThan(1)
    const labelled = pieces.filter(({ piece }) => piece.label !== null)
    expect(labelled).toHaveLength(1)
    expect(labelled[0].piece.label?.text).toBe('link 10')
    expect(inFrame(labelled[0].plan, labelled[0].piece.label!)).toBe(true)
  })

  it.each(['ai-software-factory', 'agent-platform-2027'])('have every label of a connector on one of the slides that draw the connector: %s', (id) => {
    const lost: string[] = []
    let labels = 0
    const all = slidesOf(id)
    const wholes = new Map(all.flatMap(({ from }) => from.filter((connector) => connector.label).map((connector) => [connector.id, connector] as const)))
    for (const [connectorId, whole] of wholes) {
      const pieces = all.flatMap(({ plan }) => connectorsOf(plan.flat).filter((piece) => piece.id === connectorId))
      if (pieces.length === 0) continue
      labels++
      if (!pieces.some((piece) => piece.label?.text === whole.label?.text)) lost.push(whole.label?.text ?? '')
    }
    expect(labels).toBeGreaterThan(0)
    expect(lost).toEqual([])
  })
})
