import { fold } from '../commands/fuzzy'
import { called, DOORS } from './shapeAsked'
import type { Asked, Door } from './shapeAsked'

/**
 * Which typing a new shape moves: each typing of the shape, and each typing of another shape that it may answer, is asked of the catalogue as it stands and of the
 * catalogue with the shape laid in, door by door, and one line says what led and what leads now. Typings of a
 * door that led to one shape and lead now to one shape share a line. What led is a shape of a pack of a cloud
 * maker, and then a pair is typed and said, or it is any other row, and then a person rules. Which typed row
 * of which test pins a typing is not known here: the lines say so. Nothing is written.
 */

/** The seconds that the typings of one shape may take: past them the rest is not asked. */
const SECONDS_MOST = 60

/** The last line: a walk of a pack that came after reads the new shape as an older one. */
export const RUN_THE_WALKS = 'moves: the walks of the packs that came after may still be red: run them.'

/** Every beginning of what is said, in small letters, with no blank at its end. */
const beginningsOf = (said: string): string[] => Array.from({ length: said.length }, (_, at) => said.slice(0, at + 1).trimEnd())
/** What is said whole, and from each of its later words on. */
const fromEachWord = (said: string): string[] => fold(said).split(' ').map((_, at, words) => words.slice(at).join(' '))

/** The typings of a shape, each once: every beginning of its name, of its label and of their later words, and every word of its hint whole. */
export function typingsFor(shape: { name: string; label: string; hint: string }): string[] {
  return [...new Set([...[shape.name, shape.label].flatMap(fromEachWord).flatMap(beginningsOf), ...wordsOf(shape.hint)])]
}

/** The words of what is said, in small letters. */
const wordsOf = (said: string): string[] => fold(said).split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')

/**
 * The typings of other shapes that a shape may answer too, each once: of every beginning of their names and of
 * the later words of their names, those whose every word begins a word that the shape says of itself, in its
 * name, its label, its hint or its everyday words. "vpn g" is on the way to the name of a gateway, and a shape
 * of Google that is a VPN answers it.
 */
export function typingsShared(shape: { name: string; label: string; hint: string; words?: string }, names: readonly string[]): string[] {
  const own = wordsOf([shape.name, shape.label, shape.hint, shape.words ?? ''].join(' '))
  const ofItself = new Set(typingsFor(shape))
  const answers = (typed: string): boolean => typed.split(' ').every((word) => own.some((said) => said.startsWith(word)))
  return [...new Set(names.flatMap(fromEachWord).flatMap(beginningsOf))].filter((typed) => !ofItself.has(typed) && answers(typed))
}

/** What the lines are made from: the shape, its typings and those that it shares, both catalogues, which shapes are a cloud maker's, and a clock in milliseconds. */
export interface Moved {
  id: string
  typings: readonly string[]
  shared: readonly string[]
  before: (typed: string) => Asked
  now: (typed: string) => Asked
  ofAMaker: (id: string) => boolean
  clock: () => number
}

/** The lines of the typings that moved, door by door, then what was asked and how long it took, and the two lines that end them. */
export function movedLines({ id, typings, shared, before, now, ofAMaker, clock }: Moved): string[] {
  const began = clock()
  const moved = new Map<string, { door: Door; said: string; typed: string[] }>()
  let asked = 0
  let fresh = 0
  const all = [...typings, ...shared]
  for (const typed of all) {
    if (clock() - began > SECONDS_MOST * 1000) break
    asked += 1
    const [was, is] = [before(typed), now(typed)]
    for (const door of Object.keys(DOORS) as Door[]) {
      const [led, leads] = [was[door], is[door]]
      if (led === undefined && leads?.id === id) fresh += 1
      if (led === undefined || led.id === leads?.id) continue
      const to = leads === undefined ? 'no shape' : leads.id === id ? 'this shape' : called(leads)
      const verdict = ofAMaker(led.id) ? 'a shape of a pack of a cloud maker led: a pair to type and to say' : 'no shape of a cloud maker led: a ruling of a person'
      const line = moved.get(`${door} ${led.id} ${leads?.id}`) ?? { door, said: `${called(led)} -> ${to}: ${verdict}.`, typed: [] }
      line.typed.push(`"${typed}"`)
      moved.set(`${door} ${led.id} ${leads?.id}`, line)
    }
  }
  const seconds = ((clock() - began) / 1000).toFixed(1)
  const doors = Object.keys(DOORS).length
  return [
    ...(Object.keys(DOORS) as Door[]).flatMap((door) => [...moved.values()].filter((line) => line.door === door).map(({ said, typed }) => `moves: ${DOORS[door]}: ${typed.join(', ')}: ${said}`)),
    ...(asked < all.length ? [`moves: STOPPED: more than ${SECONDS_MOST} seconds passed after ${asked} of ${all.length} typings: the rest was not asked.`] : []),
    `moves: ${asked} typings asked by ${doors} doors in ${seconds} seconds, ${typings.length} of this shape and ${shared.length} of other shapes that it may answer: ${moved.size === 0 ? 'nothing moved' : moved.size === 1 ? 'one line above' : `${moved.size} lines above`}; ${fresh} of ${asked * doors} answers are this shape where no shape led.`,
    ...(moved.size > 0 ? ['moves: a typed row of a test may pin a typing that moved: the command cannot know which.'] : []),
    RUN_THE_WALKS,
  ]
}
