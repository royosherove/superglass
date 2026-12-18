import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { fallbackTile } from '../art/tile'
import { wearsPictureOf } from '../art/wears'
import { shippedPacks } from '../packs/shipped'
import { cloudMakers } from './cloudMakers'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { parseDocument, serializeDocument } from './validate'

/**
 * The five shapes for measures and limits of the pack "Architecture" (builtin/architecture): a Gauge, a Metric, a
 * Counter, a Rate and a Threshold. A person writes over the name what it measures. Icon tiles draws each with a
 * tile of its own, all five in one colour, told apart by outline and sign; the seven other sets show the picture
 * of the built-in shape it is most like. None takes part when a diagram runs. No name, no hint and no word says
 * a maker of monitoring tools.
 */
const FILL = '#e879a8'
const measure = (id: string, name: string, kind: string, sign: string, wears: string) => ({ id, name, kind, sign, wears })
const MEASURES = [
  measure('gauge', 'Gauge', 'ellipse', 'gauge', 'monitoring'),
  measure('metric', 'Metric', 'roundedBox', 'chart-line', 'monitoring'),
  measure('counter', 'Counter', 'box', 'hash', 'monitoring'),
  measure('rate', 'Rate', 'roundedBox', 'timer', 'monitoring'),
  measure('threshold', 'Threshold', 'hexagon', 'custom:threshold', 'monitoring'),
]
const IDS: readonly string[] = MEASURES.map((one) => one.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
const files = () => (shippedPacks().find((taken) => taken.id === 'architecture')?.shapes ?? []).filter((file) => IDS.includes(file.id))
const SIGNS = signs as Record<string, { glyph: string }>

describe('the five shapes for measures and limits', () => {
  it('are files of the pack Architecture and stand in it after External system and before Boundary: Gauge, Metric, Counter, Rate, Threshold', () => {
    expect(files().map((file) => file.id).sort()).toEqual([...IDS].sort())
    const all = CONCEPTS.map((spec) => spec.id)
    expect(all.slice(all.indexOf('external') + 1, all.indexOf('boundary'))).toEqual(IDS)
  })

  it('stand each under its name, which is its label, with its outline, in one colour that no other shape has', () => {
    for (const { id, name, kind } of MEASURES) expect(concept(id), id).toMatchObject({ name, label: name, group: 'Architecture', kind, style: { fill: FILL } })
    expect(CONCEPTS.filter((spec) => spec.style?.fill === FILL).map((spec) => spec.id)).toEqual(IDS)
  })

  it('say in their files that they take no part in a run and nothing else of a run; none says a sign, what it is like, a plain outline, a label or a size', () => {
    for (const file of files()) {
      const said = JSON.parse(file.text) as Record<string, unknown>
      expect(said.run, file.id).toEqual({ role: 'none' })
      expect(Object.keys(said).filter((key) => ['like', 'glyph', 'plain', 'label', 'size', 'sim', 'aws'].includes(key)), file.id).toEqual([])
    }
  })

  it('are given no work by a run, as a Boundary is given none', () => {
    const drawing = createDocument()
    const runOf = (id: string) => resolveNodeFactory(drawing, createNode({ concept: id, layerId: drawing.layers[0].id }))
    for (const id of IDS) expect(runOf(id), id).toEqual(runOf('boundary'))
  })

  it('say a maker of monitoring tools in no name, no hint and no word', () => {
    const makers = ['datadog', 'grafana', 'prometheus', 'splunk', 'dynatrace', 'cloudwatch', 'kibana', 'nagios', 'zabbix', 'honeycomb', 'sentry', 'relic']
    for (const id of IDS) {
      const said = `${concept(id).name} ${concept(id).hint} ${concept(id).words ?? ''}`.toLowerCase().split(/[^a-z0-9]+/)
      expect(said.filter((word) => makers.includes(word)), id).toEqual([])
    }
  })

  it('are found by an agent that asks the catalogue, each among the first three by its whole name', () => {
    for (const { id, name } of MEASURES) expect(findConcepts(name).slice(0, 3).map((one) => one.id), name).toContain(id)
  })

  it('are saved in a drawing and opened again as the same drawing, with nothing mended', () => {
    const drawn = applyOps(createDocument('What we measure'), IDS.map((id) => ({ op: 'addShape', concept: id })))
    expect(drawn.results).toHaveLength(IDS.length)
    const opened = parseDocument(JSON.parse(serializeDocument(drawn.doc)))
    expect(opened.repairs).toBe(0)
    const shapes = (doc: typeof drawn.doc) => Object.values(doc.nodes).map((node) => ({ concept: node.concept, label: node.label, kind: node.kind, fill: node.style.fill }))
    expect(shapes(opened.doc)).toEqual(shapes(drawn.doc))
    expect(shapes(opened.doc).map((one) => one.label)).toEqual(MEASURES.map((one) => one.name))
  })
})

describe('how a shape for a measure or a limit is drawn', () => {
  const others = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic' && set !== 'tiles')

  it('is a tile of its own in Icon tiles, in the colour of the five, and no two of the five are alike', () => {
    for (const { id } of MEASURES) {
      expect(conceptLook(concept(id), 'tiles'), id).toMatchObject({ kind: 'art', art: `tiles/${id}` })
      expect(packArtwork(`tiles/${id}`)?.bodyFill, id).toBe(FILL)
    }
    expect(new Set(MEASURES.map(({ id }) => JSON.stringify(packArtwork(`tiles/${id}`)))).size).toBe(MEASURES.length)
  })

  it('is the tile that the app’s own tile maker draws with the sign of its row in the table of signs, and the tile shows that sign', () => {
    for (const { id, sign } of MEASURES) {
      expect(SIGNS[id]?.glyph, id).toBe(sign)
      const made = fallbackTile({ ...concept(id), glyph: sign })
      expect(made, id).toContain('data-role="mark"')
      expect(packArtwork(`tiles/${id}`), id).toEqual(parseArtwork(made as string).artwork)
    }
  })

  it('wears, in each of the seven other sets, that set’s picture of the built-in shape it is most like', () => {
    expect(others).toHaveLength(7)
    for (const { id, wears } of MEASURES) {
      expect(wearsPictureOf(id), id).toBe(wears)
      for (const set of others) {
        expect(conceptLook(concept(id), set).art, `${id} in ${set}`).toBe(`${set}/${id}`)
        expect(packArtwork(`${set}/${id}`), `${id} in ${set}`).toEqual(packArtwork(`${set}/${wears}`))
      }
    }
  })

  it('is its outline in its colour in Classic shapes', () => {
    for (const { id, kind } of MEASURES) {
      const look = conceptLook(concept(id), 'classic')
      expect({ kind: look.kind, art: look.art, fill: look.style.fill }, id).toEqual({ kind, art: undefined, fill: FILL })
    }
  })

  it('has a sign that no other of the five has, and no other shape of Architecture, of Flow, of Environments or of a cloud maker’s pack', () => {
    const mine = MEASURES.map((one) => one.sign)
    expect(new Set(mine).size).toBe(MEASURES.length)
    const ofAMaker = new Set(cloudMakers().flatMap((maker) => maker.shapes.map((one) => one.id)))
    const neighbours = CONCEPTS.filter((spec) => (['Architecture', 'Flow', 'Environments'].includes(spec.group) || ofAMaker.has(spec.id)) && !IDS.includes(spec.id))
    expect(neighbours.length).toBeGreaterThan(ofAMaker.size)
    expect(neighbours.filter((spec) => mine.includes(SIGNS[spec.id]?.glyph) || (spec.glyph !== undefined && mine.includes(spec.glyph))).map((spec) => spec.id)).toEqual([])
  })
})
