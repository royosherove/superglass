import { conceptById } from '../model/defaults'
import { subDiagramsOf } from '../model/diagrams'
import { noteCopy, OUTERMOST } from '../model/copyNote'
import { isOriginalId } from '../model/copyPrint'
import { unshownExplanations } from '../model/explanation'
import { factoryOf, withoutRefs } from '../model/factory'
import { ALONG, layInsideCopy } from '../model/insideCopy'
import type { Along, InsideCopied, InsideRefused, LeftOut } from '../model/insideCopy'
import { liveDiagrams } from '../model/insideEnds'
import { isLinkedDiagramShape } from '../model/linkedDiagram'
import { decisionsOf, tagOf } from '../model/decisions'
import { refsOfScenarios } from '../model/storiesAlong'
import type { StoriesCame } from '../model/storiesAlong'
import { phasesOf } from '../model/phases'
import type { ArchDocument, ID, NodeItem, SubDiagram } from '../model/types'
import { DocumentError, LIMITS, parseDocument } from '../model/validate'
import { isCopiedShapeId } from '../packs/id'
import { INSERT_THING_WORK } from './batchKindsTell'
import { didYouMean, idToCopy, show, showLines, showSome } from './fields'
import type { Fail, Fields } from './fields'
import { FOLLOWS_WHILE, whyNoFollowing } from './followSaid'
import type { Follows } from './followSaid'
import { noSuchOriginal, originalId } from './originals'
import type { Originals } from './originals'

/**
 * AN AGENT'S OPERATION THAT PUTS A DIAGRAM INSIDE A SHAPE: "insertDiagram". The original is a diagram of the
 * workspace ("from"), as it was read for this batch, or a whole drawing sent with the operation ("document"), which
 * the reader of files reads first. The copy is the model's (`layInsideCopy`), which counts before it lays; here
 * stands what the operation reads, what it refuses and what it answers.
 */

/** What the operation is handed by the file that carries operations out: this file imports nothing of it. */
export interface InsertDoor {
  /** The working copy of the document. */
  doc: ArchDocument
  fail: Fail
  warn: (message: string) => void
  /** The diagrams of the workspace that the batch names; absent for a drawing that is in no workspace. */
  originals?: Originals
  /** The shape that a name or an id means in the diagram of the operation, and that diagram (null: the main one). */
  shape: (reference: unknown, field: string) => { node: NodeItem; diagram: ID | null }
  /** The shape as a sentence names it. */
  named: (shape: NodeItem) => string
  /** The id that the operation gives the diagram inside, held to the rule of such an id; undefined where it gives none. */
  ownId: () => ID | undefined
  /** An id that nothing in the document has. */
  newId: (prefix: 'g' | 'x' | 's' | 'w') => ID
  /** Whether no answer of this batch has said yet how stories and decisions come along; asked where one is about to. */
  firstToSayWith: () => boolean
  /** Tells the count of the batch's work so many units, and refuses the operation where that is past what one batch may do. */
  tell: (units: number) => void
  /** Takes the new diagrams in: their ids are in use from here on, and they stand as they were laid into the look. */
  laid: (diagrams: readonly SubDiagram[]) => void
  /** Is told of the stories that came along, and of the drawing that they were made in. */
  told: (original: ArchDocument, stories: StoriesCame['stories']) => void
  /** Lets go of the ends of connectors that say a shape which is not inside any more, and says of how many. */
  letGo: () => { say?: string }
}

const NO_WORKSPACE = '"from" needs a workspace, and this drawing is in none here. Send the original as "document".'
const NOT_INSIDE_ITSELF = 'a diagram cannot be put inside itself. To copy shapes of this one: copyShapes.'
const FROM_IS = '"from" is the id or the file name of a diagram of the workspace, such as "bakery"'
const ELSEWHERE_WHOLE = 'A drawing that is not in the workspace goes in whole, as "document".'

/** The most warnings of a sent drawing's reader that one answer repeats. */
const MOST_READER_WARNINGS = 20

export const count = (amount: number, one: string): string => `${amount.toLocaleString('en-US')} ${one}${amount === 1 ? '' : 's'}`

