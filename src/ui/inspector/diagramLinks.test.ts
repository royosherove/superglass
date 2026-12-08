import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import {
  applyHint,
  diagramInside,
  linkableDiagrams,
  matchText,
  removeHint,
  SIMILAR_CHOICES,
  similarRows,
  usageText,
} from './diagramLinks'
import type { SimilarRow } from './diagramLinks'
import { renameDiagram, shareDiagram } from './edits'

/**
 * A root diagram of six shapes and two sub-diagrams:
 *   a  box, "Service", red            → g1   (the shape the panel is showing)
 *   b  box, "service " , RED          (no diagram)
 *   c  box, "Other", green            → g1   (already shares a's diagram)
 *   d  box made from the "planning" concept, "Service", red → g2
 *   e, f  "planning" ellipses         (no diagram)
 */
function sample(): ArchDocument {
  const doc = createDocument('Links')
  const layerId = doc.layers[0].id
  const add = (id: ID, input: Omit<NewNodeInput, 'layerId' | 'id'>, explodesTo?: ID) => {
    doc.nodes[id] = { ...createNode({ id, layerId, ...input }), ...(explodesTo ? { explodesTo } : {}) }
  }
  add('a', { kind: 'box', label: 'Service', style: { fill: '#ff6b63' } }, 'g1')
  add('b', { kind: 'box', label: ' service  ', style: { fill: '#FF6B63' } })
  add('c', { kind: 'box', label: 'Other', style: { fill: '#2fc55e' } }, 'g1')
  add('d', { kind: 'box', concept: 'planning', label: 'Service', style: { fill: '#ff6b63' } }, 'g2')
  add('e', { concept: 'planning', label: 'Plan' })
  add('f', { concept: 'planning', label: 'Plan again' })
  doc.diagrams = { g1: newSubDiagram('Inside Service', 'g1'), g2: newSubDiagram('Inside other', 'g2') }
  return doc
}

const row = (doc: ArchDocument, id: ID, by: SimilarRow['by']): SimilarRow =>
  similarRows(doc, doc.nodes[id]).find((r) => r.by === by)!

describe('diagramInside', () => {
  it('is the diagram a shape explodes into', () => {
    const doc = sample()
    expect(diagramInside(doc, doc.nodes.a)?.name).toBe('Inside Service')
    expect(diagramInside(doc, doc.nodes.b)).toBeUndefined()
    expect(diagramInside(doc, undefined)).toBeUndefined()
  })

  it('counts a link to a diagram that is gone as no diagram', () => {
    const doc = sample()
    doc.nodes.b.explodesTo = 'gone'
    expect(diagramInside(doc, doc.nodes.b)).toBeUndefined()
  })
})

describe('similarRows', () => {
  it('lists the four meanings of "the same" in the order they are offered', () => {
    const doc = sample()
    expect(similarRows(doc, doc.nodes.a).map((r) => r.label)).toEqual(['Same type', 'Same shape', 'Same text', 'Same colour'])
    expect(SIMILAR_CHOICES.map((c) => c.by)).toEqual(['type', 'shape', 'text', 'colour'])
  })

  it('counts the other shapes that match and picks out the ones that do not share the diagram yet', () => {
    const doc = sample()
    // Type, for a plain shape: the same kind, not made from a concept. c already shares the diagram.
    expect(row(doc, 'a', 'type')).toMatchObject({ matches: 2, pending: ['b'], replaces: 0 })
    // Shape: every box, whatever it was made from. d has a diagram of its own, which would be replaced.
    expect(row(doc, 'a', 'shape')).toMatchObject({ matches: 3, pending: ['b', 'd'], replaces: 1 })
    // Text ignores case and spacing; colour ignores case.
    expect(row(doc, 'a', 'text')).toMatchObject({ matches: 2, pending: ['b', 'd'], replaces: 1 })
    expect(row(doc, 'a', 'colour')).toMatchObject({ matches: 2, pending: ['b', 'd'], replaces: 1 })
  })

  it('matches shapes made from the same concept by type', () => {
    const doc = sample()
    doc.nodes.e.explodesTo = 'g2'
    expect(row(doc, 'e', 'type')).toMatchObject({ matches: 2, pending: ['f'], replaces: 0 })
  })

  it('has nothing left to do once every match shares the diagram', () => {
    const doc = sample()
    doc.nodes.b.explodesTo = 'g1'
    expect(row(doc, 'a', 'type')).toMatchObject({ matches: 2, pending: [], replaces: 0 })
  })

  it('does not count a link to a diagram that is gone as a diagram to replace', () => {
    const doc = sample()
    doc.nodes.b.explodesTo = 'gone'
    expect(row(doc, 'a', 'type')).toMatchObject({ matches: 2, pending: ['b'], replaces: 0 })
  })
})

