import type { Axis } from './words'

/**
 * Every sentence of the writer of a definition file: what it says of a thing of the drawing that is not in the
 * file, and why it writes no file at all. A word of the drawing (a label, a key, a value) reaches a sentence only
 * through `say`, which the writer's caller hands: it cuts the word and puts it in quotes that it cannot close.
 */

/** How a word of the drawing is said in a sentence. */
export type Say = (word: string) => string

/** The most that one file holds. */
export const MOST = { slots: 5000, letters: 2_000_000, key: 80 } as const

const grouped = (count: number): string => count.toLocaleString('en-US')

/** An axis in everyday words. */
const AXIS_SAID: Readonly<Record<Axis, string>> = { environment: 'environment', lane: 'kind of change', tenant: 'tenant', region: 'region' }

/** A count with its thing: `1 slot`, `7 slots`. */
export const counted = (count: number, one: string, several = `${one}s`): string => `${grouped(count)} ${count === 1 ? one : several}`

/** The names of a list as a sentence says them: the first three, then how many more. */
function firstOf(names: readonly string[], say: Say): string {
  const first = names.slice(0, 3).map((name) => say(name))
  const more = names.length - first.length
  const all = more > 0 ? [...first, `${grouped(more)} more`] : first
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`
}

/** Why no file is written. */
export const REFUSED = {
  noSlot: 'This drawing holds no slot. The shapes of "Abstract bindings" are slots.',
  tooManySlots: (slots: number): string => `This drawing holds ${grouped(slots)} slots; a definition file holds ${grouped(MOST.slots)} at the most.`,
  tooLong: (letters: number): string => `The definition would be ${grouped(letters)} letters long; a file holds ${grouped(MOST.letters)} at the most.`,
} as const

/** The sentences for what is not in the file, each for the words that `say` says. */
export function sentences(say: Say) {
  return {
    /* A slot that is left out. */
    noIs: (label: string): string => `${say(label)} does not say what it is.`,
    unknownIs: (label: string, is: string): string => `${say(label)} says it is ${say(is)}, which this map does not have.`,
    noMode: (label: string): string => `${say(label)} does not say who decides.`,
    noKind: (label: string): string => `${say(label)} is another service and does not say its kind.`,
    kindOfTheMap: (label: string, kind: string): string => `${say(label)} says the kind ${say(kind)}, which is a name of the map: pick it under "It is".`,
    noAbout: (label: string): string => `${say(label)} is a step of your own and does not say what it does.`,
    formOfNoStation: (label: string): string => `${say(label)} is a form: draw a connector from it into its station.`,
    formTwice: (label: string, station: string): string => `${say(label)} is a form that ${say(station)} has already: the second is not in the file.`,
    longKey: (label: string, letters: number): string => `${say(label)} gives a name of ${grouped(letters)} letters; a name in a file holds ${MOST.key}. Give it a Name in the file.`,
    keptWord: (label: string, key: string): string => `${say(label)} cannot be named ${say(key)} in a file. Give it a Name in the file.`,
    waitsForACheck: (label: string): string => `${say(label)} is not in the file: such a gate is written with its standing check.`,

    /* A slot that is written under another key, or not on the line. */
    twoAlike: (block: string, label: string, key: string): string => `Two slots under ${say(block)} are named ${say(label)}: the second is written ${say(key)}.`,
    notJoined: (label: string): string => `${say(label)} is not joined into the line.`,

    /* A key or a need of a slot. */
    noSuchNeed: (label: string, key: string, clause: string, needs: readonly string[]): string => `${say(label)} needs ${say(key)}, ${clause}.${needs.length > 0 ? ` Its needs: ${firstOf(needs, say)}.` : ''}`,
    statedElsewhere: (label: string, key: string): string => `${say(label)} needs ${say(key)}: a definition does not state it, because its values name products.`,
    notTaken: (label: string, key: string, text: string, takes: string): string => `${say(label)}: ${say(key)} is ${say(text)}. ${takes}`,
    noValue: (label: string, key: string): string => `${say(label)}: ${say(key)} has no value.`,
    againstAll: (label: string, key: string, text: string, forAll: string): string => `${say(label)}: ${say(key)} is ${say(text)}, and the definition says ${say(forAll)} for every slot.`,
    noSuchKey: (label: string, key: string): string => `${say(label)} says ${say(key)}: a definition has no such key there.`,
    oneOf: (words: readonly string[]): string => `It takes one of: ${words.join(', ')}.`,
    aList: 'It takes a list, such as [a, b].',
    shortNames: `A name in it holds ${MOST.key} letters at the most.`,
    nothingToDoWithout: 'The map names nothing that it could do without.',
    nameNotWritten: (name: string): string => `The name ${say(name)} is not in the file: a file may read such a word as yes or no.`,
    aWholeNumber: 'It takes a whole number from 1 to 999,999,999,999,999.',
    levelGiven: (lane: string, level: string): string => `${say(lane)} is written as level ${level}: its gates give it.`,

    /* What names a thing that is not in the file. */
    noScope: (label: string, axis: Axis): string => `${say(label)} differs for each ${AXIS_SAID[axis]}, and the card names none.`,
    usesGone: (label: string, other: string): string => `${say(label)} uses ${say(other)}, which is not in the file.`,
    turnRound: (from: string, to: string): string => `${say(from)} points at ${say(to)}: turn the connector round if ${say(to)} uses it.`,

    /* What is about no slot. */
    noId: (name: string): string => `${say(name)} gives no name for a file: the factory is written as "factory". Give the card a Name in the file.`,
    twoCards: (cards: number, label: string): string => `${grouped(cards)} cards stand on this drawing: the file follows ${say(label)}.`,
    noSlots: (shapes: number): string => (shapes === 1 ? '1 shape is no slot and is not in the file.' : `${grouped(shapes)} shapes are no slots and are not in the file.`),
    notYet: (checks: number, differs: number): string =>
      `This version does not write yet: ${[checks > 0 ? counted(checks, 'standing check') : '', differs > 0 ? `what differs in ${counted(differs, 'environment or kind of change', 'environments or kinds of change')}` : ''].filter(Boolean).join('; ')}.`,
  }
}

export type Sentences = ReturnType<typeof sentences>

/**
 * The one sentence of a message for what is not in the file: how many things, and the first of them; nothing
 * where the file holds everything.
 */
export function leftOutSaid(leftOut: readonly string[]): string | undefined {
  if (leftOut.length === 0) return undefined
  return leftOut.length === 1 ? `1 thing is not in the file: ${leftOut[0]}` : `${grouped(leftOut.length)} things are not in the file, the first: ${leftOut[0]}`
}