/** The words of a list with "and" before the last. */
export const inWords = (parts: readonly string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)

interface Original {
  doc: ArchDocument
  /** Its id in the workspace; undefined for a drawing that was sent. */
  id?: string
}

/** The original that "from" names. */
function originalFrom(written: string, { originals, fail }: InsertDoor): Original {
  const id = originalId(written)
  if (id === null) return fail(`${FROM_IS}, and ${show(written)} is none. ${ELSEWHERE_WHOLE}`)
  if (!originals) return fail(NO_WORKSPACE)
  if (id === originals.itself) return fail(NOT_INSIDE_ITSELF)
  const found = originals.read.get(id)
  if (!found) return fail(noSuchOriginal(written, id, originals))
  if ('unreadable' in found) return fail(`"from" ${show(id)} could not be read: ${found.unreadable}`)
  return { doc: found.doc, id }
}

/** The original that was sent whole, as the reader of files reads it. */
function originalSent(document: unknown, { fail, warn }: InsertDoor): Original {
  try {
    const { doc, warnings } = parseDocument(document)
    for (const warning of warnings.slice(0, MOST_READER_WARNINGS)) warn(`in "document": ${showLines(warning)}`)
    if (warnings.length > MOST_READER_WARNINGS) warn(`in "document": ${count(warnings.length - MOST_READER_WARNINGS, 'more thing')} of this kind.`)
    return { doc }
  } catch (error) {
    if (!(error instanceof DocumentError)) throw error
    return fail(`"document" could not be read: ${showLines(error.message)}`)
  }
}

/** What is said where neither is given: a Diagram shape says by its link which diagram is meant. */
function noOriginal(shape: NodeItem): string {
  const linked = isLinkedDiagramShape(shape) && shape.linkedDiagram !== undefined ? originalId(shape.linkedDiagram) : null
  return linked === null ? `"from" is required: the id or the file name of a diagram of the workspace, such as "bakery". ${ELSEWHERE_WHOLE}` : `"from" is required. The shape links to the diagram ${show(linked)}: send "from": ${show(linked)} to put a copy of that one inside.`
}

/** How many shapes, connectors and diagrams an original holds. */
export function thingsIn(doc: ArchDocument): number {
  return liveDiagrams(doc).reduce((sum, { content }) => sum + 1 + Object.keys(content.nodes).length + Object.keys(content.edges).length, 0)
}

/** How many steps the stories of a drawing have, and how many shapes and connectors they name. */
const thingsToldIn = (doc: ArchDocument): number => factoryOf(doc).scenarios.reduce((sum, { steps }) => sum + 1 + steps.length, 0) + refsOfScenarios(factoryOf(doc).scenarios)

const openersOf = (doc: ArchDocument, diagram: ID): number => liveDiagrams(doc).reduce((sum, { content }) => sum + Object.values(content.nodes).filter((shape) => shape.explodesTo === diagram).length, 0)

/** Why the copy was not laid, as the operation says it. */
function refused(answer: InsideRefused, { doc: original }: Original, phase: string | undefined, shape: NodeItem, { doc, fail, named }: InsertDoor): never {
  if (answer.why === 'holds') {
    const others = openersOf(doc, answer.diagram) - 1
    const alone = others > 0 ? ` Only this shape changes: ${count(others, 'other shape')} still ${others === 1 ? 'opens' : 'open'} ${answer.diagram}.` : ''
    return fail(`${named(shape)} has a diagram inside already, ${show(answer.name)} (${answer.diagram}), with ${count(answer.shapes, 'shape')}. "replace": true puts the copy in its place.${alone}`)
  }
  if (answer.why === 'noPhase') {
    const names = phasesOf(original).map(({ name }) => name)
    return fail(`"phase" ${show(phase)} is no phase of ${show(original.name)}.${didYouMean(phase ?? '', names)} ${names.length === 0 ? 'It has no phases: leave "phase" out.' : `Its phases: ${showSome(names, show, LIMITS.phases)}.`}`)
  }
  return fail(answer.why === 'noShape' ? `${named(shape)} is not in this document.` : answer.say)
}

