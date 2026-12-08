import type { ArchDocument, ID } from '../model/types'
import { bindingsOf, fold, placesOf } from './binding'
import { conceptOfArn, conceptOfType } from './kinds'
import { boundMap, shapeFor } from './route'
import { clash, severalFit, severalThings } from './words'

/** A thing that was found in an account or seen in what it said. */
export interface Thing {
  /** Its keys, most exact first (`keys.ts`). */
  keys: readonly string[]
  /** Its CloudFormation type: '' where none is known. */
  type: string
  name: string
}

/** The shape a thing may be bound to with no guess, or none with why. */
export interface SureMatch {
  thing: Thing
  shape: ID | null
  /** `bound`: a shape stands for it already. `concept`: the one unbound shape of its kind. `name`: the one unbound shape with its name. */
  how: 'bound' | 'concept' | 'name' | 'none'
  why?: string
}

/**
 * THE ONE HOME of "never a guess between two" in binding: for each thing, in this order, a shape already bound
 * to it; the ONE unbound shape of the concept its kind names; the one unbound shape whose text is its name. Two
 * candidates are none, with why; and a shape that two things fit is given to neither.
 */
export function sureMatches(things: readonly Thing[], doc: ArchDocument): SureMatch[] {
  const map = boundMap(doc)
  const unbound = placesOf(doc).shapes.filter(({ node }) => bindingsOf(node).length === 0)
  const one = (thing: Thing): SureMatch => {
    const bound = shapeFor(thing.keys, map)
    if (bound !== null) return 'shape' in bound ? { thing, shape: bound.shape, how: 'bound' } : { thing, shape: null, how: 'none', why: clash(bound.clash) }
    const concept = conceptOfType(thing.type) ?? thing.keys.map(conceptOfArn).find((found) => found !== null) ?? null
    const ofKind = concept === null ? [] : unbound.filter(({ node }) => node.concept === concept)
    if (ofKind.length === 1) return { thing, shape: ofKind[0].node.id, how: 'concept' }
    if (ofKind.length > 1) return { thing, shape: null, how: 'none', why: severalFit(ofKind.length, 'are of its kind') }
    const name = fold(thing.name)
    const called = name === '' ? [] : unbound.filter(({ node }) => fold(node.label) === name)
    if (called.length === 1) return { thing, shape: called[0].node.id, how: 'name' }
    return called.length > 1 ? { thing, shape: null, how: 'none', why: severalFit(called.length, 'have its name') } : { thing, shape: null, how: 'none' }
  }
  const matches = things.map(one)
  // A shape that two things fit by their kind or their name is a guess between two things: neither gets it.
  const wanted = new Map<ID, number>()
  for (const { shape, how } of matches) if (shape !== null && how !== 'bound') wanted.set(shape, (wanted.get(shape) ?? 0) + 1)
  return matches.map((match) => {
    const fit = match.shape !== null && match.how !== 'bound' ? (wanted.get(match.shape) ?? 0) : 0
    return fit > 1 ? { thing: match.thing, shape: null, how: 'none', why: severalThings(fit) } : match
  })
}
