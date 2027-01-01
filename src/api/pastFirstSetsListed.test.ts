import { describe, expect, it } from 'vitest'
import { standsBackFor } from '../model/arrivals'
import { conceptById } from '../model/defaults'
import { aProductGivesWay } from '../model/productShapes'
import { metTooFew, namedWhole, shapesOfPack, walksPastFirstSets } from '../testing/pastFirstSetsWalk'
import { findConcepts, isAwsConcept } from './catalogue'
import type { ConceptInfo } from './catalogue'
import { askedOfAws, wholeText, wordsOf } from './searchWords'

const WALKS = walksPastFirstSets()
const partsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/**
 * Whether a concept holds every typed word, as a reader of the answer would judge it: a concept of the catalogue by the letters of its id, name,
 * label, section, hint and basic shape and by the beginnings of its everyday words; a service of AWS as the search reads it: without the words of
 * its vendor, by the beginnings of the words of its names, of its hint for a word of three letters or more, and by a whole word of its category.
 */
function holdsEvery(concept: ConceptInfo, typed: readonly string[]): boolean {
  const own = `${concept.id} ${concept.name} ${concept.label} ${concept.group} ${concept.hint} ${concept.kind}`.toLowerCase()
  if (isAwsConcept(concept)) {
    const [names, hint, category] = [`${concept.id} ${concept.name} ${concept.label} ${concept.short}`, concept.hint, concept.category].map((text) => wholeText(text).split(' '))
    const begins = (parts: readonly string[], word: string): boolean => parts.some((part) => part.startsWith(word))
    return askedOfAws(typed).every((word) => begins(names, word) || (word.length > 2 && begins(hint, word)) || category.includes(word))
  }
  const everyday = partsOf(conceptById(concept.id)?.words ?? '')
  return typed.every((word) => own.includes(word) || everyday.some((part) => part.startsWith(word)))
}

/** Whether each typed word is a whole word of what a shape of the catalogue is called, of its name, its label and its everyday words, and none that it gives way for. */
function isCalled(concept: ConceptInfo, typed: readonly string[]): boolean {
  const called = partsOf(`${concept.name} ${concept.label} ${conceptById(concept.id)?.words ?? ''}`)
  return !isAwsConcept(concept) && typed.every((word) => called.includes(word) && !aProductGivesWay(concept.id, word))
}

describe('a shape that came to a pack after the first set of that pack, in a search of the catalogue', () => {
  it('is listed before no other shape that holds every typed word, short of its whole name, its whole label and the word of its pack; with whole words of its name it is first only where no other is called so', () => {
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
        const inItsName = words.every((word) => [...wordsOf(walked.name), ...partsOf(walked.name)].includes(word))
        const passed = found.slice(at + 1).find((concept) => others.includes(concept) && holdsEvery(concept, words) && (!inItsName || (at === 0 && isCalled(concept, words))))
        if (passed !== undefined) ahead.push(`${typed}: ${walked.shape} before ${passed.id}`)
        else if (at === 0 && others.length > 0 && !holdsEvery(found[0], words)) ahead.push(`${typed}: ${walked.shape} first with some of the words, before ${others[0].id}`)
      }
      if (metTooFew(walked, besideAnother)) few.push(walked.shape)
    }
    expect(few).toEqual([])
    expect(ahead).toEqual([])
  }, 600_000)

  it.each([
    ['production a', 'aws-continuum-threats'],
    ...['ide', 'iden', 'ident', 'identi', 'identit'].map((end) => [`access and ${end}`, 'aws-continuum-agents']),
  ])('"%s" finds the service %s by some of its words, and the judge says so as the search does', (typed, service) => {
    const services = findConcepts(typed).filter(isAwsConcept)
    const every = services.map((concept) => holdsEvery(concept, wordsOf(typed)))
    // The search lists the services that hold every word before those that hold some.
    expect(every.lastIndexOf(true)).toBeLessThan(every.includes(false) ? every.indexOf(false) : every.length)
    expect(every[services.findIndex((concept) => concept.id === service)]).toBe(false)
  })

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
