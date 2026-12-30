import type { ArchDocument, ID } from '../model/types'
import { MOST_IDS_SHOWN, show, showSome } from './fields'

/**
 * THE ONE READER of what a read was asked: the words that go with a question that changes nothing (the check of
 * a drawing, how it reads as a factory), as a query of the API, the arguments of a tool or the flags of the command line hand them over.
 * A word it does not know is refused with the read, the word and what is accepted, by every door alike: a
 * misspelt word that is passed over in silence gives the whole answer where a part was asked.
 */

/** A read that cannot be answered as it was asked, with a sentence for whoever asked. */
export class AskedError extends Error {
  /** The HTTP status it maps to. */
  readonly status = 400

  constructor(message: string) {
    super(message)
    this.name = 'AskedError'
  }
}

/** What the check was asked. */
export interface CheckAsked {
  /** Which diagram alone: "main", or a diagram inside a shape by its id ("g1") or its name. Absent: every diagram. */
  diagram?: string
  /** False: no plan of cures is made, for an answer that says the findings alone. Absent: a check that finds something says how each can be cured. */
  cures?: boolean
}

/** The parts of the factory's answer that can be asked alone. */
export const FACTORY_PARTS = ['findings', 'scenarios', 'movies'] as const

/** What the factory's answer was asked. */
export interface FactoryAsked {
  /** The part alone: "findings" (what is left to fix, the ideas, what was marked as intended), "scenarios" or "movies" (each movie told whole, with its camera marks). Absent: the whole answer. */
  only?: (typeof FACTORY_PARTS)[number]
  /** One scenario, by its id or its name: it is told whole, and the findings of the other scenarios are left out. */
  scenario?: string
}

/** How the check's one word names the main diagram. */
export const MAIN_DIAGRAM = 'main'

/** A read by the name its refusals say, the words it takes, and what leaving a word out gives. */
interface Read {
  name: string
  words: readonly string[]
  without: string
}

const CHECK: Read = { name: 'The check', words: ['diagram', 'cures'], without: 'Leave it out to check every diagram.' }
const FACTORY: Read = { name: "The factory's answer", words: ['only', 'scenario'], without: 'Leave it out for the whole answer.' }

const quoted = (words: readonly string[]): string => words.map((word) => `"${word}"`).join(', ')

/**
 * The words a read was asked with, each once and each one of the read's own. They come as a tool's arguments or
 * a flag (a map), or as a query of the API as it was sent.
 * @throws AskedError for a word that is not one of them, or a query word given more than once: which of the two was meant cannot be known, and the last would win in silence
 */
function wordsOf(read: Read, asked: Readonly<Record<string, unknown>> | URLSearchParams): Readonly<Record<string, unknown>> {
  if (asked instanceof URLSearchParams) {
    const twice = [...new Set([...asked.keys()].filter((word, place, all) => all.indexOf(word) !== place))]
    if (twice.length > 0) throw new AskedError(`${read.name} takes ${quoted(read.words)} once: ${quoted(twice)} ${twice.length === 1 ? 'is' : 'are'} given more than once.`)
  }
  const words: Readonly<Record<string, unknown>> = asked instanceof URLSearchParams ? Object.fromEntries(asked) : asked
  const unknown = Object.keys(words).filter((word) => !read.words.includes(word))
  if (unknown.length > 0) throw new AskedError(`${read.name} takes ${quoted(read.words)} and nothing else: ${quoted(unknown)} ${unknown.length === 1 ? 'is' : 'are'} not known. ${read.without}`)
  return words
}

/**
 * The words the check was asked with, read: `{ diagram: "g2" }`. In a query "cures" is a word, "true" or "false".
 * @throws AskedError for a word that is not one of them, one that says nothing, or a query word given twice
 */