describe('words for the rows', () => {
  const base: SimilarRow = { ...SIMILAR_CHOICES[0], matches: 0, pending: [], replaces: 0 }

  it('says how many other shapes match', () => {
    expect(matchText(base)).toBe('None')
    expect(matchText({ ...base, matches: 1 })).toBe('1 shape')
    expect(matchText({ ...base, matches: 4 })).toBe('4 shapes')
  })

  it('says what applying would do', () => {
    expect(applyHint(base)).toBe('No other shapes of the same type in this diagram.')
    expect(applyHint({ ...base, matches: 1, pending: ['x'] })).toBe('Use this diagram for the other shape of the same type.')
    expect(applyHint({ ...base, matches: 3, pending: ['x', 'y', 'z'] })).toBe(
      'Use this diagram for the 3 other shapes of the same type.',
    )
    expect(applyHint({ ...SIMILAR_CHOICES[2], matches: 3, pending: ['x'], replaces: 0 })).toBe(
      'Use this diagram for 1 more shape with the same text.',
    )
    expect(applyHint({ ...base, matches: 5, pending: ['x', 'y'] })).toBe('Use this diagram for 2 more shapes of the same type.')
  })

  it('says when there is nothing left to apply', () => {
    expect(applyHint({ ...base, matches: 1 })).toBe('The other shape of the same type already uses it.')
    expect(applyHint({ ...base, matches: 3 })).toBe('The 3 other shapes of the same type already use it.')
  })

  it('warns when applying takes the place of other diagrams', () => {
    expect(applyHint({ ...base, matches: 1, pending: ['x'], replaces: 1 })).toBe(
      'Use this diagram for the other shape of the same type. It takes the place of the diagram that shape has now.',
    )
    expect(applyHint({ ...base, matches: 2, pending: ['x', 'y'], replaces: 2 })).toBe(
      'Use this diagram for the 2 other shapes of the same type. It takes the place of the diagrams they have now.',
    )
    expect(applyHint({ ...base, matches: 3, pending: ['x', 'y', 'z'], replaces: 1 })).toBe(
      'Use this diagram for the 3 other shapes of the same type. It takes the place of the diagram one of them has now.',
    )
    expect(applyHint({ ...base, matches: 4, pending: ['x', 'y', 'z'], replaces: 2 })).toBe(
      'Use this diagram for 3 more shapes of the same type. It takes the place of the diagrams 2 of them have now.',
    )
  })

  it('says who uses a diagram, and what removing it from one shape does', () => {
    expect(usageText(1)).toBe('Only this shape uses it.')
    expect(usageText(3)).toBe('3 shapes use it.')
    expect(removeHint(1)).toContain('it is deleted with everything in it')
    expect(removeHint(2)).toBe('This shape stops opening it. The other shape keeps it.')
    expect(removeHint(4)).toBe('This shape stops opening it. The other 3 shapes keep it.')
  })
})

describe('linkableDiagrams', () => {
  beforeEach(() => useDoc.getState().setDocument(sample()))
  const names = () => linkableDiagrams(useDoc.getState().doc).map((d) => d.name)

  it('offers every diagram at the root, by name', () => {
    expect(names()).toEqual(['Inside other', 'Inside Service'])
    expect(linkableDiagrams(createDocument())).toEqual([])
  })

  it('leaves out the diagram that is open and the ones it is inside of', () => {
    const store = useDoc.getState()
    expect(store.enterDiagram('a')).toBe(true)
    expect(names()).toEqual(['Inside other'])
    // One level deeper: a shape inside g1 gets a diagram of its own, and that one is opened.
    const inner = store.addNode({ layerId: useDoc.getState().doc.layers[0].id, label: 'Inner' })
    store.createSubDiagram(inner, 'Deeper')
    expect(names()).toEqual(['Deeper', 'Inside other'])
    expect(store.enterDiagram(inner)).toBe(true)
    expect(names()).toEqual(['Inside other'])
  })
})

describe('edits to the diagram inside', () => {
  beforeEach(() => useDoc.getState().setDocument(sample()))
  const doc = () => useDoc.getState().doc

  it('renames a diagram and keeps the old name when given nothing', () => {
    renameDiagram('g1', '  Checkout, inside ')
    expect(doc().diagrams?.g1.name).toBe('Checkout, inside')
    renameDiagram('g1', '   ')
    expect(doc().diagrams?.g1.name).toBe('Checkout, inside')
    expect(useDoc.getState().past).toHaveLength(1)
  })

  it('shares an existing diagram with shapes in one undo step', () => {
    shareDiagram(['b', 'e'], 'g2')
    expect(doc().nodes.b.explodesTo).toBe('g2')
    expect(doc().nodes.e.explodesTo).toBe('g2')
    expect(useDoc.getState().past).toHaveLength(1)
    shareDiagram([], 'g2')
    expect(useDoc.getState().past).toHaveLength(1)
  })
})
