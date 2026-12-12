import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { entryOf, loadMap, needsOf } from '../../definition/map'
import { isSlot, slotIs } from '../../definition/words'
import { CONCEPTS, conceptById, createNode } from '../../model/defaults'
import { explanationOf, wordsOf } from '../../model/explanation'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, EdgeItem, ExplanationBlock, NodeItem } from '../../model/types'
import { findExamples } from '../browser/search'
import { SAMPLES } from '../index'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { abstractFactory } from './abstractFactory'
import { SLOT_SAYS } from './factoryWords'
import { NOT_SAID_OF_A_PRODUCT, makersIn, saysOneOf } from './makers.testkit'
import { NAMES_AS_OF, PRODUCTS } from './products'
import { CLASS_SAYS } from './sharedWords'

const THEMES = themesUnderTest()

const ID = 'abstract-factory'
const doc = (theme: string = CLASSIC_THEME): ArchDocument => abstractFactory(theme)
const drawing = doc()
const shapes = Object.values(drawing.nodes)
const lines = Object.values(drawing.edges)
const westToEast = (layer: string): NodeItem[] => {
  const { id } = drawing.layers.find((one) => one.name === layer)!
  return shapes.filter((node) => node.layerId === id).sort((a, b) => a.position.x - b.position.x)
}
const layerOf = (node: NodeItem): string => drawing.layers.find((layer) => layer.id === node.layerId)!.name
const ofThePack = (node: NodeItem): boolean => node.concept?.startsWith('abstract-') === true
const blocksOf = (item: NodeItem | EdgeItem): readonly ExplanationBlock[] => explanationOf(drawing, item.explainedBy)?.blocks ?? []
const said = (item: NodeItem | EdgeItem): string => wordsOf(blocksOf(item))
const ends = (edge: EdgeItem): string => `${drawing.nodes[edge.source.nodeId].label} > ${drawing.nodes[edge.target.nodeId].label}`

const ON_THE_LINE = westToEast('The line')
const ON_THE_PLATFORM = westToEast('Platform')
const [CARD, ...STEPS] = ON_THE_LINE
const GATES = shapes.filter((node) => node.concept?.startsWith('abstract-gate-'))
const STATIONS = shapes.filter((node) => node.concept?.startsWith('abstract-station-'))
const SLOTS = shapes.filter((node) => node.concept === 'abstract-slot')
const BINDING_GATE = ON_THE_PLATFORM[0]
const ZONES = shapes.filter((node) => node.kind === 'zone')
const PLATES = shapes.filter((node) => layerOf(node) === 'Products' && node.kind !== 'zone')
const PLAIN = PLATES.filter((plate) => plate.concept === undefined)
const IN_A_SHAPE = PLATES.filter((plate) => plate.concept !== undefined)
const [DESIGN, AS_SERVICES] = phasesOf(drawing)
/** The lines by what they say: a solid line is the work moving on, a dotted one a binding, a dashed one a need or, in orange, a way back. */
const MOVES = lines.filter((edge) => edge.style.dash === 'solid')
const FILLS = lines.filter((edge) => edge.style.dash === 'dotted')
const WAYS_BACK = lines.filter((edge) => (edge.label ?? '') !== '')
const NEEDS = lines.filter((edge) => ![...MOVES, ...FILLS, ...WAYS_BACK].includes(edge))

/** The names of the products that the examples of the pack name: the abstract side of this drawing names none of them. */
const PRODUCT_NAMES = PRODUCTS.map((product) => product.name)
/** The rows of the table that this drawing shows: its one way to fill the slots. */
const SHOWN = PRODUCTS.filter((product) => product.way === 'picked')

