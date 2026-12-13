import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { loadMap, needsOf } from '../../definition/map'
import { explanationOf, wordsOf } from '../../model/explanation'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, EdgeItem, ExplanationBlock, NodeItem } from '../../model/types'
import { findExamples } from '../browser/search'
import { SAMPLES } from '../index'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { NOT_SAID_OF_A_PRODUCT, makersIn, saysOneOf } from './makers.testkit'
import { oneStation } from './oneStation'
import { NAMES_AS_OF, PRODUCTS } from './products'
import { AGENT_SAYS, CLASS_SAYS, MODEL_SAYS, SANDBOX_SAYS } from './sharedWords'

const THEMES = themesUnderTest()

const ID = 'abstract-one-station'
const doc = (theme: string = CLASSIC_THEME): ArchDocument => oneStation(theme)
const drawing = doc()
const shapes = Object.values(drawing.nodes)
const lines = Object.values(drawing.edges)
const layerOf = (node: NodeItem): string => drawing.layers.find((layer) => layer.id === node.layerId)!.name
const ofThePack = (node: NodeItem): boolean => node.concept?.startsWith('abstract-') === true
const blocksOf = (item: NodeItem | EdgeItem): readonly ExplanationBlock[] => explanationOf(drawing, item.explainedBy)?.blocks ?? []
const said = (item: NodeItem | EdgeItem): string => wordsOf(blocksOf(item))
/** A label on one line: a line break reads as a blank. */
const oneLine = (label: string): string => label.replace(/\s+/g, ' ')

const SLOTS = shapes.filter((node) => node.concept === 'abstract-slot')
const ZONES = shapes.filter((node) => node.kind === 'zone')
const PLATES = shapes.filter((node) => layerOf(node) === 'Products' && node.kind !== 'zone')
const [DESIGN, ...WAYS] = phasesOf(drawing)
/** The rows of the table that this drawing shows: its two ways to fill its three slots. */
const SHOWN = PRODUCTS.filter((product) => ['picked', 'laptop'].includes(product.way) && SLOTS.some((slot) => slot.id === `n_${product.slot}`))
/** The lines by what they say: a dashed line is a need, a dotted one a binding, a solid one the work moving on. */
const drawn = (dash: string): EdgeItem[] => lines.filter((edge) => edge.style.dash === dash)

