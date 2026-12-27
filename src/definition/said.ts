import { byNumber } from './oneLine'
import type { Axis } from './words'

/**
 * Every sentence of the writer of a definition file: what it says of a thing of the drawing that is not in the
 * file, and why it writes no file at all. A word of the drawing (a label, a key, a value) reaches a sentence only
 * through `say`, which the writer's caller hands: it cuts the word and puts it in quotes that it cannot close.
 * U+FFFE and U+FFFF of the word are said by their numbers, as the file writes them.
 * The reader of a value is handed `say` too, for the key that its own sentence names.
 */

/** How a word of the drawing is said in a sentence. */
export type Say = (word: string) => string

/** The most that one file holds. */
export const MOST = { slots: 5000, letters: 2_000_000, key: 80 } as const

const grouped = (count: number): string => count.toLocaleString('en-US')

/** An axis in everyday words, and its values as the card names them. */
const AXIS_SAID: Readonly<Record<Axis, string>> = { environment: 'environment', lane: 'kind of change', tenant: 'tenant', region: 'region' }
const AXIS_VALUES_SAID: Readonly<Record<Axis, string>> = { environment: 'environments', lane: 'kinds of change', tenant: 'tenants', region: 'regions' }

/** A count with its thing: `1 slot`, `7 slots`. */
const counted = (count: number, one: string): string => `${grouped(count)} ${one}${count === 1 ? '' : 's'}`

/** The parts of a list as a sentence joins them: `a`, `a and b`, `a, b and c`. */
const joined = (parts: readonly string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)

/** The names of a list as a sentence says them: the first three, then how many more. */
function firstOf(names: readonly string[], say: Say): string {
  const first = names.slice(0, 3).map((name) => say(name))
  const more = names.length - first.length
  return joined(more > 0 ? [...first, `${grouped(more)} more`] : first)
}

/** What a file holds, as a message counts it: its slots and its forms, and its standing checks where it holds one. */
export function holdsSaid(file: { readonly slots: number; readonly forms: number; readonly checks: number }): string {
  return joined([counted(file.slots, 'slot'), counted(file.forms, 'form'), ...(file.checks > 0 ? [counted(file.checks, 'standing check')] : [])])
}

/** Why no file is written. */
export const REFUSED = {
  noSlot: 'This drawing holds no slot. The shapes of "Abstract bindings" are slots.',
  tooManySlots: (slots: number): string => `This drawing holds ${grouped(slots)} slots; a definition file holds ${grouped(MOST.slots)} at the most.`,
  tooLong: (letters: number): string => `The definition would be ${grouped(letters)} letters long; a file holds ${grouped(MOST.letters)} at the most.`,
} as const

/** U+FFFE and U+FFFF, which are no letters. */
const NO_LETTERS = /[\ufffe\uffff]/g

