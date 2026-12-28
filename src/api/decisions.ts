import { DECISION_LIMITS, DECISION_STATES, HIGHEST_NUMBER, aboutReader, addDecision, changeDecision, decisionsOf, removeDecision, sameItem, tagOf, takesNoneSays } from '../model/decisions'
import type { Considered, Decision, DecisionAbout, DecisionFields } from '../model/decisions'
import { isDay, readDecisionFields } from '../model/decisionsRead'
import type { ArchDocument, ID } from '../model/types'
import { Fields, OBEYED, isRecord, show, showBare, showSome } from './fields'
import type { Fail } from './fields'
import { quoted, quotedWhole } from './labelSaid'

/**
 * The operations on a drawing's decisions (src/model/decisions.ts): "setDecision" records a decision or changes
 * one, "removeDecision" takes one away, and the outline lists them. Thin doors on the model's own edits
 * (`addDecision`, `changeDecision`, `removeDecision`): the parts of a record and their bounds are the model's, and
 * what is written goes through the model's one reader (`readDecisionFields`), as the dialog's words do.
 *
 * A DECISION's WORDS ARE A STRANGER's: whoever sends them may be an agent, and they are shown on the page, in
 * a mail and in the design document. Two things are the door's alone. A part that is longer than a record
 * keeps is REFUSED, where a file is shortened. And a part that holds a mark that nobody sees (the house's one
 * list of them, `OBEYED`, or half of a pair) is REFUSED, where the dialog and a file keep it: in such marks a
 * whole text can be written that no person reads. The outline says what was decided as it says a name: in quotes
 * that it cannot close, whole, with any such mark of a file's written out (`quotedWhole`); a name of what a
 * decision is about it says cut, as a sentence does (`quoted`): the id stands before it.
 */

/** What these operations are handed by the file that carries operations out: this file imports nothing of it. */
export interface DecisionDoor {
  /** The working copy of the document. */
  doc: ArchDocument
  fail: Fail
  /** The shape or the connector of the operation's diagram that a reference means, as a record keeps what it is about. `field`: how a refusal names it. */
  about: (kind: 'shape' | 'connector', reference: unknown, field: string) => DecisionAbout
}

/** What an operation on a decision did: the record, whether it is new, and the one sentence of the answer. */
export interface DecisionDone {
  id: ID
  created?: boolean
  say: string
}

/** Half of a pair that stands alone: nothing shows it. */
const HALF = /\p{Surrogate}/u

/** Words that hold no mark that nobody sees; refused with the mark written out, as `show` writes one, where they hold one. */
export function seenWhole(fail: Fail, path: string, words: string | undefined): string | undefined {
  if (words === undefined) return undefined
  const obeyed = words.search(OBEYED)
  const at = obeyed >= 0 ? obeyed : words.search(HALF)
  if (at >= 0) fail(`"${path}" holds a mark that nobody sees (${showBare(String.fromCodePoint(words.codePointAt(at) ?? 0))}): send the words without it.`)
  return words
}

/** One part that is words, read as a file keeps it (`kept`), no longer than a record keeps it, and seen whole. */
function wordsOf(f: Fields, fail: Fail, key: string, kept: 'line' | 'label', max: number): string | undefined {
  return seenWhole(fail, f.path(key), f.text(key, { max, kept }))
}

/** The two joiners and the two selectors of an emoji, which the door lets pass (`OBEYED` says why): between plain letters nobody sees them. */
const PASS_UNSEEN = /\u200c|\u200d|\ufe0e|\ufe0f/g

/**
 * An option's words as a person reads them, by which two options are told apart: in one normal form (an accent
 * as one letter or as a letter with its mark), without the joiners and the selectors, each run of blanks one
 * plain blank. A capital, a full stop and a look-alike letter of another script are read as they are written.
 */
const asRead = (words: string): string => words.normalize('NFC').replace(PASS_UNSEEN, '').replace(/\s+/g, ' ').trim()

/** The things considered: a list of eight at the most, each an option in words or `{ "what", "why" }`. */
function consideredOf(f: Fields, fail: Fail): Considered[] | undefined {
  const written = f.peek('considered')
  const path = f.path('considered')
  if (written === undefined) return undefined
  if (!Array.isArray(written)) return fail(`"${path}" must be a list of the options that were considered, each in words or as { "what": "…", "why": "…" }, not ${show(written)}.`)
  if (written.length > DECISION_LIMITS.considered) return fail(`"${path}" has ${DECISION_LIMITS.considered} options at the most; this has ${written.length}.`)
  const options = written.map((entry: unknown, at) => {
    const one = new Fields(isRecord(entry) ? entry : { what: entry }, fail, `${path}[${at}].`)
    const what = one.requiredText('what', 'the option that was considered', { max: DECISION_LIMITS.what, kept: 'line' })
    seenWhole(fail, one.path('what'), what)
    const why = wordsOf(one, fail, 'why', 'label', DECISION_LIMITS.whyNot)
    one.finish()
    return why ? { what, why } : { what }
  })
  // Each option is read, and once: the card tells two rows apart by their words, and a person by what they read.
  const said = options.map(({ what }) => asRead(what))
  const nothing = said.indexOf('')
  if (nothing >= 0) fail(`"${path}[${nothing}]" reads as nothing (a joiner or a selector alone): say the option in words.`)
  const again = said.findIndex((what, at) => said.indexOf(what) !== at)
  if (again >= 0) fail(`"${path}[${again}]" says the option ${show(said[again])} a second time: each option is said once.`)
  return options
}

