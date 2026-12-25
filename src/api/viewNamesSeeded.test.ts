import { describe, expect, it } from 'vitest'
import type { ID, NodeItem } from '../model/types'
import { layerNamedAsItStood, shapesNamedAsItStood } from './testing/nameAsItStood'
import {
  layerNamesAsked,
  saidTo,
  seededDrawings,
  shapeNamesAsked,
  stageContent,
  LAYER_LIST_ROADS,
  RAISE_ROAD,
  SHAPE_ANYWHERE_ROADS,
  SHAPE_LIST_ROADS,
  type NameRoad,
  type Said,
  type SeededDrawing,
} from './testing/seededNames'
import { wayToDiagram } from './view'

/**
 * The reader of view commands against the rule of a name as it stood, on drawings dealt by a seed: by every
 * action that names shapes, a name finds the shapes that the rule finds, as many and in its order; by every
 * action that names layers, the layer that the rule finds.
 */

const DRAWINGS = seededDrawings()
/** How many of the 22,870 names of the drawings are of each kind, in a list and where another diagram may hold the shape. */
const LIST_KINDS = { one: 8670, several: 6108, none: 7543, blank: 549 }
const ANYWHERE_KINDS = { one: 10469, several: 6108, none: 4918, elsewhere: 826, blank: 549 }
/** And of the 8,305 names of layers: in a list, and where one layer is raised. */
const LAYER_LIST_KINDS = { one: 3201, none: 5008, blank: 96 }
const RAISE_KINDS = { one: 2777, several: 424, none: 5008, blank: 96 }

/** What the rule as it stood makes of a name: one shape, or the parts that the sentence of the refusal must hold. */
type Expected = { kind: 'one'; id: ID } | { kind: 'blank' | 'several' | 'none' | 'elsewhere'; says: string[] }

const BLANK: Expected = { kind: 'blank', says: [] }
const NONE: Expected = { kind: 'none', says: [' is not the id or the label of a shape in '] }

/** Of the shapes that a name finds on the stage: the one, or the refusal that counts them in their order; nothing for none. */
function ofStage(found: NodeItem[]): Expected | undefined {
  if (found.length === 1) return { kind: 'one', id: found[0].id }
  if (found.length > 1) return { kind: 'several', says: [` is ambiguous: ${found.length} shapes in `, ` have that label (${found.map((shape) => shape.id).join(', ')}). Use the id.`] }
  return undefined
}

/** A name in a list of shapes: of the stage alone. */
function inList({ doc }: SeededDrawing, stage: ID | null, name: string): Expected {
  if (name.trim() === '') return BLANK
  return ofStage(shapesNamedAsItStood(stageContent(doc, stage).nodes, name)) ?? NONE
}

const placeSaid = (stage: ID | null): string => (stage === null ? 'the main diagram' : `sub-diagram "Basin ${stage.slice(-1)}" (${stage})`)

/** A name that may be of another diagram: of the stage first, else the one shape that the other diagrams hold, where a shape leads there. */
function anywhere({ doc, stages }: SeededDrawing, stage: ID | null, name: string): Expected {
  if (name.trim() === '') return BLANK
  const { nodes } = stageContent(doc, stage)
  const here = ofStage(shapesNamedAsItStood(nodes, name))
  if (here) return here
  const elsewhere = stages.filter((other) => other !== stage).flatMap((other) => shapesNamedAsItStood(stageContent(doc, other).nodes, name).map((shape) => ({ other, shape })))
  if (elsewhere.length === 0) return NONE
  const places = elsewhere.map(({ other, shape }) => `${shape.id} in ${placeSaid(other)}`).join(', ')
  if (elsewhere.length > 1) return { kind: 'elsewhere', says: [`, and ${elsewhere.length} shapes of other diagrams have that label: ${places}. Use the id of the one you mean.`] }
  const [{ other, shape }] = elsewhere
  if (wayToDiagram(doc, other) === null) return { kind: 'elsewhere', says: [` is ${places}, and no shape opens that sub-diagram`] }
  if (Object.hasOwn(nodes, shape.id)) return { kind: 'elsewhere', says: [` is ${places}, but `, ` has another shape with the id ${shape.id}. `] }
  return { kind: 'one', id: shape.id }
}

const NO_LAYER: Expected = { kind: 'none', says: [' is not the id or the name of a layer in '] }

/** A name in a list of layers: the one layer of the stage that the rule finds. */
function layerInList({ doc }: SeededDrawing, stage: ID | null, name: string): Expected {
  if (name.trim() === '') return BLANK
  const layer = layerNamedAsItStood(stageContent(doc, stage).layers, name)
  return layer ? { kind: 'one', id: layer.id } : NO_LAYER
}

