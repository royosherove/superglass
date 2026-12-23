import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { flattenToRoot, newSubDiagram } from '../model/diagrams'
import { createScenario } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { LIMITS, serializeDocument } from '../model/validate'
import { copyName, duplicateOf } from './duplicate'

/** A drawing with a diagram inside a shape, two phases, a scenario, a picture and a changed setting. */
function plan(): ArchDocument {
  const doc = createDocument('Plan')
  const layerId = doc.layers[0].id
  const team = createNode({ id: 'n_team', layerId, kind: 'hexagon', label: 'Team', x: 0, z: 0 })
  const photo = createNode({ id: 'n_photo', layerId, kind: 'image', label: 'Photo', x: 320, z: 0 })
  const inside = newSubDiagram('Inside the team', 'g_team')
  const worker = createNode({ id: 'n_worker', layerId: inside.layers[0].id, kind: 'box', label: 'Worker', x: 0, z: 0 })
  return {
    ...doc,
    nodes: { [team.id]: { ...team, explodesTo: inside.id }, [photo.id]: { ...photo, imageSrc: 'data:image/png;base64,AAAA' } },
    diagrams: { [inside.id]: { ...inside, nodes: { [worker.id]: worker } } },
    phases: [
      { id: 'p_today', name: 'Today' },
      { id: 'p_pilot', name: 'Pilot' },
    ],
    factory: { scenarios: [createScenario({ name: 'A busy day' })] } as ArchDocument['factory'],
    settings: { ...doc.settings, gridSize: doc.settings.gridSize * 2 },
  }
}

/** What a file of `doc` would hold, but for the two things a copy has of its own. */
const fileBut = (doc: ArchDocument): string => serializeDocument({ ...doc, id: 'd_same', name: 'Same' })

describe('the copy of a diagram', () => {
  it('holds everything a file of the first holds: the diagram inside a shape, the phases, the scenario, the picture and the changed setting', () => {
    const first = plan()
    const copy = duplicateOf(first, [])
    expect(fileBut(copy)).toBe(fileBut(first))
    expect(copy.diagrams?.g_team.nodes.n_worker.label).toBe('Worker')
    expect(copy.phases?.map((phase) => phase.name)).toEqual(['Today', 'Pilot'])
    expect(copy.factory?.scenarios.map((scenario) => scenario.name)).toEqual(['A busy day'])
    expect(copy.nodes.n_photo.imageSrc).toBe('data:image/png;base64,AAAA')
    expect(copy.settings.gridSize).toBe(first.settings.gridSize)
  })

  it('has an id of its own, and a new one each time', () => {
    const first = plan()
    const ids = [first.id, duplicateOf(first, []).id, duplicateOf(first, []).id]
    expect(new Set(ids).size).toBe(3)
    expect(ids.every((id) => id.startsWith('d'))).toBe(true)
  })

  it('leaves the first as it was, to the letter', () => {
    const first = plan()
    const before = serializeDocument(first)
    duplicateOf(first, [])
    expect(serializeDocument(first)).toBe(before)
  })

  it('is the whole document at the top of the drawing, whichever diagram inside a shape was open', () => {
    const first = plan()
    const inside = first.diagrams!.g_team
    const { diagrams: _diagrams, ...top } = first
    const open: ArchDocument = {
      ...first,
      layers: inside.layers,
      groundLayerId: inside.groundLayerId,
      nodes: { ...inside.nodes, n_new: createNode({ id: 'n_new', layerId: inside.layers[0].id, kind: 'box', label: 'New', x: 320, z: 0 }) },
      edges: inside.edges,
      views: inside.views,
      openDiagramId: inside.id,
      trail: [{ ...top, diagramId: null } as unknown as NonNullable<ArchDocument['trail']>[number]],
    }
    const copy = duplicateOf(open, [])
    expect(copy.openDiagramId ?? null).toBeNull()
    expect(copy.trail ?? []).toEqual([])
    expect(Object.keys(copy.nodes)).toEqual(['n_team', 'n_photo'])
    expect(Object.keys(copy.diagrams!.g_team.nodes)).toEqual(['n_worker', 'n_new'])
    expect(fileBut(copy)).toBe(fileBut(flattenToRoot(open)))
  })

  it('is named after the first with “copy” at its end', () => {
    expect(duplicateOf(plan(), []).name).toBe('Plan copy')
  })
})

describe('the name of a copy', () => {
  it('counts from 2 where a diagram that is open is called so already', () => {
    expect(copyName('Plan', ['Plan'])).toBe('Plan copy')
    expect(copyName('Plan', ['Plan', 'Plan copy'])).toBe('Plan copy 2')
    expect(copyName('Plan', ['Plan copy 2', 'Plan', 'Plan copy'])).toBe('Plan copy 3')
  })

  it('adds the word to a name that ends with it already, as the copy of a layer does', () => {
    expect(copyName('Plan copy', ['Plan copy'])).toBe('Plan copy copy')
  })

  it(`cuts a name of ${LIMITS.name} letters so that the end fits`, () => {
    const long = 'x'.repeat(LIMITS.name)
    const first = copyName(long, [long])
    expect(first).toHaveLength(LIMITS.name)
    expect(first.endsWith('x copy')).toBe(true)
    const second = copyName(long, [long, first])
    expect(second).toHaveLength(LIMITS.name)
    expect(second.endsWith('x copy 2')).toBe(true)
  })

  it('never cuts a sign of two halves in two', () => {
    const face = String.fromCodePoint(0x1f600)
    const name = copyName(face.repeat(LIMITS.name / 2), [])
    expect(name.endsWith(`${face} copy`)).toBe(true)
    expect(name.length).toBeLessThanOrEqual(LIMITS.name)
    // No half of a sign stands alone at the cut.
    expect(name.slice(0, -' copy'.length)).toBe(face.repeat((name.length - ' copy'.length) / 2))
  })

  it('takes a flag written in several signs out whole where the cut falls inside it', () => {
    const flag = String.fromCodePoint(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)
    expect(copyName(`${'n'.repeat(LIMITS.name - 10)}${flag}`, [])).toBe(`${'n'.repeat(LIMITS.name - 10)} copy`)
  })

  it('is the word alone for a name of spaces', () => {
    expect(copyName('   ', [])).toBe('copy')
  })
})
