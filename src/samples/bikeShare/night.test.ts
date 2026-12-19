import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { routeEdge } from '../../geometry/routing'
import { takesIconMode } from '../../look/fields'
import { glowOf, HALOS_MOST } from '../../look/glow'
import { haloReadsAsLight } from '../../look/haloLight'
import { keptOf, withKept } from '../../look/kept'
import { monoCovers } from '../../look/mono'
import { applyLook, lookGround, LOOKS, madeAutomatic, READS } from '../../look/palette'
import { contrast, resolveEdgeColor } from '../../model/colors'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { LOOK_NAMES } from '../../ui/look/words'
import { packOfConcept } from '../../ui/rail/packGroups'
import { exampleCards } from '../browser/catalog'
import { SAMPLES } from '../index'
import { fill } from '../palette'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { bikeShareAtNight, nightJobsAsDrawn } from './night'

const THEMES = themesUnderTest()
const ID = 'bike-share-at-night'

const doc = (theme: string = CLASSIC_THEME): ArchDocument => bikeShareAtNight(theme)
const shapes = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes)
const lines = (drawing: ArchDocument): EdgeItem[] => Object.values(drawing.edges)
const labels = (nodes: NodeItem[]): string[] => nodes.map((node) => node.label)
const ofKind = (drawing: ArchDocument, kind: string): NodeItem[] => shapes(drawing).filter((node) => node.kind === kind && node.concept === undefined)
const icons = (drawing: ArchDocument): NodeItem[] => shapes(drawing).filter(takesIconMode)
const ofConcept = (drawing: ArchDocument): NodeItem[] => shapes(drawing).filter((node) => node.concept !== undefined)
const text = (drawing: ArchDocument): string => JSON.stringify(drawing)

/** True where the shape stands whole inside the zone. */
function holds(zone: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(zone), footprintBounds(shape)]
  return zone.id !== shape.id && inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/** A connector as "from > to: its word". */
const said = (drawing: ArchDocument, edge: EdgeItem): string => `${drawing.nodes[edge.source.nodeId].label} > ${drawing.nodes[edge.target.nodeId].label}: ${edge.label}`

/** The connectors of a drawing that glow. */
const glowing = (drawing: ArchDocument): EdgeItem[] => lines(drawing).filter((edge) => glowOf(edge.style) > 0)

const JOBS = ['Daily report', 'Back up rentals', 'Van plan']
const STORES = ['Rentals database', 'Backup store']
const OUTSIDE = ["Managers' inbox", 'Depot screen']
const LEAVE = ["Daily report > Managers' inbox: Report", 'Van plan > Depot screen: Plan']
const TITLE = 'Night jobs, 1 to 4 a.m.'
const NOTE = 'All three finish before the first riders at 5 a.m.'