describe('one station, filled two ways', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    expect(drawing.name).toBe('One station, filled two ways')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('stands on three layers, from the bottom: the products, the platform, the line', () => {
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Products', 'Platform', 'The line'])
  })

  it('has three phases, the design and two ways to fill it, each with a short name and one sentence about it', () => {
    const phases = phasesOf(drawing)
    expect(phases.map((phase) => phase.name)).toEqual(['Design', 'As services', 'On a laptop'])
    for (const phase of phases) {
      expect(phase.name.length, phase.name).toBeLessThanOrEqual(16)
      expect(phase.about, phase.name).toMatch(/^[A-Z][^.]+\.$/)
      expect(phase.about?.length, phase.name).toBeLessThanOrEqual(200)
    }
  })

  it('says in the sentence of the first phase that the three things are drawn as slots, and in the sentence of each later phase that its products are examples, not recommendations', () => {
    expect(DESIGN.about).toContain('the three things it needs, drawn as slots')
    for (const phase of WAYS) expect(phase.about, phase.name).toMatch(/: examples, not recommendations\.$/)
  })

  it('shows the design alone first, then one row of products at a time, with nothing of the design moved or gone', () => {
    const labelsIn = (phaseId: string): string[] => thereIn(drawing, phaseId, null).shapes.map((id) => oneLine(drawing.nodes[id].label)).sort()
    const design = ['Spec gate', 'Build', 'Verify', 'Code sandbox', 'Coding agent', 'Model service']
    expect(labelsIn(DESIGN.id)).toEqual([...design].sort())
    expect(labelsIn(WAYS[0].id)).toEqual([...design, 'As services', 'E2B', 'Claude Code', 'Claude Platform'].sort())
    expect(labelsIn(WAYS[1].id)).toEqual([...design, 'On a laptop', 'Docker Sandboxes', 'OpenCode', 'Ollama'].sort())
    expect(phasesOf(drawing).map((phase) => thereIn(drawing, phase.id, null).connectors.length)).toEqual([5, 8, 8])
  })

  it('names no product in its first phase: every shape there is a shape of the pack, and the layer of the products is empty', () => {
    const there = thereIn(drawing, DESIGN.id, null).shapes.map((id) => drawing.nodes[id])
    expect(there.filter((node) => !ofThePack(node))).toEqual([])
    expect(there.filter((node) => layerOf(node) === 'Products')).toEqual([])
  })

  it('lets every line come and go with the shapes it joins, and nothing on the two upper layers say a phase', () => {
    for (const edge of lines) expect([edge.phase, edge.until], edge.id).toEqual([undefined, undefined])
    for (const node of shapes.filter((one) => layerOf(one) !== 'Products')) expect([node.phase, node.until], node.id).toEqual([undefined, undefined])
    for (const phase of phasesOf(drawing)) expect(thereIn(drawing, phase.id, null).gone, phase.name).toEqual([])
  })

  it('keeps a product until the phase whose row fills its slot again, and a row of products for as long as one of its products: the first row and its three are gone from the last phase, and the second row and its three stay', () => {
    const goneFrom = (phase: { id: string }): (string | undefined)[] => [...ZONES, ...PLATES].filter((node) => node.phase === phase.id).map((node) => node.until)
    expect(goneFrom(WAYS[0])).toEqual(Array(4).fill(WAYS[1].id))
    expect(goneFrom(WAYS[1])).toEqual(Array(4).fill(undefined))
  })

  it.each(WAYS)('fills each of the three slots once in "$name": a zone of that name, and south of each slot a plate inside the zone, joined to its slot by a dotted line', (phase) => {
    const there = new Set(thereIn(drawing, phase.id, null).shapes)
    const zones = ZONES.filter((zone) => there.has(zone.id))
    expect(zones.map((zone) => zone.label)).toEqual([phase.name])
    const [zone] = zones
    expect(SLOTS).toHaveLength(3)
    for (const slot of SLOTS) {
      const filledBy = drawn('dotted').filter((edge) => edge.source.nodeId === slot.id && there.has(edge.target.nodeId)).map((edge) => drawing.nodes[edge.target.nodeId])
      expect(filledBy.map((plate) => PLATES.includes(plate)), slot.label).toEqual([true])
      const [plate] = filledBy
      expect(plate.position.x, plate.label).toBe(slot.position.x)
      expect(plate.position.z, plate.label).toBeGreaterThan(slot.position.z)
      expect(Math.abs(plate.position.x - zone.position.x) + plate.size.width / 2, plate.label).toBeLessThan(zone.size.width / 2)
      expect(Math.abs(plate.position.z - zone.position.z) + plate.size.depth / 2, plate.label).toBeLessThan(zone.size.depth / 2)
    }
  })

  it('draws a product in the shape that its row of the one table of products names, and every other product as a plain rounded plate, every one alike, by a name of the table, and each row of its two ways for its three slots once', () => {
    const plain = PLATES.filter((plate) => plate.concept === undefined)
    for (const plate of plain) {
      expect(plate.kind, plate.label).toBe('roundedBox')
      expect([plate.style, plate.size], plate.label).toEqual([plain[0].style, plain[0].size])
    }
    expect(PLATES.map((plate) => [oneLine(plate.label), plate.concept]).sort()).toEqual(SHOWN.map((product) => [product.name, product.shape]).sort())
    expect(plain).toHaveLength(2)
    expect(new Set(SHOWN.map((product) => product.name)).size).toBe(SHOWN.length)
  })

  it('says of a plate that it is a product, then its kind of stack and the slot that it fills, and nothing else', () => {
    for (const plate of PLATES) {
      const product = SHOWN.find((one) => one.name === oneLine(plate.label))!
      const slot = SLOTS.find((one) => one.position.x === plate.position.x)!
      expect(said(plate), plate.label).toBe(`A product: ${CLASS_SAYS[product.class]}. Here it fills the slot “${slot.label}”.`)
      expect(CLASS_SAYS[product.class], plate.label).toMatch(/^[a-z][^.]+$/)
      expect(said(plate).length, plate.label).toBeLessThanOrEqual(110)
      expect(said(plate), plate.label).not.toMatch(/[0-9$€£]/)
      expect(saysOneOf(said(plate), NOT_SAID_OF_A_PRODUCT), plate.label).toEqual([])
    }
  })

  it('says on every row of products how it fills the slots, that its products are examples and no recommendation and were not tried together, and last the day that the names stood', () => {
    for (const zone of ZONES) {
      expect(blocksOf(zone).map((block) => block.block), zone.label).toEqual(['text'])
      expect(said(zone), zone.label).toContain('not a recommendation, and the three were not tried together for this drawing.')
      expect(said(zone).endsWith(NAMES_AS_OF), zone.label).toBe(true)
      expect(said(zone).length, zone.label).toBeLessThanOrEqual(300)
      expect(saysOneOf(said(zone), NOT_SAID_OF_A_PRODUCT), zone.label).toEqual([])
    }
    expect(NAMES_AS_OF).toMatch(/ on \d{1,2} [A-Z][a-z]+ \d{4}\.$/)
    for (const phase of phasesOf(drawing)) expect(saysOneOf(`${phase.name} ${phase.about}`, NOT_SAID_OF_A_PRODUCT), phase.name).toEqual([])
  })

  it('names no maker and no product on its abstract side: the shapes of the pack with their facts and explanations, the layers, the phases, the lines, and its own name and sentence', () => {
    const sample = SAMPLES.find((one) => one.id === ID)!
    const abstractSide = [
      ...shapes.filter(ofThePack).flatMap((node) => [node.label, ...Object.entries(node.factory?.facts ?? {}).flat(), said(node)]),
      ...drawing.layers.map((layer) => layer.name),
      ...phasesOf(drawing).flatMap((phase) => [phase.name, phase.about ?? '']),
      ...lines.flatMap((edge) => [edge.label ?? '', said(edge)]),
      drawing.name,
      sample.name,
      sample.description,
    ]
    expect(makersIn(abstractSide, PRODUCTS.map((product) => product.name))).toEqual([])
    // The same reading does find a product where one is named.
    expect(makersIn(PLATES.map((plate) => plate.label), PRODUCTS.map((product) => product.name)).length).toBeGreaterThan(0)
  })

  it('explains a station and a gate in one paragraph that fits the card: a station by what comes in, what leaves and what goes wrong without it, a gate by what it stops and who decides', () => {
    const onTheLine = shapes.filter((node) => layerOf(node) === 'The line')
    expect(onTheLine.map((node) => node.label)).toEqual(['Spec gate', 'Build', 'Verify'])
    for (const node of onTheLine) {
      expect(blocksOf(node).map((block) => block.block), node.label).toEqual(['text'])
      expect(said(node).length, node.label).toBeLessThanOrEqual(330)
    }
    const [gate, ...stations] = onTheLine
    expect(said(gate)).toMatch(/^It stops .* In this factory a person decides/)
    expect(gate.factory?.facts).toEqual({ is: 'gate-spec', 'needs.mode': 'human-approves' })
    for (const station of stations) {
      expect(said(station), station.label).toMatch(/comes? in.* leaves?.* Without /)
      expect(station.factory?.facts, station.label).toBeUndefined()
    }
    expect(said(onTheLine[1])).toMatch(/It needs a coding agent, a sandbox to run in and a model to think with\.$/)
  })

  it('explains a slot by what it is and why the factory needs it, then by three questions for a product; a slot says what it is and states no need', () => {
    expect(SLOTS.map((slot) => [slot.label, slot.factory?.facts])).toEqual([
      ['Code sandbox', { is: 'code-sandbox' }],
      ['Coding agent', { is: 'coding-agent' }],
      ['Model service', { is: 'ai-inference' }],
    ])
    for (const slot of SLOTS) {
      expect(slot.label.length, slot.label).toBeLessThanOrEqual(14)
      const [about, heading, list, ...more] = blocksOf(slot)
      expect([about.block, heading.block, list.block, more.length], slot.label).toEqual(['text', 'heading', 'list', 0])
      expect(wordsOf([about]).length, slot.label).toBeLessThanOrEqual(260)
      expect(wordsOf([heading]), slot.label).toBe('Questions for a product')
      const questions = list.block === 'list' ? list.items.map((runs) => runs.map((run) => run.text).join('')) : []
      expect(questions, slot.label).toHaveLength(3)
      for (const question of questions) expect(question, slot.label).toMatch(/^[A-Z].{0,68}\?$/)
    }
  })

  it('asks of a product, on each slot, about three needs that the app’s definition map lists for what the slot is', async () => {
    const map = await loadMap()
    for (const [is, says] of [['code-sandbox', SANDBOX_SAYS], ['coding-agent', AGENT_SAYS], ['ai-inference', MODEL_SAYS]] as const) {
      const known = needsOf(map, is).map((need) => need.key)
      expect(says.asks.map(([need]) => need).filter((need) => !known.includes(need)), is).toEqual([])
      expect(new Set(says.asks.map(([need]) => need)).size, is).toBe(3)
    }
  })

  it('explains every line that says a need and every binding in one short sentence, and writes no words on a line', () => {
    expect([drawn('solid').length, drawn('dashed').length, drawn('dotted').length]).toEqual([2, 3, 6])
    for (const edge of lines) expect(edge.label ?? '', edge.id).toBe('')
    for (const edge of drawn('solid')) expect(edge.explainedBy, edge.id).toBeUndefined()
    expect(new Set(drawn('dashed').map(said))).toEqual(new Set(['The shape at the start cannot do its work without the slot at the end.']))
    expect(new Set(drawn('dotted').map(said))).toEqual(new Set(['This product fills this slot. When it is swapped for another, the slot stays as it is.']))
    expect(Object.keys(drawing.explanations ?? {})).toHaveLength(16)
    for (const node of shapes) expect(said(node), node.label).not.toBe('')
  })

  it('is found by "abstract" in the search of the examples, and its card says one sentence of at most 140 letters', () => {
    expect(findExamples('abstract').map((card) => card.id)).toContain(ID)
    const sentence = SAMPLES.find((one) => one.id === ID)!.description
    expect(sentence).toMatch(/^[A-Z][^.]+\.$/)
    expect(sentence.length).toBeLessThanOrEqual(140)
  })

  it('opens in 3D on its saved view "Overview", which looks in perspective', () => {
    expect(SAMPLES.find((one) => one.id === ID)?.opens).toEqual({ mode: '3d', view: 'Overview' })
    expect(drawing.views.map((view) => [view.name, view.pose.projection])).toEqual([['Overview', 'perspective']])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('one station, filled two ways, in the %s theme, with all phases at once', (theme) => {
  it('leaves the check of a drawing nothing to say: no two lines read as one, no label is hidden, and no zone is empty', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('has a data flow that starts at the Spec gate, ends at Verify and passes through Build', () => {
    const flow = flowShape(doc(theme))
    expect(flow.sources.map((node) => node.label)).toEqual(['Spec gate'])
    expect(flow.sinks.map((node) => node.label)).toEqual(['Verify'])
    expect([...flow.reachable].map((id) => doc(theme).nodes[id].label).sort()).toEqual(['Build', 'Spec gate', 'Verify'])
  })
})
