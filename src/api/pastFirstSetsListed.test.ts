import { describe, expect, it } from 'vitest'
import { standsBackFor } from '../model/arrivals'
import { conceptById } from '../model/defaults'
import { namedWhole, shapesOfPack, walksPastFirstSets } from '../testing/pastFirstSetsWalk'
import { findConcepts, isAwsConcept } from './catalogue'
import type { ConceptInfo } from './catalogue'

const WALKS = walksPastFirstSets()
const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/**
 * Whether a concept holds every typed word, as a reader of the answer would judge it: a concept of the catalogue by the letters of its id, name,
 * label, section, hint and basic shape and by the beginnings of its everyday words; a service of AWS by the beginnings of its words, a word of one
 * or two letters by the words of its names alone.
 */
function holdsEvery(concept: ConceptInfo, typed: readonly string[]): boolean {
  const own = `${concept.id} ${concept.name} ${concept.label} ${concept.group} ${concept.hint} ${concept.kind}`.toLowerCase()
  if (isAwsConcept(concept)) {
    const names = wordsOf(`${concept.id} ${concept.name} ${concept.label} ${concept.short}`)
    const all = [...names, ...wordsOf(`${concept.hint} ${concept.category}`)]
    return typed.every((word) => (word.length > 2 ? all : names).some((part) => part.startsWith(word)))
  }
  const everyday = wordsOf(conceptById(concept.id)?.words ?? '')
  return typed.every((word) => own.includes(word) || everyday.some((part) => part.startsWith(word)))
}

describe('a shape that came to a pack after the first set of that pack, in a search of the catalogue', () => {
  it('is listed before no other shape that holds every typed word, for every typing short of its whole name, its whole label and the word of its pack', () => {
    expect(WALKS.length).toBeGreaterThan(0)
    const few: string[] = []
    const ahead: string[] = []
    for (const walked of WALKS) {
      let besideAnother = 0
      for (const typed of walked.typings) {
        const words = wordsOf(typed)
        const found = findConcepts(typed)
        const at = found.findIndex((concept) => concept.id === walked.shape)
        const others = found.filter((concept) => concept.id !== walked.shape && !standsBackFor(concept.id, words))
        if (others.length > 0) besideAnother++
        if (at < 0) continue
        // The first of a list only where nothing else was found; and before no other shape that holds every word.
        const passed = found.slice(at + 1).find((concept) => others.includes(concept) && holdsEvery(concept, words))
        if (passed !== undefined) ahead.push(`${typed}: ${walked.shape} before ${passed.id}`)
        else if (at === 0 && others.length > 0 && !holdsEvery(found[0], words)) ahead.push(`${typed}: ${walked.shape} first with some of the words, before ${others[0].id}`)
      }
      if (besideAnother <= 10) few.push(walked.shape)
    }
    expect(few).toEqual([])
    expect(ahead).toEqual([])
  }, 600_000)

  it('is the first answer for its whole name and for its whole label, in small letters and in capitals', () => {
    const elsewhere = WALKS.flatMap((walked) => namedWhole(walked).flatMap((typed) => (findConcepts(typed)[0]?.id === walked.shape ? [] : [`${typed}: ${findConcepts(typed)[0]?.id}`])))
    expect(elsewhere).toEqual([])
  })

  it('is listed with its pack in the order of the pack, the first shape of the pack first, where the word of the pack is typed', () => {
    for (const pack of new Set(WALKS.map((walked) => walked.pack))) {
      const shapes = shapesOfPack(pack)
      for (const typed of [pack, pack.toUpperCase(), `${pack} bindings`]) {
        const found = findConcepts(typed).map((concept) => concept.id)
        expect(found.filter((shape) => shapes.includes(shape)), typed).toEqual(shapes)
        expect(found[0], typed).toBe(shapes[0])
      }
    }
  })
})