/** Takes the diagrams out that no shape opens any more, with what the stories say of them, and answers how many shapes went. */
export function takeOut(doc: ArchDocument, freed: readonly ID[]): number {
  let shapes = 0
  for (const id of freed) {
    const diagram = subDiagramsOf(doc)[id]
    shapes += Object.keys(diagram.nodes).length
    delete doc.diagrams?.[id]
    if (doc.factory) doc.factory = withoutRefs(doc.factory, { nodes: new Set(Object.keys(diagram.nodes)), edges: new Set(Object.keys(diagram.edges)), diagram: id })
  }
  return shapes
}

const LEFT_OUT: ReadonlyArray<[LeftOut, (amount: number) => string]> = [
  ['stories', (amount) => (amount === 1 ? '1 story' : `${amount} stories`)],
  ['decisions', (amount) => count(amount, 'decision')],
  ['movies', (amount) => count(amount, 'movie')],
  ['runs', (amount) => count(amount, 'kept run')],
  ['cover', () => 'the cover'],
  ['today', () => "today's numbers"],
  ['folderFiles', (amount) => count(amount, 'file') + ' of its factory folder'],
  ['phaseChanges', (amount) => count(amount, 'change') + ' that its phases make'],
]

/** The words of "with", as an operation sends them. */
const withSaid = (along: readonly Along[]): string => `"with": [${along.map((word) => `"${word}"`).join(', ')}]`

/** What of the original did not come along, in one sentence, with why where it was asked for; undefined where all of it came. */
export function leftOutSaid({ leftOut, stories, decisions }: InsideCopied): string | undefined {
  const parts = LEFT_OUT.flatMap(([thing, words]) => (leftOut[thing] === undefined ? [] : [words(leftOut[thing])]))
  const one = Object.values(leftOut).reduce((sum, amount) => sum + amount, 0) === 1
  if (parts.length === 0) return undefined
  return [`Not copied: ${inWords(parts)}. ${one ? 'It stays' : 'They stay'} in the original.`, stories?.noRoom, decisions?.noRoom].filter(Boolean).join(' ')
}

/** How the stories and the decisions that stayed come along: said once a batch, and only of what stayed because nobody asked for it. */
function howTheyCome({ leftOut }: InsideCopied, asked: readonly Along[], first: () => boolean): string | undefined {
  const stayed = ALONG.filter((word) => leftOut[word] !== undefined && !asked.includes(word))
  return stayed.length > 0 && first() ? `To take the ${inWords(stayed)} along: ${withSaid(stayed)}.` : undefined
}

/** The most stories that one answer names. */
const MOST_STORIES_NAMED = 8

/** What came along of the stories: how many, where they are told, by which names, and what of them has no place in the copy. */
function storiesSaid({ stories: came }: InsideCopied, shape: string): string[] {
  if (!came || came.stories.length === 0) return []
  const { stories, lost, again } = came
  return [
    `${stories.length === 1 ? '1 story' : `${stories.length} stories`} came along, told inside ${shape}: ${showSome(stories, ({ id, name }) => `${show(name)} (${id})`, MOST_STORIES_NAMED)}.`,
    ...(lost > 0 ? [`${count(lost, 'thing')} that ${stories.length === 1 ? 'it' : 'they'} said of shapes or connectors that the copy has not ${lost === 1 ? 'was' : 'were'} left out.`] : []),
    ...(again > 0 ? [`${count(again, 'step')} no longer ${again === 1 ? 'starts' : 'start'} the work again: that is for connectors of the main diagram alone.`] : []),
  ]
}

/** What came along of the decisions: how many, and the numbers they have here, which follow one another. */
function decisionsSaid({ decisions: came }: InsideCopied): string | undefined {
  if (!came || came.numbers.length === 0) return undefined
  const [first, last] = [came.numbers[0], came.numbers.at(-1) as number].map((number) => tagOf({ number }))
  return `${count(came.numbers.length, 'decision')} came along as ${first === last ? first : `${first} to ${last}`}.`
}