/** The sentences for what is not in the file, each for the words that `handed` says, with no such mark as it came. */
export function sentences(handed: Say) {
  const say: Say = (word) => handed(word).replace(NO_LETTERS, (mark) => byNumber(mark.charCodeAt(0)))
  const notOf = (label: string, value: string, thing: string): string => `${say(label)}: ${say(value)} is no ${thing} of this definition.`
  /** How a sentence about the conditions of a rule begins: the slot, the need, and the first three names with how many more. */
  const ruleLeaves = (label: string, need: string, names: readonly string[], none: boolean): string => `${say(label)}: ${say(need)} ${none ? 'is left out with' : 'leaves out'} ${firstOf(names, say)}: `
  return {
    /* How a word of the drawing is said: for the reader of a value, whose sentence stands beside these. */
    say,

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
    waitsForACheck: (label: string): string => `${say(label)} is written once a standing check says what a person always decides.`,

    /* A slot that is written under another key, or not on the line. */
    twoAlike: (block: string, label: string, key: string): string => `Two slots under ${say(block)} are named ${say(label)}: the second is written ${say(key)}.`,
    notJoined: (label: string): string => `${say(label)} is not joined into the line.`,

    /* A key or a need of a slot. */
    noSuchNeed: (label: string, key: string, clause: string, needs: readonly string[]): string => `${say(label)} needs ${say(key)}, ${clause}.${needs.length > 0 ? ` Its needs: ${firstOf(needs, say)}.` : ''}`,
    statedElsewhere: (label: string, key: string): string => `${say(label)} needs ${say(key)}: a definition does not state it, because its values name products.`,
    notTaken: (label: string, key: string, text: string, takes: string): string => `${say(label)}: ${say(key)} is ${say(text)}. ${takes}`,
    noValue: (label: string, key: string): string => `${say(label)}: ${say(key)} has no value.`,
    noText: (label: string, fact: string): string => `${say(label)}: ${say(fact)} is no text. A fact takes one line of text.`,
    againstAll: (label: string, key: string, text: string, forAll: string): string => `${say(label)}: ${say(key)} is ${say(text)}, and the definition says ${say(forAll)} for every slot.`,
    partName: (label: string, part: string, instead: string): string => `${say(label)}: the part ${say(part)} is left out. A part's name takes small letters, digits and hyphens${instead === '' ? '' : `: name it ${say(instead)}`}.`,
    noSuchKey: (label: string, key: string): string => `${say(label)} says ${say(key)}: a definition has no such key there.`,
    oneOf: (words: readonly string[]): string => `It takes one of: ${words.join(', ')}.`,
    aList: 'It takes a list, such as [a, b].',
    keysInBraces: 'It takes the keys that differ there, in braces.',
    notAlong: (label: string, value: string, per: string, axis: Axis): string => `${say(label)} says what differs in the ${AXIS_SAID[axis]} ${say(value)}: add ${say(axis)} to its fact ${say(per)}.`,
    standsElsewhere: (label: string, is: string): string => `${say(label)} says it is ${say(is)}, which belongs in another part of the file: draw it as a slot of its own.`,
    keepsThere: (label: string, is: string, keys: readonly string[]): string => {
      const them = keys.length === 1 ? 'it' : 'them'
      return `${say(label)} says it is ${say(is)}, which cannot have ${joined(keys.map((key) => say(key)))}: the slot says ${them}, and a file keeps ${them} there.`
    },
    shortNames: `A name in it holds ${MOST.key} letters at the most.`,

    /* The conditions of a gate's rule that are left out, one sentence a reason: `none` where no condition of the rule is left, so that the rule is not written. */
    conditionsNotListed: (label: string, need: string, names: readonly string[], none: boolean, own?: { readonly when: string; readonly key: string }): string =>
      `${ruleLeaves(label, need, names, none)}a file knows no such condition.${own ? ` Use ${say(own.when)} with a sentence under ${say(own.key)}.` : ''}`,
    conditionsOfOtherGates: (label: string, need: string, names: readonly string[], none: boolean, gate: string): string => `${ruleLeaves(label, need, names, none)}a ${say(gate)} does not read ${names.length === 1 ? 'it' : 'them'}.`,
    conditionsWithOtherKeys: (label: string, need: string, names: readonly string[], none: boolean, keys: readonly string[]): string => {
      const takes = keys.length === 0 ? 'no key beside its name' : `the key${keys.length === 1 ? '' : 's'} ${joined(keys.map((key) => say(key)))} alone`
      return `${ruleLeaves(label, need, names, none)}${names.length === 1 ? 'it takes' : 'each takes the keys of its kind: the first takes'} ${takes}.`
    },
    nothingToDoWithout: 'The map names nothing that it could do without.',
    nameNotWritten: (name: string): string => `The name ${say(name)} is not in the file: a file may read such a word as yes or no.`,
    aWholeNumber: 'It takes a whole number from 1 to 999,999,999,999,999.',
    levelGiven: (lane: string, level: string): string => `${say(lane)} is written as level ${level}: its gates give it.`,

    /* A standing check that is left out. */
    unknownCheck: (label: string, check: string): string => `${say(label)} names the check ${say(check)}, which this version does not know.`,
    noOnBreak: (label: string): string => `${say(label)} does not say what happens when it breaks.`,
    cannotRefuse: (label: string, takes: string): string => `${say(label)} cannot turn a change down: its check looks at what runs. ${takes}`,
    twoChecksAlike: (id: string): string => `Two standing checks are named ${say(id)}: the second is not in the file.`,
    noCheckId: (label: string, fact: string): string => `${say(label)} gives no id that a file can hold: say one of ${MOST.key} letters at the most as its fact ${say(fact)}.`,

    /* What names a thing that is not in the file. */
    noScope: (label: string, axis: Axis): string => `${say(label)} differs for each ${AXIS_SAID[axis]}, and the card names none.`,
    usesGone: (label: string, other: string): string => `${say(label)} uses ${say(other)}, which is not in the file.`,
    usesItself: (label: string, path: string): string => `${say(label)} uses ${say(path)}: a slot cannot use itself.`,
    turnRound: (from: string, to: string): string => `${say(from)} points at ${say(to)}: turn the connector round if ${say(to)} uses it.`,
    noSuchValue: (label: string, value: string, axis: Axis): string => `${say(label)}: ${say(value)} is no ${AXIS_SAID[axis]} of this definition: the card names its ${AXIS_VALUES_SAID[axis]}.`,
    noSuchData: (label: string, value: string): string => notOf(label, value, 'kind of data'),
    noSuchSlot: (label: string, value: string): string => notOf(label, value, 'slot'),
    boundaryNotDrawn: (label: string, boundary: string): string => `${say(label)}: no slot of this definition needs ${say(boundary)}.`,

    /* What is about no slot. */
    noId: (name: string): string => `${say(name)} gives no name for a file: the factory is written as "factory". Give the card a Name in the file.`,
    twoCards: (cards: number, label: string): string => `${grouped(cards)} cards stand on this drawing: the file follows ${say(label)}.`,
    noSlots: (shapes: number): string => (shapes === 1 ? '1 shape is no slot and is not in the file.' : `${grouped(shapes)} shapes are no slots and are not in the file.`),
  }
}

export type Sentences = ReturnType<typeof sentences>

/**
 * The sentences about a slot as it reads for one value of an axis. `name` stands for the slot there wherever a
 * rule of a slot names it, and is said as the label and then the value, each a word of its own: a label that is
 * cut keeps its place.
 */
export function sentencesThere(say: Say, label: string, value: string): { readonly name: string; readonly said: Sentences } {
  const name = `${label} in ${value}`
  return { name, said: sentences((word) => (word === name ? `${say(label)} in ${say(value)}` : say(word))) }
}

/**
 * The one sentence of a message for what is not in the file: how many things, and the first of them; nothing
 * where the file holds everything.
 */
export function leftOutSaid(leftOut: readonly string[]): string | undefined {
  if (leftOut.length === 0) return undefined
  return leftOut.length === 1 ? `1 thing is not in the file: ${leftOut[0]}` : `${grouped(leftOut.length)} things are not in the file, the first: ${leftOut[0]}`
}