describe('abstract factories with phases', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    expect(drawing.name).toBe('Abstract factories with phases')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('stands on three layers, from the bottom: the products, the platform, the line', () => {
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Products', 'Platform', 'The line'])
  })

  it('has two phases, the design and one way to fill it, each with a short name and one sentence about it', () => {
    const phases = phasesOf(drawing)
    expect(phases.map((phase) => phase.name)).toEqual(['Design', 'As services'])
    for (const phase of phases) {
      expect(phase.name.length, phase.name).toBeLessThanOrEqual(16)
      expect(phase.about, phase.name).toMatch(/^[A-Z][^.]+\.$/)
      expect(phase.about?.length, phase.name).toBeLessThanOrEqual(200)
    }
    expect(DESIGN.about).toMatch(/: no product is named yet\.$/)
    expect(AS_SERVICES.about).toMatch(/: examples, not recommendations\.$/)
  })

  it('is drawn on its two upper layers with the shapes of the pack alone, each of the fourteen once or more: the card, seven stations, five gates, and the slot ten times', () => {
    const upper = shapes.filter((node) => layerOf(node) !== 'Products')
    expect(upper.filter((node) => !ofThePack(node))).toEqual([])
    expect(new Set(upper.map((node) => node.concept)).size).toBe(14)
    expect([upper.length, STATIONS.length, GATES.length, SLOTS.length]).toEqual([23, 7, 5, 10])
    expect(CARD.concept).toBe('abstract-definition')
  })

  it('shows the design alone first, then the row of products under it, with nothing of the design moved or gone', () => {
    const labelsIn = (phaseId: string): string[] => thereIn(drawing, phaseId, null).shapes.map((id) => drawing.nodes[id].label).sort()
    const design = shapes.filter(ofThePack).map((node) => node.label)
    expect(labelsIn(DESIGN.id)).toEqual([...design].sort())
    expect(labelsIn(AS_SERVICES.id)).toEqual([...design, 'As services', ...SHOWN.map((product) => product.name)].sort())
    expect(phasesOf(drawing).map((phase) => [thereIn(drawing, phase.id, null).shapes.length, thereIn(drawing, phase.id, null).connectors.length])).toEqual([[23, 23], [34, 33]])
  })

  it('names no product in its first phase: every shape there is a shape of the pack, and the layer of the products is empty', () => {
    const there = thereIn(drawing, DESIGN.id, null).shapes.map((id) => drawing.nodes[id])
    expect(there.filter((node) => !ofThePack(node))).toEqual([])
    expect(there.filter((node) => layerOf(node) === 'Products')).toEqual([])
  })

  it('lets every line come and go with the shapes it joins, and nothing on the two upper layers say a phase; the row and its plates come in with the second phase and stay', () => {
    for (const edge of lines) expect([edge.phase, edge.until], edge.id).toEqual([undefined, undefined])
    for (const node of shapes.filter((one) => layerOf(one) !== 'Products')) expect([node.phase, node.until], node.id).toEqual([undefined, undefined])
    for (const node of [...ZONES, ...PLATES]) expect([node.phase, node.until], node.id).toEqual([AS_SERVICES.id, undefined])
    for (const phase of phasesOf(drawing)) expect(thereIn(drawing, phase.id, null).gone, phase.name).toEqual([])
  })

  it('fills each of the ten slots once in "As services": a zone of that name, and south of each slot a plate inside the zone, joined to its slot by the one dotted line of the slot', () => {
    expect(ZONES.map((zone) => zone.label)).toEqual([AS_SERVICES.name])
    const [zone] = ZONES
    for (const slot of SLOTS) {
      const filledBy = FILLS.filter((edge) => edge.source.nodeId === slot.id).map((edge) => drawing.nodes[edge.target.nodeId])
      expect(filledBy.map((plate) => PLATES.includes(plate)), slot.label).toEqual([true])
      const [plate] = filledBy
      expect(plate.position.x, plate.label).toBe(slot.position.x)
      expect(plate.position.z, plate.label).toBeGreaterThan(slot.position.z)
      expect(Math.abs(plate.position.x - zone.position.x) + plate.size.width / 2, plate.label).toBeLessThan(zone.size.width / 2)
      expect(Math.abs(plate.position.z - zone.position.z) + plate.size.depth / 2, plate.label).toBeLessThan(zone.size.depth / 2)
    }
    expect(FILLS).toHaveLength(SLOTS.length)
  })

  it('draws a product in the shape that its row of the one table of products names, and every other product as a plain rounded plate, every one alike; each whole on one line, by a name of the table: each row of its way once, under the slot of that row', () => {
    for (const plate of PLAIN) {
      expect(plate.kind, plate.label).toBe('roundedBox')
      expect([plate.style, plate.size], plate.label).toEqual([PLAIN[0].style, PLAIN[0].size])
    }
    const filled = (plate: NodeItem): string => SLOTS.find((slot) => slot.position.x === plate.position.x)!.id
    expect(PLATES.map((plate) => [plate.label, filled(plate), plate.concept]).sort()).toEqual(SHOWN.map((product) => [product.name, `n_${product.slot}`, product.shape]).sort())
    expect([SHOWN.length, IN_A_SHAPE.length, PLAIN.length]).toEqual([10, 10, 0])
    expect(new Set(PRODUCT_NAMES).size).toBe(PRODUCTS.length)
  })

  it('names a shape for a product only where the Library has a shape by the very name of the product: eleven rows of the table, and no other row has such a shape', () => {
    const byItsName = (name: string): string | undefined => CONCEPTS.find((shape) => shape.name === name)?.id
    expect(PRODUCTS.map((product) => [product.name, product.shape])).toEqual(PRODUCTS.map((product) => [product.name, byItsName(product.name)]))
    expect(PRODUCTS.filter((product) => product.shape !== undefined)).toHaveLength(11)
  })

  it('lays a product in its shape as the app makes that shape from the Library, under the name of the product: nothing differs but its place, its id, its phase and its explanation', () => {
    for (const plate of IN_A_SHAPE) {
      const { id, layerId, position, phase, explainedBy } = plate
      const made = createNode({ concept: plate.concept, label: plate.label, theme: CLASSIC_THEME, id, layerId, x: position.x, z: position.z })
      expect(plate, plate.label).toEqual({ ...made, phase, explainedBy })
    }
  })

  it('wears only shapes whose one sentence says no digit but in the name of the product, and nothing that is not said of a product', () => {
    for (const product of PRODUCTS.filter((one) => one.shape !== undefined)) {
      const sentence = conceptById(product.shape)!.hint
      expect(sentence.replaceAll(product.name, ''), product.name).not.toMatch(/\d/)
      expect(saysOneOf(sentence, NOT_SAID_OF_A_PRODUCT), product.name).toEqual([])
    }
  })

  it('says of a plate that it is a product, then its kind of stack and the slot that it fills, and nothing else', () => {
    for (const plate of PLATES) {
      const product = SHOWN.find((one) => one.name === plate.label)!
      const slot = SLOTS.find((one) => one.position.x === plate.position.x)!
      expect(said(plate), plate.label).toBe(`A product: ${CLASS_SAYS[product.class]}. Here it fills the slot “${slot.label}”.`)
      expect(said(plate).length, plate.label).toBeLessThanOrEqual(110)
      expect(said(plate), plate.label).not.toMatch(/[0-9$€£]/)
      expect(saysOneOf(said(plate), NOT_SAID_OF_A_PRODUCT), plate.label).toEqual([])
    }
  })

  it('says on the row of products how it fills the slots, that its products are examples and no recommendation and were not tried together, and last the day that the names stood', () => {
    const [zone] = ZONES
    expect(blocksOf(zone).map((block) => block.block)).toEqual(['text'])
    expect(said(zone)).toMatch(/^One way to fill the ten slots: /)
    expect(said(zone)).toContain('not a recommendation, and the ten were not tried together for this drawing.')
    expect(said(zone).endsWith(NAMES_AS_OF)).toBe(true)
    expect(said(zone).length).toBeLessThanOrEqual(300)
    expect(saysOneOf(said(zone), NOT_SAID_OF_A_PRODUCT)).toEqual([])
    for (const phase of phasesOf(drawing)) expect(saysOneOf(`${phase.name} ${phase.about}`, NOT_SAID_OF_A_PRODUCT), phase.name).toEqual([])
  })

  it('lays the line in a row from the card to the Ops gate, and the platform in a row under it, each of its shapes straight under a shape of the line', () => {
    expect(ON_THE_LINE.map((node) => node.label)).toEqual(['Definition', 'Intake', 'Specify', 'Spec gate', 'Build', 'Verify', 'Merge gate', 'Accept', 'Deploy gate', 'Release', 'Learn', 'Ops gate'])
    expect(ON_THE_PLATFORM.map((node) => node.label)).toEqual(['Binding gate', 'Work tracker', 'Spec store', 'Code sandbox', 'Coding agent', 'Model gateway', 'Model service', 'CI runners', 'Code host', 'Deploy tool', 'Monitoring'])
    expect(new Set(ON_THE_LINE.map((node) => node.position.z)).size).toBe(1)
    expect(new Set(ON_THE_PLATFORM.map((node) => node.position.z)).size).toBe(1)
    // Each shape of the platform stands straight under a shape of the line.
    expect(ON_THE_PLATFORM.map((node) => node.position.x)).toEqual(ON_THE_LINE.slice(0, -1).map((node) => node.position.x))
    for (const slot of SLOTS) expect(slot.label.length, slot.label).toBeLessThanOrEqual(14)
  })

  it('says of every station, gate and slot what it is, by an id of the definition map, and of no plate and no row of products; a gate says who decides, and the three answers are all used', async () => {
    const map = await loadMap()
    const others = shapes.filter((node) => ofThePack(node) && node !== CARD)
    for (const node of [CARD, ...ZONES, ...PLATES]) expect(isSlot(node), node.label).toBe(false)
    expect(others.map((node) => [node.label, isSlot(node), entryOf(map, slotIs(node, map) ?? '') !== undefined])).toEqual(others.map((node) => [node.label, true, true]))
    expect([...STEPS, ...ON_THE_PLATFORM].map((node) => slotIs(node, map))).toEqual([
      'station-intake', 'station-specify', 'gate-spec', 'station-build', 'station-verify', 'gate-merge', 'station-accept', 'gate-deploy', 'station-release', 'station-learn', 'gate-production-action',
      'gate-binding-change', 'work-tracking', 'spec-store', 'code-sandbox', 'coding-agent', 'model-gateway', 'ai-inference', 'ci-build', 'source-control', 'deploy-orchestration', 'observability',
    ])
    expect(GATES.map((gate) => [gate.label, gate.factory?.facts?.['needs.mode']])).toEqual([
      ['Spec gate', 'human-approves'],
      ['Merge gate', 'human-on-exception'],
      ['Deploy gate', 'automated'],
      ['Ops gate', 'human-approves'],
      ['Binding gate', 'human-approves'],
    ])
    expect(GATES.find((gate) => gate.label === 'Merge gate')?.factory?.facts?.['needs.exception-rule']).toBe('[{ when: change-risk, at-least: medium }]')
  })

  it('lets a slot say what it is and state no need, and a station and the card state no fact at all', () => {
    for (const slot of SLOTS) expect(Object.keys(slot.factory?.facts ?? {}), slot.label).toEqual(['is'])
    for (const node of [CARD, ...STATIONS]) expect(node.factory?.facts, node.label).toBeUndefined()
  })

  it('moves the work from Intake to Learn along nine solid lines, and shows nothing else as a flow of data', () => {
    expect(MOVES.map(ends)).toEqual(STEPS.slice(0, -2).map((node, at) => `${node.label} > ${STEPS[at + 1].label}`))
    for (const edge of MOVES) expect(edge.flow?.enabled, ends(edge)).not.toBe(false)
    for (const edge of lines.filter((one) => !MOVES.includes(one))) expect(edge.flow?.enabled, ends(edge)).toBe(false)
    expect(lines).toHaveLength(33)
  })

  it('writes words on the three ways back alone, at most four on each', () => {
    expect(WAYS_BACK.map((edge) => [ends(edge), edge.label])).toEqual([
      ['Learn > Intake', 'new tasks'],
      ['Learn > Ops gate', 'asks'],
      ['Ops gate > Release', 'acts on what runs'],
    ])
    for (const edge of WAYS_BACK) expect(edge.style.dash, ends(edge)).toBe('dashed')
  })

  it('joins every slot to what needs it by a dashed line: a station to its slots, the coding agent to its models through the gateway, the card to its gate', () => {
    expect(NEEDS.map(ends).sort()).toEqual(
      [
        'Definition > Binding gate',
        'Intake > Work tracker',
        'Specify > Spec store',
        'Build > Coding agent',
        'Build > Code sandbox',
        'Verify > CI runners',
        'Accept > Code host',
        'Release > Deploy tool',
        'Learn > Monitoring',
        'Coding agent > Model gateway',
        'Model gateway > Model service',
      ].sort(),
    )
    for (const edge of NEEDS) expect(edge.style.dash, ends(edge)).toBe('dashed')
  })

  it('explains every shape, and every line but those that only move the work on; the dotted lines all say the same', () => {
    for (const node of shapes) expect(said(node), node.label).not.toBe('')
    for (const edge of MOVES) expect(edge.explainedBy, ends(edge)).toBeUndefined()
    for (const edge of [...NEEDS, ...WAYS_BACK, ...FILLS]) {
      expect(blocksOf(edge).map((block) => block.block), ends(edge)).toEqual(['text'])
      expect(said(edge).length, ends(edge)).toBeLessThanOrEqual(110)
    }
    expect(new Set(NEEDS.map(said)).size).toBe(2)
    expect(new Set(FILLS.map(said)).size).toBe(1)
    // The way back to the Ops gate says who asks, and where.
    expect(said(WAYS_BACK.find((edge) => ends(edge) === 'Learn > Ops gate')!)).toMatch(/^An agent that reads the signals .* asks at this gate first\.$/)
    expect(Object.keys(drawing.explanations ?? {})).toHaveLength(40)
  })

  it('explains a station in one paragraph that fits the card: what comes in, what leaves, what goes wrong without it, and last what it needs', () => {
    for (const station of STATIONS) {
      expect(blocksOf(station).map((block) => block.block), station.label).toEqual(['text'])
      expect(said(station).length, station.label).toBeLessThanOrEqual(330)
      expect(said(station), station.label).toMatch(/comes? in.* leaves?.* Without .* It [a-z]+ [^.]+\.$/)
    }
  })

  it('ends a station’s explanation with the slots that its dashed lines lead to', () => {
    const lastSentence = (node: NodeItem): string => said(node).split('. ').at(-1)!.toLowerCase()
    for (const edge of NEEDS.filter((one) => STATIONS.includes(drawing.nodes[one.source.nodeId]))) {
      // "Coding agent" is said as "a coding agent", "Code sandbox" as "a sandbox": the last word of the slot's name is its noun.
      const noun = drawing.nodes[edge.target.nodeId].label.toLowerCase().split(' ').at(-1)!
      expect(lastSentence(drawing.nodes[edge.source.nodeId]), ends(edge)).toContain(noun)
    }
  })

  it('explains a gate in one paragraph: first what it stops, then who decides in this factory, the same as its fact', () => {
    const decides: Record<string, RegExp> = {
      'human-approves': /In this factory a person (decides|answers)/,
      'human-on-exception': /In this factory a rule passes .* any other goes to a person/,
      automated: /In this factory a rule decides/,
    }
    for (const gate of GATES) {
      expect(blocksOf(gate).map((block) => block.block), gate.label).toEqual(['text'])
      expect(said(gate).length, gate.label).toBeLessThanOrEqual(330)
      expect(said(gate), gate.label).toMatch(decides[gate.factory!.facts!['needs.mode']])
    }
    for (const gate of GATES.filter((one) => one !== BINDING_GATE)) expect(said(gate), gate.label).toMatch(/^It stops /)
  })

  it('says at the Binding gate, last, that each step from one phase to the next passed it', () => {
    expect(BINDING_GATE.label).toBe('Binding gate')
    expect(said(BINDING_GATE).endsWith(' In this drawing each step from one phase to the next passed this gate.')).toBe(true)
  })

  it('makes the card the place to start: it says why a slot names no product and what a binding is, and names the three layers', () => {
    expect(said(CARD)).toMatch(/^Start here\. This card holds two rules for every slot\. /)
    expect(said(CARD)).toContain('so the factory can be designed first and a product swapped later.')
    expect(said(CARD)).toContain('Putting a product into a slot is a binding')
    expect(said(CARD).length).toBeLessThanOrEqual(400)
    for (const layer of drawing.layers) expect(said(CARD)).toContain(`“${layer.name}”`)
  })

  it('explains a slot by what it is and why the factory needs it, then by three questions for a product', () => {
    for (const slot of SLOTS) {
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
    expect(Object.keys(SLOT_SAYS).sort()).toEqual(SLOTS.map((slot) => slot.id.replace(/^n_/, '')).sort())
    for (const slot of SLOTS) {
      const asked = SLOT_SAYS[slot.id.replace(/^n_/, '') as keyof typeof SLOT_SAYS].asks.map(([need]) => need)
      const known = needsOf(map, slotIs(slot, map)!).map((need) => need.key)
      expect(asked.filter((need) => !known.includes(need)), slot.label).toEqual([])
      expect(new Set(asked).size, slot.label).toBe(3)
    }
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
    expect(makersIn(abstractSide, PRODUCT_NAMES)).toEqual([])
    // The same reading does find a maker and a product where one is named: on the plates, and in a sentence.
    expect(makersIn(PLATES.map((plate) => plate.label), PRODUCT_NAMES)).toEqual(expect.arrayContaining(SHOWN.map((product) => product.name)))
    expect(makersIn(['A change is merged on GitHub and rolled out with Argo CD, by Docker Sandboxes.'], PRODUCT_NAMES)).toEqual(['github', 'docker', 'argo', 'GitHub', 'Docker Sandboxes'])
  })

  it('is found by "abstract" in the search of the examples, and its card says one sentence of at most 140 letters that ends with the real products', () => {
    expect(findExamples('abstract').map((card) => card.id)).toContain(ID)
    const sentence = SAMPLES.find((one) => one.id === ID)!.description
    expect(sentence).toMatch(/^An abstract software factory, before any tool is chosen: [^.]+, then filled with real products\.$/)
    expect(sentence.length).toBeLessThanOrEqual(140)
    expect(sentence).not.toMatch(/\bphases/i)
  })

  it('is found by "phases" too, by its name, and its card says: 2 phases, 3 layers, 34 shapes', () => {
    const card = findExamples('phases').find((one) => one.id === ID)
    expect(card?.name).toMatch(/ phases$/)
    expect(card?.meta).toMatch(/2 phases, 3 layers, 34 shapes/)
  })

  it('opens in the view mode that the stage is in', () => {
    expect(SAMPLES.find((one) => one.id === ID)?.opens).toBeUndefined()
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('abstract factories with phases, in the %s theme', (theme) => {
  it('leaves the check of a drawing nothing to say: no two lines read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('has a data flow that starts at Intake alone and ends at Learn alone', () => {
    const flow = flowShape(doc(theme))
    expect(flow.sources.map((node) => node.label)).toEqual(['Intake'])
    expect(flow.sinks.map((node) => node.label)).toEqual(['Learn'])
  })
})
