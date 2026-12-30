import { factoryDoc, scenario } from '../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../factory/engine/testkit'
import { putHomeLoop } from '../model/homeLoop'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import type { ArchDocument, DiagramContent, ID } from '../model/types'

/**
 * One drawing written twice: a bicycle shop whose workshop opens a diagram, in which the repair opens another.
 * `alike` gives the shapes, connectors, layers and loops of the three levels the same ids; `apart` gives every
 * one an id of its own. A reader that knows the level of what it names says the same of both, once the ids of
 * the second are written as those of the first (`asAlike`).
 */
export type IdsOnLevels = 'alike' | 'apart'

/** The three levels of the drawing, the main diagram first: the id of each, null for the main one. */
export const LEVELS = [null, 'g1', 'g2'] as const

type Level = (typeof LEVELS)[number]

const MARKS: Readonly<Record<string, string>> = { main: 'a-', g1: 'b-', g2: 'c-' }

/** The id that a thing of a level has in a drawing. */
export const idOn = (ids: IdsOnLevels, level: Level, id: ID): ID => (ids === 'alike' ? id : `${MARKS[level ?? 'main']}${id}`)

/** A text about the drawing `apart`, with every id written as the drawing `alike` has it. */
export const asAlike = (text: string): string => text.replace(/\b[abc]-(?=[nelh]\d)/g, '')

const LABELS: Readonly<Record<string, readonly [string, string, string]>> = {
  main: ['Front desk', 'Workshop', 'Collection'],
  g1: ['Intake', 'Repair', 'Test ride'],
  g2: ['Take apart', 'Fit new parts', 'Tighten'],
}

function shapesOn(ids: IdsOnLevels, level: Level, opens?: ID): ShapeSpec[] {
  const [first, second, third] = LABELS[level ?? 'main']
  return [
    { id: idOn(ids, level, 'n1'), label: first, role: 'source', by: 'system', makes: 'task' },
    { id: idOn(ids, level, 'n2'), label: second, takes: level === null ? 300 : level === 'g1' ? 200 : 40, inside: opens },
    { id: idOn(ids, level, 'n3'), label: third, takes: level === null ? 10 : level === 'g1' ? 20 : 30 },
  ]
}

function connectorsOn(ids: IdsOnLevels, level: Level): ConnectorSpec[] {
  const of = (id: ID): ID => idOn(ids, level, id)
  return [
    { id: of('e1'), from: of('n1'), to: of('n2') },
    { id: of('e2'), from: of('n2'), to: of('n3') },
  ]
}

/** The diagram with its layer, and with a loop from its second shape to its third and back, under the ids of its level. */
function named<Content extends DiagramContent>(content: Content, ids: IdsOnLevels, level: Level): Content {
  const of = (id: ID): ID => idOn(ids, level, id)
  const nodes = Object.fromEntries(Object.entries(content.nodes).map(([id, node]) => [id, { ...node, layerId: of('l1') }]))
  const layers = content.layers.map((layer) => ({ ...layer, id: of('l1'), name: `Layer of ${LABELS[level ?? 'main'][1]}` }))
  const whole = { ...content, nodes, layers, groundLayerId: of('l1') }
  putHomeLoop(whole, { id: of('h1'), home: of('n2'), end: of('n3'), color: '#5b8def' })
  return whole
}

/** A story that goes along a connector of each of the three levels, in turn. */
export const LEVELS_STORY = 'A flat tyre'

export function levelsDrawing(ids: IdsOnLevels): ArchDocument {
  const doc = factoryDoc(shapesOn(ids, null, 'g1'), connectorsOn(ids, null), {
    g1: { shapes: shapesOn(ids, 'g1', 'g2'), connectors: connectorsOn(ids, 'g1') },
    g2: { shapes: shapesOn(ids, 'g2'), connectors: connectorsOn(ids, 'g2') },
  })
  const told = scenario({
    id: 's1',
    name: LEVELS_STORY,
    starts: [{ at: { node: idOn(ids, null, 'n1') }, when: 0, count: 2 }],
    steps: LEVELS.map((level, at) => ({ id: `s1-${at + 1}`, hops: [{ edge: idOn(ids, level, 'e1'), ...(level === null ? {} : { diagram: level }) }], say: `Step ${at + 1}` })),
  })
  const inside = Object.fromEntries(Object.values(doc.diagrams ?? {}).map((sub) => [sub.id, named(sub, ids, sub.id as Level)]))
  return { ...named(doc, ids, null), id: 'd_shop', name: 'Bicycle shop', diagrams: inside, factory: { ...DEFAULT_FACTORY_DOC, scenarios: [told] } }
}