/** The one layer to raise: as in a list, but a name that several layers bear, and none as its id, is refused with their count. */
function layerRaised(drawing: SeededDrawing, stage: ID | null, name: string): Expected {
  const { layers } = stageContent(drawing.doc, stage)
  const bearers = layers.some((layer) => layer.id === name) ? [] : layers.filter((layer) => layerNamedAsItStood([layer], name))
  if (name.trim() !== '' && bearers.length > 1) return { kind: 'several', says: [` is ambiguous: ${bearers.length} layers in `, ' have that name (top first: '] }
  return layerInList(drawing, stage, name)
}

type NamesAsked = (drawing: SeededDrawing, stage: ID | null) => string[]
type Rule = (drawing: SeededDrawing, stage: ID | null, name: string) => Expected

function differs(said: Said, expected: Expected): boolean {
  if (expected.kind === 'one') return !('ids' in said) || said.ids.length !== 1 || said.ids[0] !== expected.id
  return !('refusal' in said) || expected.says.some((part) => !said.refusal.includes(part))
}

/** Every name of every stage asked alone by one road: how many answers of each kind, and those that differ from the rule. */
function askedAlone(road: NameRoad, asked: NamesAsked, rule: Rule): { kinds: Record<string, number>; wrong: string[] } {
  const kinds: Record<string, number> = {}
  const wrong: string[] = []
  for (const drawing of DRAWINGS) {
    for (const stage of drawing.stages) {
      for (const name of asked(drawing, stage)) {
        const expected = rule(drawing, stage, name)
        kinds[expected.kind] = (kinds[expected.kind] ?? 0) + 1
        const said = saidTo(drawing.doc, stage, road, [name])
        if (differs(said, expected)) wrong.push(`${drawing.title}, ${stage ?? 'main'}, ${JSON.stringify(name)}: ${JSON.stringify(said)}, not ${JSON.stringify(expected)}`)
      }
    }
  }
  return { kinds, wrong }
}

/** The stages where a list by one road answers otherwise than its names asked alone: the names that are taken in one list, and all names, refused by the first that fails. */
function listsThatDiffer(road: NameRoad, asked: NamesAsked): string[] {
  const wrong: string[] = []
  for (const drawing of DRAWINGS) {
    for (const stage of drawing.stages) {
      const names = asked(drawing, stage).filter((name) => name.trim() !== '')
      const alone = names.map((name) => saidTo(drawing.doc, stage, road, [name]))
      const taken = saidTo(drawing.doc, stage, road, names.filter((_, at) => 'ids' in alone[at]))
      const ids = [...new Set(alone.flatMap((said) => ('ids' in said ? said.ids : [])))]
      if (JSON.stringify(taken) !== JSON.stringify({ ids })) wrong.push(`${drawing.title}, ${stage ?? 'main'}: the names that are taken alone`)
      const first = alone.findIndex((said) => 'refusal' in said)
      const refusal = (alone[first] as { refusal: string }).refusal.replace(`"${road.field}[0]"`, `"${road.field}[${first}]"`)
      if (JSON.stringify(saidTo(drawing.doc, stage, road, names)) !== JSON.stringify({ refusal })) wrong.push(`${drawing.title}, ${stage ?? 'main'}: all names`)
    }
  }
  return wrong
}

describe('a name of a shape on drawings dealt by a seed', () => {
  it.each(SHAPE_LIST_ROADS)('$road: each of 22,870 names asked alone finds the shapes that the rule as it stood finds', (road) => {
    const { kinds, wrong } = askedAlone(road, shapeNamesAsked, inList)
    expect(wrong).toEqual([])
    expect(kinds).toEqual(LIST_KINDS)
  })

  it.each(SHAPE_ANYWHERE_ROADS)('$road: each of 22,870 names asked alone finds the shape of the stage or of another diagram that the rule as it stood finds', (road) => {
    const { kinds, wrong } = askedAlone(road, shapeNamesAsked, anywhere)
    expect(wrong).toEqual([])
    expect(kinds).toEqual(ANYWHERE_KINDS)
  })

  it.each(SHAPE_LIST_ROADS)('$road: a list answers as its names asked alone do, and is refused by the sentence of the first name that fails', (road) => {
    expect(listsThatDiffer(road, shapeNamesAsked)).toEqual([])
  })
})

describe('a name of a layer on drawings dealt by a seed', () => {
  it.each(LAYER_LIST_ROADS)('$road: each of 8,305 names asked alone finds the layer that the rule as it stood finds', (road) => {
    const { kinds, wrong } = askedAlone(road, layerNamesAsked, layerInList)
    expect(wrong).toEqual([])
    expect(kinds).toEqual(LAYER_LIST_KINDS)
  })

  it('raise: each of 8,305 names asked alone finds that layer, but a name that several layers bear', () => {
    const { kinds, wrong } = askedAlone(RAISE_ROAD, layerNamesAsked, layerRaised)
    expect(wrong).toEqual([])
    expect(kinds).toEqual(RAISE_KINDS)
  })

  it.each(LAYER_LIST_ROADS)('$road: a list answers as its names asked alone do, and is refused by the sentence of the first name that fails', (road) => {
    expect(listsThatDiffer(road, layerNamesAsked)).toEqual([])
  })
})