/** What of a drawing comes along: each word of "with" once. */
function alongOf(f: Fields, fail: Fail): Along[] {
  const written = f.peek('with')
  if (written === undefined) return []
  const words: readonly unknown[] = Array.isArray(written) ? written : [written]
  const strange = words.find((word) => !ALONG.some((one) => one === word))
  if (strange !== undefined || !Array.isArray(written)) return fail(`"with" is a list of what comes along beside the drawing: "stories", "decisions" or both, as in ${withSaid(ALONG)}, not ${show(strange ?? written)}.`)
  return ALONG.filter((word) => words.includes(word))
}

/** The phase that the copy shows, where nobody asked for one, with how another is taken. */
function phaseSaid(answer: InsideCopied, { doc }: Original, asked: string | undefined): string | undefined {
  if (!answer.phase || asked !== undefined) return undefined
  const other = phasesOf(doc).find(({ id }) => id !== answer.phase?.id)
  return `The copy shows ${show(doc.name)} as of its phase ${show(answer.phase.name)}.${other ? ` For another: "phase": ${show(other.name)}.` : ''}`
}

/** What became of the diagram that the shape opened before; undefined where nothing opened it but what is gone too. */
function placeSaid(doc: ArchDocument, stood: SubDiagram, freed: readonly ID[], gone: number): string | undefined {
  const diagram = `${show(stood.name)} (${stood.id})`
  if (freed.includes(stood.id)) return `It took the place of ${diagram}, which is gone${gone > 0 ? ` with its ${count(gone, 'shape')}` : ''}.`
  const others = openersOf(doc, stood.id)
  return others === 0 ? undefined : `${count(others, 'other shape')} still ${others === 1 ? 'opens' : 'open'} ${diagram}.`
}

/** What went with the diagrams that are gone, beside their shapes: what the stories said of them, and the explanations that nothing else showed. */
function wentTooSaid(things: number, explanations: number): string | undefined {
  const parts = [...(things > 0 ? [`${count(things, 'thing')} that the stories said of it`] : []), ...(explanations > 0 ? [`${count(explanations, 'explanation')} that only its shapes showed`] : [])]
  return parts.length === 0 ? undefined : `${inWords(parts)} went too.`
}

/** How many shapes of these diagrams are of a copied pack that is not here. */
function strangeSaid(diagrams: readonly SubDiagram[]): string | undefined {
  const strange = diagrams.reduce((sum, { nodes }) => sum + Object.values(nodes).filter(({ concept }) => concept !== undefined && isCopiedShapeId(concept) && !conceptById(concept)).length, 0)
  return strange === 0 ? undefined : `${count(strange, 'shape')} ${strange === 1 ? 'is' : 'are'} of packs that are not here: ${strange === 1 ? 'it keeps the look it has' : 'they keep the look they have'}.`
}

/** The one sentence of what was laid, and where to go on. */
function laidSaid(answer: InsideCopied, original: Original, copy: SubDiagram, shape: string): string {
  const inside = answer.inside.length === 0 ? [] : [`${count(answer.inside.length, 'diagram')} further in (${showSome(answer.inside, ({ id }) => id)})`]
  const what = inWords([count(answer.shapes, 'shape'), count(answer.connectors, 'connector'), ...inside])
  const called = copy.name === original.doc.name ? '' : `, ${show(copy.name)}`
  const id = original.id === undefined ? undefined : idToCopy(original.id)
  return `Put a copy of ${show(original.doc.name)}${id === undefined ? '' : ` (${id})`} inside ${shape} as ${answer.id}${called}: ${what}. Its shapes keep the ids they have ${id === undefined ? 'there' : `in ${id}`}: operations on them take "diagram": "${answer.id}".`
}

