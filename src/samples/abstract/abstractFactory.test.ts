import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME, shapeThemes } from '../../art/registry'
import { entryOf, loadMap, needsOf } from '../../definition/map'
import { isSlot, slotIs } from '../../definition/words'
import { explanationOf, wordsOf } from '../../model/explanation'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf } from '../../model/phases'
import type { ArchDocument, EdgeItem, ExplanationBlock, NodeItem } from '../../model/types'
import { findExamples } from '../browser/search'
import { SAMPLES } from '../index'
import { flowShape } from '../quality'
import { registerTestThemes } from '../testThemes'
import { abstractFactory } from './abstractFactory'
import { SLOT_SAYS } from './factoryWords'
import { makersIn } from './makers.testkit'
import { PRODUCTS } from './products'

/**
 * The shape themes every example is checked in, as samples.test.ts lists them: the classic shapes, the two
 * awkward themes made up for the tests, and every built-in theme. Registered before a drawing is built.
 */
registerTestThemes()
const THEMES = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

const ID = 'abstract-factory'
const doc = (theme: string = CLASSIC_THEME): ArchDocument => abstractFactory(theme)
const drawing = doc()
const shapes = Object.values(drawing.nodes)
const lines = Object.values(drawing.edges)
const westToEast = (layer: string): NodeItem[] => {
  const { id } = drawing.layers.find((one) => one.name === layer)!
  return shapes.filter((node) => node.layerId === id).sort((a, b) => a.position.x - b.position.x)
}
const blocksOf = (item: NodeItem | EdgeItem): readonly ExplanationBlock[] => explanationOf(drawing, item.explainedBy)?.blocks ?? []
const said = (item: NodeItem | EdgeItem): string => wordsOf(blocksOf(item))
const ends = (edge: EdgeItem): string => `${drawing.nodes[edge.source.nodeId].label} > ${drawing.nodes[edge.target.nodeId].label}`

const ON_THE_LINE = westToEast('The line')
const ON_THE_PLATFORM = westToEast('Platform')
const [CARD, ...STEPS] = ON_THE_LINE
const GATES = shapes.filter((node) => node.concept?.startsWith('abstract-gate-'))
const STATIONS = shapes.filter((node) => node.concept?.startsWith('abstract-station-'))
const SLOTS = shapes.filter((node) => node.concept === 'abstract-slot')
/** The lines by what they say: a solid line is the work moving on, a dashed one a need or, in orange, a way back. */
const MOVES = lines.filter((edge) => edge.style.dash === 'solid')
const WAYS_BACK = lines.filter((edge) => (edge.label ?? '') !== '')
const NEEDS = lines.filter((edge) => !MOVES.includes(edge) && !WAYS_BACK.includes(edge))

/** The names of the products that the examples of the pack name elsewhere: this drawing names none of them. */
const PRODUCT_NAMES = PRODUCTS.map((product) => product.name)

describe('a factory before its products', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    expect(drawing.name).toBe('A factory before its products')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('stands on two layers, the platform under the line, and has no phases', () => {
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Platform', 'The line'])
    expect(phasesOf(drawing)).toEqual([])
  })

  it('is drawn with the shapes of the pack alone, each of the fourteen once or more: the card, seven stations, five gates, and the slot ten times', () => {
    expect(shapes.filter((node) => !node.concept?.startsWith('abstract-'))).toEqual([])
    expect(new Set(shapes.map((node) => node.concept)).size).toBe(14)
    expect([shapes.length, STATIONS.length, GATES.length, SLOTS.length]).toEqual([23, 7, 5, 10])
    expect(CARD.concept).toBe('abstract-definition')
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

  it('says of every station, gate and slot what it is, by an id of the definition map; a gate says who decides, and the three answers are all used', async () => {
    const map = await loadMap()
    const others = shapes.filter((node) => node !== CARD)
    expect(isSlot(CARD)).toBe(false)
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
    expect(lines).toHaveLength(23)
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

  it('explains every shape, and every line but those that only move the work on', () => {
    for (const node of shapes) expect(said(node), node.label).not.toBe('')
    for (const edge of MOVES) expect(edge.explainedBy, ends(edge)).toBeUndefined()
    for (const edge of [...NEEDS, ...WAYS_BACK]) {
      expect(blocksOf(edge).map((block) => block.block), ends(edge)).toEqual(['text'])
      expect(said(edge).length, ends(edge)).toBeLessThanOrEqual(110)
    }
    expect(new Set(NEEDS.map(said)).size).toBe(2)
    // The way back to the Ops gate says who asks, and where.
    expect(said(WAYS_BACK.find((edge) => ends(edge) === 'Learn > Ops gate')!)).toMatch(/^An agent that reads the signals .* asks at this gate first\.$/)
    expect(Object.keys(drawing.explanations ?? {})).toHaveLength(28)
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
    for (const gate of GATES.filter((one) => one.label !== 'Binding gate')) expect(said(gate), gate.label).toMatch(/^It stops /)
  })

  it('makes the card the place to start: it says why a slot names no product and what a binding is, and names both layers', () => {
    expect(said(CARD)).toMatch(/^Start here\. /)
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

  it('names no maker and no product: not on a shape, in a fact, in an explanation, on a line, in a layer’s name, nor in its own name and sentence', () => {
    const sample = SAMPLES.find((one) => one.id === ID)!
    const everyWord = [
      ...shapes.flatMap((node) => [node.label, ...Object.entries(node.factory?.facts ?? {}).flat(), said(node)]),
      ...lines.flatMap((edge) => [edge.label ?? '', said(edge)]),
      ...drawing.layers.map((layer) => layer.name),
      drawing.name,
      sample.name,
      sample.description,
    ]
    expect(makersIn(everyWord, PRODUCT_NAMES)).toEqual([])
    // The same reading does find a maker and a product where one is named.
    expect(makersIn(['A change is merged on GitHub and rolled out with Argo CD, by Docker Sandboxes.'], PRODUCT_NAMES)).toEqual(['github', 'docker', 'argo', 'Docker Sandboxes'])
  })

  it('is found by "abstract" in the search of the examples, and its card says one sentence of at most 140 letters', () => {
    expect(findExamples('abstract').map((card) => card.id)).toContain(ID)
    const sentence = SAMPLES.find((one) => one.id === ID)!.description
    expect(sentence).toMatch(/^An abstract software factory, before any tool is chosen: [^.]+\.$/)
    expect(sentence.length).toBeLessThanOrEqual(140)
  })

  it('opens in the view mode that the stage is in', () => {
    expect(SAMPLES.find((one) => one.id === ID)?.opens).toBeUndefined()
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a factory before its products, in the %s theme', (theme) => {
  it('leaves the check of a drawing nothing to say: no two lines read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('has a data flow that starts at Intake alone and ends at Learn alone', () => {
    const flow = flowShape(doc(theme))
    expect(flow.sources.map((node) => node.label)).toEqual(['Intake'])
    expect(flow.sinks.map((node) => node.label)).toEqual(['Learn'])
  })
})