/** What the record is about, where the operation says it: the shapes and the connectors it names, each once, 24 at the most. */
function aboutOf(f: Fields, door: DecisionDoor): DecisionAbout[] | undefined {
  const lists = (['shape', 'connector'] as const).map((kind) => ({ kind, key: `${kind}s`, written: f.peek(`${kind}s`) }))
  if (lists.every(({ written }) => written === undefined)) return undefined
  const about: DecisionAbout[] = []
  for (const { kind, key, written } of lists) {
    if (written === undefined) continue
    if (!Array.isArray(written)) return door.fail(`"${f.path(key)}" must be a list of the ${kind}s the decision is about (ids or labels), not ${show(written)}.`)
    written.forEach((reference: unknown, at) => {
      const entry = door.about(kind, reference, `${f.path(key)}[${at}]`)
      if (!about.some((one) => sameItem(one, entry))) about.push(entry)
    })
  }
  if (about.length > DECISION_LIMITS.about) door.fail(`a decision is about ${DECISION_LIMITS.about} shapes and connectors at the most; this names ${about.length}.`)
  return about
}

/** The most digits of a tag's number: those of the highest number that a decision has. */
const TAG_DIGITS = String(HIGHEST_NUMBER).length

/** A record as an answer names it: its tag and what was decided. */
const named = (record: Decision): string => `${tagOf(record)} ${show(record.title)}`

/**
 * The record that a reference means; undefined where the drawing has none such. WHAT READS AS A TAG ("D2", "d2",
 * "D02") IS THE TAG, as the outline names a record, AND NEVER AN ID; any other word is an id. Its number has as
 * many digits as a record's may (`HIGHEST_NUMBER`): a longer one is refused in a sentence that says so. A file may give a
 * record an id that reads as a tag: a word that is such an id of any record but the tag's own means two things
 * and is refused with both named, so that neither a tag nor an id handed back names another record than its own.
 */
function decisionMeant(door: DecisionDoor, field: string, reference: string): Decision | undefined {
  const records = decisionsOf(door.doc)
  const byId = records.find((record) => record.id === reference)
  const tag = /^d(\d+)$/i.exec(reference.trim())
  if (!tag) return byId
  if (tag[1].length > TAG_DIGITS) door.fail(`"${field}" ${show(reference)} reads as a tag, and a tag's number has ${TAG_DIGITS} digits at the most; this has ${tag[1].length}.`)
  const byTag = records.find((record) => record.number === Number(tag[1]))
  if (byId && byId !== byTag) {
    const reads = byTag ? `the tag of ${named(byTag)}` : 'a tag that no decision of this drawing has'
    door.fail(`"${field}" ${show(reference)} is ambiguous: it reads as ${reads}, and it is the id of ${named(byId)} (a file gave that decision an id that reads as a tag). Nothing is changed.`)
  }
  return byTag
}

function noSuchDecision(doc: ArchDocument, field: string, reference: string): string {
  const records = decisionsOf(doc)
  const has = records.length === 0 ? 'This drawing has no decision.' : `This drawing has ${showSome(records.map(tagOf), (tag) => tag)}.`
  return `"${field}" ${show(reference)} is neither the tag of a decision of this drawing, as in "D2", nor the id of one. ${has}`
}

/** The record under `key`, where the operation names one; refused where the drawing has none such. */
function namedBy(f: Fields, door: DecisionDoor, key: string): Decision | undefined {
  const reference = f.text(key, { empty: false })
  if (reference === undefined) return undefined
  return decisionMeant(door, f.path(key), reference) ?? door.fail(noSuchDecision(door.doc, f.path(key), reference))
}

/** The id of a new record: of its number, which is given once, so that a tag and an id never name two records. */
function idFor(doc: ArchDocument, number: number): ID {
  const taken = new Set(decisionsOf(doc).map((record) => record.id))
  let id = `dec${number}`
  for (let n = 2; taken.has(id); n += 1) id = `dec${number}_${n}`
  return id
}