/** Carries out "insertDiagram": the diagrams of the original are in the document, and the shape opens the first. */
export function insertDiagramBy(f: Fields, door: InsertDoor): { id: ID; ids: ID[]; say: string; follows?: Follows[] } {
  const { doc, fail, named } = door
  const at = door.shape(f.peek('shape'), 'shape')
  const from = f.text('from', { empty: false })
  const document = f.peek('document')
  const name = f.text('name', { max: LIMITS.name, empty: false, kept: 'name' })
  const ownId = door.ownId()
  const replace = f.boolean('replace')
  const phase = f.text('phase', { max: LIMITS.name, empty: false, kept: 'name' })
  const along = alongOf(f, fail)
  const live = f.boolean('live')
  f.finish()
  if (from !== undefined && document !== undefined) return fail('give "from" or "document", not both.')
  if (from === undefined && document === undefined) return fail(noOriginal(at.node))
  if (live && from === undefined) return fail('"live" goes with "from": a drawing that is sent whole has no original to follow.')
  const original = from === undefined ? originalSent(document, door) : originalFrom(from, door)
  const whyNot = live && original.id !== undefined ? whyNoFollowing(original.id, original.doc, door.originals) : undefined
  if (whyNot !== undefined) return fail(`"live": ${whyNot} Without "live" the copy goes in as it is now.`)
  door.tell(INSERT_THING_WORK * (thingsIn(original.doc) + (along.includes('stories') ? thingsToldIn(original.doc) : 0) + (along.includes('decisions') ? decisionsOf(original.doc).length : 0)))

  const stood = at.node.explodesTo === undefined ? undefined : subDiagramsOf(doc)[at.node.explodesTo]
  // The first id of a diagram that is asked for is that of the diagram that the shape opens.
  let given = ownId
  const newId: InsertDoor['newId'] = (prefix) => {
    if (prefix !== 'g' || given === undefined) return door.newId(prefix)
    const id = given
    given = undefined
    return id
  }
  const answer = layInsideCopy(doc, { diagram: at.diagram, shape: at.node.id }, original.doc, { name, phase, replace, with: along, id: newId })
  if (!answer.ok) return refused(answer, original, phase, at.node, door)

  const freed = answer.freed ?? []
  const held = (): number[] => (freed.length === 0 ? [0, 0] : [refsOfScenarios(factoryOf(doc).scenarios), unshownExplanations(doc).length])
  const [told, unshown] = held()
  const gone = takeOut(doc, freed)
  const [toldNow, unshownNow] = held()
  const diagrams = [answer.id, ...answer.inside.map(({ id }) => id)].map((id) => subDiagramsOf(doc)[id])
  door.laid(diagrams)
  if (answer.stories) door.told(original.doc, answer.stories.stories)
  // What came from the workspace remembers from where. Nothing is known of a drawing that was sent.
  if (isOriginalId(original.id)) noteCopy(doc, new Map(diagrams.map((diagram, at) => [at === 0 ? OUTERMOST : answer.inside[at - 1].from, diagram])), { of: original.id, phase: phase === undefined ? undefined : answer.phase?.name, named: name !== undefined })
  const follows = live && diagrams[0].copyOf !== undefined ? [{ diagram: answer.id, from: diagrams[0].copyOf, live }] : undefined
  if (follows) diagrams[0].copyLive = true
  const { say: letGo } = door.letGo()
  return {
    id: answer.id,
    ids: answer.inside.map(({ id }) => id),
    ...(follows && { follows }),
    say: [
      laidSaid(answer, original, diagrams[0], named(at.node)),
      follows && `It follows ${idToCopy(follows[0].from)} from now on: ${FOLLOWS_WHILE}`,
      phaseSaid(answer, original, phase),
      stood && placeSaid(doc, stood, freed, gone),
      wentTooSaid(told - toldNow, unshownNow - unshown),
      ...storiesSaid(answer, named(at.node)),
      decisionsSaid(answer),
      leftOutSaid(answer),
      howTheyCome(answer, along, door.firstToSayWith),
      strangeSaid(diagrams),
      answer.filesLeft === undefined ? undefined : `${count(answer.filesLeft, 'file')} did not come along: the drawing has no room for more.`,
      answer.picturesLeft === undefined ? undefined : `${count(answer.picturesLeft, 'picture')} did not come along: the drawing has no room for more.`,
      letGo,
    ]
      .filter(Boolean)
      .join(' '),
  }
}
