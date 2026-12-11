import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import { AWS_SECTION } from './aws'
import { BASIC_SHAPES } from './families'
import { RECENT_SECTION } from './library'
import { isGeneralPack, packGroups, packOfConcept } from './packGroups'

/** The packs that ship shapes, as the Library lists them: each under its name, beside the family it belongs with. */
const NAMES = [
  'Agents',
  'Agent processes',
  'People',
  'Channels',
  'Triggers',
  'Workflows',
  'Harnesses',
  'Kiro',
  'Strands',
  'Models',
  'Decisions',
  'Context',
  'Extensions',
  'Tools',
  'Work and code',
  'CI/CD',
  'Tests',
  'Environments',
  'Access and safety',
  'Flow',
  'Architecture',
  'C4 model',
  'Abstract bindings',
]

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')

describe('the packs as the Library groups them', () => {
  const packs = packGroups()

  it('are the packs that ship shapes, by their names: a pack named as a category stands where the category stands, any other right after the pack of its first shape’s category', () => {
    expect(packs.map((pack) => pack.group)).toEqual(NAMES)
  })

  it('say the folder of each pack and its own sentence', () => {
    expect(packs.map((pack) => pack.pack)).toEqual([
      'agents', 'agent-processes', 'people', 'channels', 'triggers', 'workflows', 'harnesses', 'kiro', 'strands', 'models', 'decisions', 'context',
      'extensions', 'tools', 'work-and-code', 'ci-cd', 'tests', 'environments', 'access-and-safety', 'flow', 'architecture', 'c4', 'abstract',
    ])
    for (const pack of packs) expect(pack.about.trim(), pack.group).not.toBe('')
    expect(packs.find((pack) => pack.pack === 'c4')?.about).toBe('The C4 model as shapes, from a person and a software system down to a component, with a boundary and deployment nodes.')
  })

  it('hold every shape of the catalogue once, the shapes of a pack in the catalogue’s order', () => {
    const held = packs.flatMap((pack) => pack.concepts.map((concept) => concept.id))
    expect([...held].sort()).toEqual(CONCEPTS.map((concept) => concept.id).sort())
    for (const pack of packs) {
      const own = new Set(pack.concepts.map((concept) => concept.id))
      expect(pack.concepts, pack.group).toEqual(CONCEPTS.filter((concept) => own.has(concept.id)))
    }
    expect(packs.map((pack) => pack.concepts.length)).toEqual([11, 13, 9, 15, 18, 6, 13, 9, 9, 7, 6, 10, 9, 4, 13, 18, 12, 8, 7, 8, 12, 10, 14])
  })

  it('have names that begin with the letters of their folders, and none that another section of the Library has', () => {
    for (const pack of packs) expect(letters(pack.group).startsWith(letters(pack.pack)), pack.group).toBe(true)
    expect(new Set(packs.map((pack) => pack.group)).size).toBe(packs.length)
    for (const taken of [RECENT_SECTION, AWS_SECTION, BASIC_SHAPES]) expect(NAMES).not.toContain(taken)
  })

  it('begin with a shape that is no zone wherever a pack has one', () => {
    for (const pack of packs) {
      if (pack.concepts.some((concept) => concept.kind !== 'zone')) expect(pack.concepts[0].kind, pack.group).not.toBe('zone')
    }
  })

  it('know the pack of a shape by its name, and of nothing else', () => {
    expect(packOfConcept('kiro-ide')).toBe('Kiro')
    expect(packOfConcept('strands-factory')).toBe('Strands')
    expect(packOfConcept('c4-person')).toBe('C4 model')
    expect(packOfConcept('abstract-definition')).toBe('Abstract bindings')
    expect(packOfConcept('claude-code')).toBe('Harnesses')
    for (const concept of CONCEPTS) expect(NAMES, concept.id).toContain(packOfConcept(concept.id))
    for (const none of ['aws-lambda', 'no-such-shape', '', null, undefined]) expect(packOfConcept(none), String(none)).toBeNull()
  })

  it('count as general the pack named Flow and the pack named Architecture, and no other', () => {
    expect(NAMES.filter(isGeneralPack)).toEqual(['Flow', 'Architecture'])
  })
})