describe('a bike share at night', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('A bike share at night')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('draws eleven shapes on one layer, with no phases, no saved view and no diagram inside a shape: a title, a zone, a timer, three jobs, a database, a backup store, two plain boxes and a note', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Night jobs'])
    expect(labels(shapes(drawing))).toEqual([TITLE, 'Bike share systems', 'Night timer', ...JOBS, ...STORES, ...OUTSIDE, NOTE])
    expect(labels(ofKind(drawing, 'zone'))).toEqual(['Bike share systems'])
    expect(labels(ofKind(drawing, 'box'))).toEqual(OUTSIDE)
    expect([drawing.phases, drawing.views, Object.keys(drawing.diagrams ?? {})]).toEqual([undefined, [], []])
  })

  it('stands the timer, the jobs and the stores in the zone, and the title, the two plain boxes and the note outside it', () => {
    const drawing = doc()
    const [zone] = ofKind(drawing, 'zone')
    expect(labels(shapes(drawing).filter((shape) => holds(zone, shape)))).toEqual(['Night timer', ...JOBS, ...STORES])
  })

  it('says on its card the numbers of the drawing, and opens in the flat view as the second example of its kind', () => {
    const drawing = doc()
    expect(SAMPLES.find((sample) => sample.id === ID)).toMatchObject({
      name: 'A bike share at night',
      description: 'The jobs a bike share runs at night, in the drawing look Dark, with lines that glow, icons in one colour and a title in the monospace font.',
      category: 'architecture',
      opens: { mode: '2d' },
    })
    expect(SAMPLES.filter((sample) => sample.category === 'architecture').map((sample) => sample.id)).toEqual(['layered-system', ID])
    expect(exampleCards().find((card) => card.id === ID)?.meta).toBe(`${drawing.layers.length} layer, ${shapes(drawing).length} shapes`)
  })

  it('names the look on its card by the name that the app gives it', () => {
    expect(SAMPLES.find((sample) => sample.id === ID)?.description).toContain(`in the drawing look ${LOOK_NAMES.dark},`)
  })

  it('takes every shape of a concept from a pack that names no vendor', () => {
    expect(ofConcept(doc()).map((node) => `${node.label}: ${node.concept} of ${packOfConcept(node.concept)}`)).toEqual([
      'Night timer: schedule of Triggers',
      'Daily report: function of Architecture',
      'Back up rentals: function of Architecture',
      'Van plan: function of Architecture',
      'Rentals database: database of Architecture',
      'Backup store: storage of Architecture',
    ])
  })

  it('lets the timer start each job, lets each job read the database, and sends each result one way: the copy to the backup store, the report and the plan out of the systems', () => {
    const drawing = doc()
    expect(lines(drawing).map((edge) => said(drawing, edge))).toEqual([
      'Night timer > Back up rentals: 1 a.m.',
      'Night timer > Daily report: 2 a.m.',
      'Night timer > Van plan: 3 a.m.',
      'Rentals database > Back up rentals: ',
      'Rentals database > Daily report: ',
      'Rentals database > Van plan: ',
      'Back up rentals > Backup store: Copy',
      "Daily report > Managers' inbox: Report",
      'Van plan > Depot screen: Plan',
    ])
    for (const edge of lines(drawing)) expect([edge.style.dash, edge.source.side !== undefined, edge.target.side !== undefined], said(drawing, edge)).toEqual(['solid', true, true])
  })

  it('says in its note what is true of the drawing: three jobs stand, and the note says three', () => {
    const drawing = doc()
    const [note, ...others] = ofKind(drawing, 'note')
    expect([note.label, others, note.style.font]).toEqual([NOTE, [], undefined])
    expect(note.label).toMatch(/^All three /)
    expect(shapes(drawing).filter((node) => node.concept === 'function')).toHaveLength(3)
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a bike share at night, in the %s theme', (theme) => {
  it('comes in the look Dark, to the letter as the look turns the drawing as drawn', () => {
    const [drawing, drawn] = [doc(theme), nightJobsAsDrawn(theme)]
    const turn = applyLook(drawn, 'dark')
    expect([drawing.settings.palette, drawing.settings.background]).toEqual(['dark', lookGround('dark')])
    expect(text({ ...drawing, id: '' })).toBe(text({ ...turn.doc, settings: withKept(turn.doc.settings, turn.kept), id: '' }))
    expect([turn.count.fills, turn.count.washes, madeAutomatic(turn.count)]).toEqual([3, 1, 0])
  })

  it('gives the drawing as drawn back to the letter, on its light canvas, when the look is taken off', () => {
    const [drawing, drawn] = [doc(theme), nightJobsAsDrawn(theme)]
    const back = applyLook(drawing, 'none', keptOf(drawing.settings))
    expect(text({ ...back.doc, settings: withKept(back.doc.settings, back.kept), id: '' })).toBe(text({ ...drawn, id: '' }))
    expect([drawn.settings.palette, drawn.settings.paletteOver]).toEqual([undefined, undefined])
    expect(contrast(drawn.settings.background, lookGround('dark'))).toBeGreaterThan(READS.words)
  })

  it('draws the two plain boxes in stock fills that the look turns, and the lines that leave the systems in one colour that reads on the light canvas and on the canvas of every look', () => {
    const drawn = nightJobsAsDrawn(theme)
    expect(ofKind(drawn, 'box').map((box) => box.style.fill)).toEqual([fill('white'), fill('smoke')])
    expect(ofKind(doc(theme), 'box').map((box) => box.style.fill)).not.toContain(fill('white'))
    const coloured = [...new Set(lines(drawn).map((edge) => edge.style.color).filter((colour) => colour !== 'auto'))]
    expect(coloured).toHaveLength(1)
    for (const ground of [drawn.settings.background, ...LOOKS.map(lookGround)]) expect(contrast(coloured[0], ground), ground).toBeGreaterThanOrEqual(READS.line)
    expect(lines(doc(theme)).map((edge) => edge.style.color)).toEqual(lines(drawn).map((edge) => edge.style.color))
  })

  it('lets the two lines that leave the systems glow, each as strongly as the other, and nothing else of the drawing: two halos, under the most that a drawing wears', () => {
    for (const drawing of [doc(theme), nightJobsAsDrawn(theme)]) {
      const lit = glowing(drawing)
      expect(lit.map((edge) => said(drawing, edge))).toEqual(LEAVE)
      expect(new Set(lit.map((edge) => glowOf(edge.style))).size).toBe(1)
      const others = [...lines(drawing).filter((edge) => !lit.includes(edge)), ...shapes(drawing)]
      expect(others.filter((thing) => 'glow' in thing.style)).toEqual([])
      expect(lit.length).toBeLessThanOrEqual(HALOS_MOST)
    }
  })

  it('gives those two lines a halo that reads as light on the light canvas and on the canvas of every look', () => {
    const drawn = nightJobsAsDrawn(theme)
    const lit = glowing(drawn)
    expect(lit.map((edge) => said(drawn, edge))).toEqual(LEAVE)
    for (const ground of [drawn.settings.background, ...LOOKS.map(lookGround)])
      for (const edge of lit) expect(haloReadsAsLight(resolveEdgeColor(edge, ground), ground), `${said(drawn, edge)} on ${ground}`).toBe(true)
  })

  it('sets one title in the monospace font, above every other shape and every line, and joined to nothing', () => {
    const drawing = doc(theme)
    const [title, ...others] = ofKind(drawing, 'text')
    expect([title.label, others, title.style.font, monoCovers(title.label)]).toEqual([TITLE, [], 'mono', true])
    expect(shapes(drawing).filter((node) => node.style.font !== undefined)).toEqual([title])
    const below = [
      ...shapes(drawing).filter((node) => node !== title).map((node) => footprintBounds(node).minZ),
      ...lines(drawing).flatMap((edge) => (routeEdge(drawing, edge)?.points ?? []).map((point) => point.z)),
    ]
    expect(Math.min(...below)).toBeGreaterThan(footprintBounds(title).maxZ)
    expect(lines(drawing).filter((edge) => [edge.source.nodeId, edge.target.nodeId].includes(title.id))).toEqual([])
  })

  it('draws every icon in one colour, and says so on every shape of a concept, whatever the theme draws it as', () => {
    const drawing = doc(theme)
    expect(icons(drawing).map((node) => node.style.iconMode)).toEqual(icons(drawing).map(() => 'mono'))
    expect(ofConcept(drawing).map((node) => node.style.iconMode)).toEqual(Array(6).fill('mono'))
    expect(shapes(drawing).filter((node) => node.concept === undefined && node.style.iconMode !== undefined)).toEqual([])
  })

  it('leaves the check of a drawing nothing to say, in the look and as drawn', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
    expect(checkDocument(nightJobsAsDrawn(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('keeps the zone a zone of the same size, whatever the theme draws', () => {
    const outline = (drawing: ArchDocument) => ofKind(drawing, 'zone').map((zone) => [zone.label, zone.size])
    expect(outline(doc(theme))).toEqual(outline(doc(CLASSIC_THEME)))
  })

  it('has a data flow that starts at the timer and the database, ends at the backup store and the two plain boxes, and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    expect(flow.sources.map((node) => node.label).sort()).toEqual(['Night timer', 'Rentals database'])
    expect(flow.sinks.map((node) => node.label).sort()).toEqual(['Backup store', 'Depot screen', "Managers' inbox"])
    // Everything but the title, the zone and the note takes part.
    expect(flow.reachable.size).toBe(Object.keys(drawing.nodes).length - 3)
  })
})

describe('a bike share at night, in the icon set that a new drawing starts in', () => {
  it('draws six icons, each in one colour: the timer, the three jobs, the database and the backup store', () => {
    expect(labels(icons(bikeShareAtNight()))).toEqual(['Night timer', ...JOBS, ...STORES])
  })
})