/** Records a decision, or changes the one that "decision" names: a part that is left out of a change stays, and "" takes a part off. */
export function setDecision(f: Fields, door: DecisionDoor): DecisionDone {
  const { doc, fail } = door
  const record = namedBy(f, door, 'decision')
  const title = wordsOf(f, fail, 'title', 'line', DECISION_LIMITS.title)
  const state = f.oneOf('state', DECISION_STATES)
  const replacedBy = namedBy(f, door, 'replacedBy')
  const why = wordsOf(f, fail, 'why', 'label', DECISION_LIMITS.why)
  const considered = consideredOf(f, fail)
  const follows = wordsOf(f, fail, 'follows', 'label', DECISION_LIMITS.follows)
  const by = wordsOf(f, fail, 'by', 'line', DECISION_LIMITS.by)
  const on = f.text('on')?.trim()
  const about = aboutOf(f, door)
  f.finish()

  if (title !== undefined && title.trim() === '') fail(`"${f.path('title')}" must not be empty: it is what was decided.`)
  if (title !== undefined && !/[\p{L}\p{N}]/u.test(title)) fail(`"${f.path('title')}" must hold a letter or a digit: it is what was decided, in words.`)
  if (!record && title === undefined) fail(`"${f.path('title')}" is required: what was decided, in a sentence. To change a decision that is there, name it in "decision" by its tag, as in "D2".`)
  if (on !== undefined && on !== '' && !isDay(on)) fail(`"${f.path('on')}" must be a day written as 2026-11-27, not ${show(on)}.`)
  const written: Partial<DecisionFields> = { title, state, why, considered, follows, by, on, about }
  if (record && !replacedBy && Object.values(written).every((part) => part === undefined)) {
    fail(`"${f.path('decision')}" names ${tagOf(record)} and nothing of it is changed: give the part to change (title, state, replacedBy, why, considered, follows, by, on, shapes, connectors).`)
  }
  const asked: DecisionFields = { title: '', state: 'decided', about: [], ...record }
  for (const [part, value] of Object.entries(written)) if (value !== undefined) Object.assign(asked, { [part]: value })
  if (replacedBy) asked.replacedBy = replacedBy.id
  if (asked.replacedBy !== undefined && asked.state !== 'replaced') {
    if (replacedBy) fail(`"${f.path('replacedBy')}" names the decision that took this one's place: it goes with "state": "replaced".`)
    delete asked.replacedBy
  }
  if (record && replacedBy?.id === record.id) fail(`"${f.path('replacedBy')}" names the decision itself: a decision is replaced by another one.`)

  // The model's one reader, as the dialog asks it: what it would shorten or leave out is refused in its own sentence.
  const read = readDecisionFields(asked)
  const refused = read.cuts[0] ?? read.notes[0]
  if (refused !== undefined || !read.fields) return fail(refused ?? 'a decision needs what was decided ("title").')
  if (record) {
    const changed = changeDecision(doc, record.id, read.fields) ?? record
    return { id: changed.id, created: false, say: `${named(changed)} is changed.` }
  }
  // The model's own maker holds both bounds of a drawing (its last number, a full table) and says which it met.
  const made = addDecision(doc, idFor(doc, (doc.decisions?.given ?? 0) + 1), read.fields)
  if (!made) return fail(takesNoneSays(doc))
  return { id: made.id, created: true, say: `${named(made)} is recorded.` }
}

/** Takes the decision that "decision" names off the drawing. Its number is not given again. */
export function removeDecisionNamed(f: Fields, door: DecisionDoor): DecisionDone {
  const reference = f.requiredText('decision', 'the tag of the decision to remove, as in "D2", or its id')
  f.finish()
  const record = decisionMeant(door, f.path('decision'), reference)
  if (!record) return door.fail(noSuchDecision(door.doc, f.path('decision'), reference))
  removeDecision(door.doc, record.id)
  return { id: record.id, say: `${named(record)} is removed.` }
}

/** The most shapes and connectors that a line of the outline names of what a decision is about. */
const ABOUT_SAID = 3

/**
 * The outline's lines of a drawing's decisions: how many there are, then a line a record: its tag, its state,
 * what was decided, and what it is about (the first three items, each by its id and its name as a sentence
 * says one, then how many more). None where the drawing has no decision.
 */
export function decisionOutline(doc: ArchDocument): string[] {
  const records = decisionsOf(doc)
  if (records.length === 0) return []
  const read = aboutReader(doc)
  const line = (record: Decision): string => {
    const items = record.about.map(read)
    const said = items.slice(0, ABOUT_SAID).map((item) => `${item.id} ${quoted(item.name)}${item.diagram === null ? '' : ` in ${item.diagram}`}${item.live ? '' : ` (a ${item.type} that is no longer in the drawing)`}`)
    const more = items.length - said.length
    const about = items.length === 0 ? 'the whole drawing' : `${said.join(', ')}${more > 0 ? ` and ${more} more` : ''}`
    const by = record.state === 'replaced' ? records.find((other) => other.id === record.replacedBy) : undefined
    return `  ${tagOf(record)} ${record.state}${by ? ` by ${tagOf(by)}` : ''} ${quotedWhole(record.title)}, about ${about}`
  }
  return [`Decisions (${records.length}; a decision is named by its tag, as in "decision": "D1"):`, ...records.map(line)]
}
