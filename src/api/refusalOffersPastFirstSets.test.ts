import { describe, expect, it } from 'vitest'
import { FIRST_SETS, offeredLateShapesLast, pastFirstSets } from '../model/arrivals'
import { conceptById, CONCEPTS, SHIPPED_PACKS } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { findConcept, offeredFor } from './conceptNamed'

const PACK = 'abstract'
const neighbour = conceptById('abstract-platform-context-memory')
if (neighbour === undefined) throw new Error('the pack Abstract bindings has no part of a platform')

/** Two parts of a platform, laid behind the shapes of the pack whether or not the pack has them: each holds a word that older shapes are found by. */
const LAID: readonly ConceptSpec[] = [
  { ...neighbour, id: 'abstract-platform-orchestration', name: 'Orchestration', label: 'Orchestration', hint: 'Takes each task from station to station as one run', words: 'abstract bindings platform workflow engine' },
  { ...neighbour, id: 'abstract-platform-isolated-runtime', name: 'Isolated runtime', label: 'Isolated runtime', hint: 'Runs the work of one task apart from every other', words: 'abstract bindings platform sandbox' },
]
const laid = new Set(LAID.map((spec) => spec.id))
const catalogue = [...CONCEPTS.filter((spec) => !laid.has(spec.id)), ...LAID]
const shapesOfThePack = (SHIPPED_PACKS.find((pack) => pack.id === PACK)?.shapes ?? []).filter((shape) => !laid.has(shape.id))
const past = pastFirstSets([{ id: PACK, shapes: [...shapesOfThePack, ...LAID] }], FIRST_SETS)

/** The ids that a refusal offers for a text, with the two parts laid. */
const offered = (written: string): readonly string[] => offeredFor(written, catalogue, past)

/** The ids that the refusal of the app names for a text, in its order. */
function refused(written: string): string[] {
  let said = ''
  try {
    findConcept((message) => {
      throw new Error(message)
    }, written)
  } catch (error) {
    said = String(error)
  }
  return [...(said.match(/Did you mean ([^?]*)\?/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((hit) => hit[1])
}

describe('what a refusal offers for a text that names no shape, with shapes past the first set of their pack', () => {
  it('lays its two parts past the first set', () => {
    expect([...past.keys()]).toEqual(expect.arrayContaining([...laid]))
    const ends = FIRST_SETS.find((set) => set.pack === PACK)?.ends ?? ''
    expect([shapesOfThePack.some((shape) => shape.id === ends), past.has(ends)]).toEqual([true, false])
  })

  it.each([
    ['orchestator', ['orchestrator']],
    ['runtime', ['agent-runtime', 'aws-bedrock-agentcore-runtime']],
  ])('"%s" is offered what it was offered before such a shape came, in that order', (written, ids) => {
    // With the two parts counted as shapes of a first set, one of them is among the offers.
    expect(offeredFor(written, catalogue, new Map()).some((id) => laid.has(id))).toBe(true)
    expect(offered(written)).toEqual(ids)
  })

  it('a text that only such a shape answers is offered that shape', () => {
    expect(offered('isolated-runtim')).toEqual(['abstract-platform-isolated-runtime'])
    expect(offered('platform orchestration')).toEqual(['abstract-platform-orchestration'])
  })

  it('the word of the pack and the whole name of such a shape behind the word of AWS offer it as before', () => {
    expect(offered('abstract runtime')).toEqual(offeredFor('abstract runtime', catalogue, new Map()))
    expect(offered('abstract runtime')).toContain('abstract-platform-isolated-runtime')
    expect(offered('AWS Isolated runtime')).toContain('abstract-platform-isolated-runtime')
  })

  it('asks once where no shape that stands back is found, and a second time without those where one is', () => {
    const shapes = ['old', 'late', 'named', 'asked'].map((id) => ({ id }))
    const late = new Map([['late', 'grows'], ['named', 'grows'], ['asked', 'other']])
    const written = { words: ['other'], names: (shape: { id: string }) => shape.id === 'named' }
    const asked: string[][] = []
    const offersOf = (finds: (id: string) => boolean) => (among: ReadonlyArray<{ id: string }>) => {
      asked.push(among.map((shape) => shape.id))
      return among.map((shape) => shape.id).filter(finds)
    }
    expect(offeredLateShapesLast(shapes, offersOf((id) => id !== 'late'), written, late)).toEqual(['old', 'named', 'asked'])
    expect(asked).toEqual([['old', 'late', 'named', 'asked']])
    asked.length = 0
    expect(offeredLateShapesLast(shapes, offersOf(() => true), written, late)).toEqual(['old', 'named', 'asked'])
    expect(asked).toEqual([['old', 'late', 'named', 'asked'], ['old', 'named', 'asked']])
    expect(offeredLateShapesLast(shapes, offersOf((id) => id === 'late'), written, late)).toEqual(['late'])
  })

  it('the app refuses a text as a catalogue without its shapes past the first sets would, and offers such a shape where that offers nothing', () => {
    const late = pastFirstSets(SHIPPED_PACKS, FIRST_SETS)
    const before = CONCEPTS.filter((spec) => !late.has(spec.id))
    for (const written of ['intake', 'observability', 'scheduled', 'handoff intake', 'memory']) {
      const without = offeredFor(written, before)
      expect(without.length, written).toBeGreaterThan(0)
      expect(refused(written), written).toEqual(without)
    }
    expect(refused('intake')).toEqual(['abstract-station-intake'])
    expect(refused('issue tracker')).toEqual(['abstract-intake-issue-tracker'])
    expect(refused('feedback')).toEqual(['abstract-intake-customer-voice'])
  })
})
