import { describe, expect, it } from 'vitest'
import { findConcepts } from '../api/catalogue'
import { drawableConcepts } from '../art/grammar'
import { registerShapeTheme, shapeThemes } from '../art/registry'
import { libraryEntries, searchLibrary } from '../ui/rail/library'
import { contrast, inkFor, resolveTextColor } from './colors'
import { BACKGROUNDS, conceptById, conceptLook, CONCEPTS, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { restyleNode } from './themes'

/**
 * The shapes of the C4 model (builtin/c4). Eight stay plain: a person, a software system, an external system, a
 * container, a database, a message queue, a component and an infrastructure node. In every icon set each is its
 * outline in its own colour, and no set draws a picture of it, so a box of a C4 diagram holds its words whatever
 * set the diagram uses. Two hold other shapes, a boundary and a deployment node: zones, which are regions in
 * every icon set, as every zone is.
 */
const SHAPES = [
  { id: 'c4-person', name: 'C4 person', label: 'Person', kind: 'person', size: { width: 80, depth: 90 }, fill: '#b9a4ff' },
  { id: 'c4-software-system', name: 'C4 software system', label: 'Software system', kind: 'roundedBox', size: { width: 200, depth: 120 }, fill: '#3d6dff' },
  { id: 'c4-external-system', name: 'C4 external system', label: 'External system', kind: 'roundedBox', size: { width: 200, depth: 120 }, fill: '#667085' },
  { id: 'c4-container', name: 'C4 container', label: 'Container', kind: 'roundedBox', size: { width: 200, depth: 120 }, fill: '#45b6ff' },
  { id: 'c4-database', name: 'C4 database', label: 'Database', kind: 'cylinder', size: { width: 180, depth: 150, height: 70 }, fill: '#2fc55e' },
  { id: 'c4-queue', name: 'C4 message queue', label: 'Queue', kind: 'pipe', size: { width: 220, depth: 90, height: 90 }, fill: '#ff9a3d' },
  { id: 'c4-component', name: 'C4 component', label: 'Component', kind: 'box', size: { width: 180, depth: 100 }, fill: '#a8d8ff' },
  { id: 'c4-infrastructure-node', name: 'C4 infrastructure node', label: 'Infrastructure node', kind: 'box', size: { width: 180, depth: 100 }, fill: '#dfe5ee' },
] as const
const ZONES = [
  { id: 'c4-boundary', name: 'C4 boundary', label: 'System boundary' },
  { id: 'c4-deployment-node', name: 'C4 deployment node', label: 'Deployment node' },
] as const
/** The grey-blue of a deployment node: the containers that run in it stand out from it. */
const NODE_FILL = '#9aa6c0'
const PLAIN: readonly string[] = SHAPES.map((shape) => shape.id)
/** The ten in the order of their files: the two zones stand after the component, before the infrastructure node. */
const IDS: readonly string[] = [...PLAIN.slice(0, -1), ...ZONES.map((zone) => zone.id), ...PLAIN.slice(-1)]
const concept = (id: string): ConceptSpec => conceptById(id)!
/** The colour of a plain shape, as the table says it. */
const fillOf = (id: string) => SHAPES.find((shape) => shape.id === id)!.fill
/** A shape as the pack's reader took it from its file. */
const said = (id: string) => SHIPPED_PACKS.find((taken) => taken.id === 'c4')?.shapes.find((shape) => shape.id === id)
const DRAWING = createDocument()
/** What a new shape of a concept does in a run. */
const runOf = (id: string) => resolveNodeFactory(DRAWING, createNode({ concept: id, layerId: DRAWING.layers[0].id }))
/** A picture as a set would bring it for a concept. */
const PICTURE = '<svg viewBox="0 0 100 100" data-height="20"><rect x="2" y="2" width="96" height="96" fill="#825cf6" data-role="body"/></svg>'
/** A set the app does not have: Icon tiles stands in for whatever such a set would draw. */
const AWAY = 'x-nowhere'

describe('the shapes of the C4 model', () => {
  it('are the files of the pack "C4 model", in the order of the model: from a person down to a component, then a boundary and the two nodes of a deployment', () => {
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

  it('the words on a new C4 external system, database and message queue stand out from the colour of each by 4.5 to 1 or more, on every background of a drawing', () => {
    for (const id of ['c4-external-system', 'c4-database', 'c4-queue']) {
      const shape = createNode({ concept: id, layerId: DRAWING.layers[0].id })
      for (const { color } of BACKGROUNDS) expect(contrast(resolveTextColor(shape, color), shape.style.fill), `${id} on ${color}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('a new C4 person stands out from the ground Blueprint by 4.5 to 1 or more and from a new C4 software system by 1.5 to 1 or more, and the name on its tag from the colour of the person by 4.5 to 1 or more', () => {
    const [person, system] = ['c4-person', 'c4-software-system'].map((id) => createNode({ concept: id, layerId: DRAWING.layers[0].id }).style.fill)
    const blueprint = BACKGROUNDS.find((ground) => ground.id === 'blueprint')!.color
    expect(contrast(person, blueprint), 'from Blueprint').toBeGreaterThanOrEqual(4.5)
    expect(contrast(person, system), 'from a software system').toBeGreaterThanOrEqual(1.5)
    expect(contrast(inkFor(person), person), 'the name on its tag').toBeGreaterThanOrEqual(4.5)
  })

  it('run as the app\'s own: a C4 person starts work as User does, an external system answers as External system does', () => {
    expect(runOf('c4-person')).toEqual(runOf('user'))
    expect(runOf('c4-external-system')).toEqual(runOf('external'))
  })

  it('a database and a message queue are containers of other outlines and colours: a green cylinder and an orange pipe, each as its file says it', () => {
    expect(said('c4-database')).toEqual({ id: 'c4-database', name: 'C4 database', label: 'Database', hint: 'A container that keeps data: a database or files', group: 'Architecture', kind: 'cylinder', plain: true, style: { fill: fillOf('c4-database') }, size: { width: 180, depth: 150, height: 70 }, run: { by: 'system', takes: 0.02 } })
    expect(said('c4-queue')).toEqual({ id: 'c4-queue', name: 'C4 message queue', label: 'Queue', hint: 'A queue or a topic: a container that others write to and read from', group: 'Architecture', kind: 'pipe', plain: true, style: { fill: fillOf('c4-queue') }, size: { width: 220, depth: 90, height: 90 }, run: { role: 'wait', takes: 0, varies: 0 } })
  })

  it('a C4 database answers as Database does, and a C4 message queue holds work until it is taken, as Queue does', () => {
    expect(runOf('c4-database')).toEqual(runOf('database'))
    expect(runOf('c4-queue')).toEqual(runOf('queue'))
  })

  it('a boundary and a deployment node are zones in Architecture, each under its name with "C4" before it', () => {
    for (const { id, name, label } of ZONES) expect(concept(id), id).toMatchObject({ name, label, group: 'Architecture', kind: 'zone' })
  })

  it('a boundary, a deployment node and an infrastructure node are each as its file says it', () => {
    expect(said('c4-boundary')).toEqual({ id: 'c4-boundary', name: 'C4 boundary', label: 'System boundary', hint: 'One system, one container or one organisation, with its parts inside', group: 'Architecture', kind: 'zone', run: { role: 'none' } })
    expect(said('c4-deployment-node')).toEqual({ id: 'c4-deployment-node', name: 'C4 deployment node', label: 'Deployment node', hint: 'A machine or a cloud region that runs a container or holds another node', group: 'Architecture', kind: 'zone', style: { fill: NODE_FILL }, words: 'host docker kubernetes environment cluster', run: { role: 'none' } })
    expect(said('c4-infrastructure-node')).toEqual({ id: 'c4-infrastructure-node', name: 'C4 infrastructure node', label: 'Infrastructure node', hint: 'A part of a deployment that runs no container', group: 'Architecture', kind: 'box', plain: true, style: { fill: '#dfe5ee' }, size: { width: 180, depth: 100 }, words: 'network' })
  })

  it('a C4 boundary and a C4 deployment node take no part in a run, as Boundary takes none', () => {
    expect(runOf('c4-boundary')).toEqual(runOf('boundary'))
    expect(runOf('c4-deployment-node')).toEqual(runOf('boundary'))
  })
})

describe('a C4 zone', () => {
  it('is a region in every icon set and in a set the app does not have, the deployment node in its grey-blue', () => {
    for (const theme of [...shapeThemes().map((set) => set.id), AWAY]) {
      for (const { id } of ZONES) {
        const look = conceptLook(concept(id), theme)
        expect({ kind: look.kind, art: look.art }, `${id} in ${theme}`).toEqual({ kind: 'zone', art: undefined })
      }
      expect(conceptLook(concept('c4-deployment-node'), theme).style.fill, theme).toBe(NODE_FILL)
    }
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
    expect(PLAIN.map((id) => concept(id).plain)).toEqual(PLAIN.map(() => true))
    expect(drawableConcepts().filter((spec) => spec.plain)).toEqual([])
  })
})

describe('finding the C4 shapes', () => {
  const entries = libraryEntries()
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(entries, typed)
    return found.entries[found.best]?.id
  }

  it('"c4" lists the ten in the Library, the person first, and to an agent that asks the catalogue', () => {
    expect(searchLibrary(entries, 'c4').entries.map((entry) => entry.id)).toEqual(IDS)
    expect(leads('c4')).toBe('c4-person')
    expect(findConcepts('c4').map((found) => found.id)).toEqual(IDS)
  })

  it.each([
    ['container', 'c4-container'],
    ['component', 'c4-component'],
    ['software system', 'c4-software-system'],
    ['deployment', 'c4-deployment-node'],
    ['infrastructure', 'c4-infrastructure-node'],
  ])('"%s", a word of the C4 shape\'s own name, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['system boundary', 'c4-boundary'],
    ['deployment node', 'c4-deployment-node'],
    ['infrastructure node', 'c4-infrastructure-node'],
  ])('"%s", the whole label of a C4 shape, which no older shape has, leads to it in the Library', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })

  it.each([
    ['person', 'person'],
    ['external system', 'external'],
    ['user', 'user'],
    ['vendor', 'external'],
    ['dependency', 'security-scan'],
    ['database', 'database'],
    ['queue', 'queue'],
    ['topic', 'queue'],
    ['messages', 'conversation'],
    ['files', 'shared-filesystem'],
    ['boundary', 'boundary'],
    ['machine', 'computer'],
    ['docker', 'package'],
    ['environment', 'dev-environment'],
  ])('"%s" still leads to the shape it led to before the C4 shapes came', (typed, id) => {
    expect(leads(typed)).toBe(id)
  })
})
