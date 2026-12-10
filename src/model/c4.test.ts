import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { drawableConcepts } from '../art/grammar'
import { registerShapeTheme, shapeThemes } from '../art/registry'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { conceptById, conceptLook, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { restyleNode } from './themes'

/**
 * The shapes of the C4 model (builtin/c4): a person, a software system, an external system, a container and a
 * component. Each stays plain: in every icon set it is its outline in its own colour, and no set draws a
 * picture of it, so a box of a C4 diagram holds its words whatever set the diagram uses.
 */
const SHAPES = [
  { id: 'c4-person', name: 'C4 person', label: 'Person', kind: 'person', size: { width: 80, depth: 90 }, fill: '#3d6dff' },
  { id: 'c4-software-system', name: 'C4 software system', label: 'Software system', kind: 'roundedBox', size: { width: 200, depth: 120 }, fill: '#3d6dff' },
  { id: 'c4-external-system', name: 'C4 external system', label: 'External system', kind: 'roundedBox', size: { width: 200, depth: 120 }, fill: '#8a94a6' },
  { id: 'c4-container', name: 'C4 container', label: 'Container', kind: 'roundedBox', size: { width: 200, depth: 120 }, fill: '#45b6ff' },
  { id: 'c4-component', name: 'C4 component', label: 'Component', kind: 'box', size: { width: 180, depth: 100 }, fill: '#a8d8ff' },
] as const
const IDS: readonly string[] = SHAPES.map((shape) => shape.id)
const concept = (id: string): ConceptSpec => conceptById(id)!
/** A picture as a set would bring it for a concept. */
const PICTURE = '<svg viewBox="0 0 100 100" data-height="20"><rect x="2" y="2" width="96" height="96" fill="#825cf6" data-role="body"/></svg>'
/** A set the app does not have: Icon tiles stands in for whatever such a set would draw. */
const AWAY = 'x-nowhere'

describe('the shapes of the C4 model', () => {
  it('are the files of the pack "C4 model", in the order of the model: from a person down to a component', () => {
    const pack = SHIPPED_PACKS.find((taken) => taken.id === 'c4')
    expect(pack?.name).toBe('C4 model')
    expect(pack?.shapes.map((shape) => shape.id).sort()).toEqual([...IDS].sort())
    expect(CONCEPTS.filter((spec) => spec.id.startsWith('c4-')).map((spec) => spec.id)).toEqual(IDS)
  })

  it('stand in Architecture, each under its name with "C4" before it, with the outline, the size and the colour its file says', () => {
    for (const { id, name, label, kind, size, fill } of SHAPES) {
      expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', kind, size, style: { fill } })
    }
  })

  it('run as the app\'s own: a C4 person starts work as User does, an external system answers as External system does', () => {
    const doc = createDocument()
    const run = (id: string) => resolveNodeFactory(doc, createNode({ concept: id, layerId: doc.layers[0].id }))
    expect(run('c4-person')).toEqual(run('user'))
    expect(run('c4-external-system')).toEqual(run('external'))
  })
})

describe('a C4 shape stays plain', () => {
  it('is its outline in its colour in every icon set, and in a set the app does not have', () => {
    for (const theme of [...shapeThemes().map((set) => set.id), AWAY]) {
      for (const { id, kind, size, fill } of SHAPES) {
        const look = conceptLook(concept(id), theme)
        expect({ kind: look.kind, art: look.art, fill: look.style.fill }, `${id} in ${theme}`).toEqual({ kind, art: undefined, fill })
        expect(look.size, `${id} in ${theme}`).toMatchObject(size)
      }
    }
  })

  it('is its outline in a set that brings a picture of it', () => {
    const giveBack = registerShapeTheme({ id: 'x-drawn', name: 'Drawn', description: '' }, { 'c4-container': PICTURE, service: PICTURE })
    try {
      expect(conceptLook(concept('service'), 'x-drawn')).toMatchObject({ kind: 'art', art: 'x-drawn/service' })
      expect(conceptLook(concept('c4-container'), 'x-drawn')).toEqual(conceptLook(concept('c4-container'), 'classic'))
    } finally {
      giveBack()
    }
  })

  it('is left as it is when the diagram changes its icon set', () => {
    const sets = shapeThemes().map((set) => set.id)
    for (const id of IDS) {
      for (const from of sets) {
        const node = createNode({ id: 'n', layerId: 'l', concept: id, theme: from })
        for (const to of sets) expect(restyleNode(node, from, to), `${id} from ${from} to ${to}`).toBe(node)
      }
    }
  })

  it('is none of the concepts that a set can draw', () => {
    expect(IDS.map((id) => concept(id).plain)).toEqual(IDS.map(() => true))
    expect(drawableConcepts().filter((spec) => spec.plain)).toEqual([])
  })
})

describe('finding the C4 shapes', () => {
  const entries = libraryEntries()
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(entries, typed)
    return found.entries[found.best]?.id
  }

  it('"c4" lists the five in the Library, the person first, and to an agent that asks the catalogue', () => {
    expect(searchLibrary(entries, 'c4').entries.map((entry) => entry.id)).toEqual(IDS)
    expect(leads('c4')).toBe('c4-person')
    expect(findConcepts('c4').map((found) => found.id)).toEqual(IDS)
  })

  it.each([
    ['container', 'c4-container'],
    ['component', 'c4-component'],
    ['software system', 'c4-software-system'],
  ])('"%s", a word of the C4 shape\'s own name, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['person', 'person'],
    ['external system', 'external'],
    ['user', 'user'],
    ['vendor', 'external'],
    ['dependency', 'security-scan'],
  ])('"%s" still leads to the shape it led to before the C4 shapes came', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })
})