export function readCheckAsked(asked: Readonly<Record<string, unknown>> | URLSearchParams): CheckAsked {
  const { diagram, cures } = wordsOf(CHECK, asked)
  if (cures !== undefined && ![true, false, 'true', 'false'].some((word) => word === cures)) throw new AskedError(`The check's "cures" must be true or false, not ${show(cures)}.`)
  const read: CheckAsked = cures === undefined ? {} : { cures: cures === true || cures === 'true' }
  if (diagram === undefined) return read
  if (typeof diagram !== 'string' || diagram.trim() === '') throw new AskedError(`The check's "diagram" must be "${MAIN_DIAGRAM}", or the id or the name of a diagram inside a shape, not ${JSON.stringify(diagram) ?? 'nothing'}.`)
  return { ...read, diagram: diagram.trim() }
}

/**
 * The words the factory's answer was asked with, read: `{ only: "findings", scenario: "s3" }`. Which scenario
 * the word names is the document's to say (`scenarioNamed`).
 * @throws AskedError for a word that is not one of them, a part that is none, a scenario that says nothing, or a query word given twice
 */
export function readFactoryAsked(asked: Readonly<Record<string, unknown>> | URLSearchParams): FactoryAsked {
  const { only, scenario } = wordsOf(FACTORY, asked)
  const read: FactoryAsked = {}
  if (only !== undefined) {
    const part = FACTORY_PARTS.find((one) => one === only)
    if (part === undefined) throw new AskedError(`The factory's "only" must be ${quoted(FACTORY_PARTS.slice(0, -1))} or "${FACTORY_PARTS[FACTORY_PARTS.length - 1]}", not ${show(only)}. ${FACTORY.without}`)
    read.only = part
  }
  if (scenario !== undefined) {
    if (typeof scenario !== 'string' || scenario.trim() === '') throw new AskedError(`The factory's "scenario" must be the id or the name of a scenario, not ${JSON.stringify(scenario) ?? 'nothing'}.`)
    read.scenario = scenario.trim()
  }
  return read
}

/** `g1 "Inside Front"`: a diagram inside a shape as an answer names it. */
export function insideNamed(sub: { id: ID; name: string }): string {
  return `${sub.id} ${show(sub.name)}`
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * The diagram inside a shape that a word names, by its id or else by its name in any capitals: its id, undefined
 * where the word names none. `field` is how a refusal calls the word.
 * @throws AskedError for a name that several of them bear, with the id of each
 */
export function insideAsked(doc: ArchDocument, word: string, field: string): ID | undefined {
  const subs = Object.values(doc.diagrams ?? {})
  if (subs.some((sub) => sub.id === word)) return word
  const named = subs.filter((sub) => same(sub.name, word))
  if (named.length > 1) throw new AskedError(`${field} ${show(word)} is the name of ${named.length} diagrams inside shapes (${showSome(named, (sub) => sub.id, MOST_IDS_SHOWN)}): use the id.`)
  return named[0]?.id
}

/**
 * Which diagram the check was asked for: `undefined` for every diagram, `null` for the main one, else the id of
 * a diagram inside. "main" is ALWAYS the main diagram: a diagram inside that is itself named "main" is asked by its id.
 * @throws AskedError for a word that names no diagram, with every diagram there is
 */
export function diagramAsked(doc: ArchDocument, asked: CheckAsked): ID | null | undefined {
  const word = asked.diagram
  if (word === undefined) return undefined
  if (word === MAIN_DIAGRAM) return null
  const inside = insideAsked(doc, word, 'The check\'s "diagram"')
  if (inside !== undefined) return inside
  const subs = Object.values(doc.diagrams ?? {})
  const there = subs.length === 0 ? 'This drawing has no diagram inside a shape' : `The diagrams inside shapes: ${subs.map(insideNamed).join(', ')}`
  throw new AskedError(`The check's "diagram" ${show(word)} is no diagram of this drawing. It takes "${MAIN_DIAGRAM}", or a diagram inside a shape by its id or its name. ${there}. Leave "diagram" out to check them all.`)
}
