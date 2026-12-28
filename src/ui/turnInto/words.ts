/**
 * Every word of "Change shape…": the command's row in the list, the dialog and the message afterwards. One
 * place, so that the list, the doors, the dialog and their tests say the same. Why the command is greyed is
 * said in the words of "Change shape to …" (commands/defs/style.ts).
 */

import { counted } from '../../extend/packs/leftSays'
import { fromPhaseOnSays, sameAgainSays, shortName, stillFromSays } from '../phases/words'

export const TITLE = 'Change shape…'
export const HINT = 'Another shape in its place: it keeps its connectors and the name you typed'
export const KEYWORDS = 'turn into become convert make it a kind concept type swap agent queue library all shapes'

/** What the list of the dialog is called. */
export const LIST = 'Every shape'

export function dialogTitle(names: readonly string[]): string {
  return `Change the shape of ${names.length === 1 ? names[0] : `${names.length} shapes`}`
}

/** Under the title: what the selected shapes are now. `kind` is null where they are of several sorts. */
export function nowLine(kind: string | null): string {
  return kind === null ? 'Now: shapes of several sorts' : `Now: ${kind}`
}

/** Under the title where the list is the basic shapes alone: one of the selected shapes is a text, a note or a picture, or a zone stands beside another sort. */
export const OUTLINES_ONLY = 'A text, a note and a picture change to a basic shape only. So does a zone selected with another shape.'
/** Under the title where every selected shape is a zone: the list is the ready-made zones, then the basic shapes. */
export const ZONES_TOO = 'A zone changes to another zone or to a basic shape.'

/**
 * How a change of shape counts, as the message says it: for every phase, where a later phase may `still` draw
 * the one shape as something else; from the phase shown on; or so that the shape is the same in every phase again.
 */
export type ChangeCounts = { how: 'everyPhase'; still?: { phase: string; sort: string } } | { how: 'fromPhaseOn'; phase: string } | { how: 'sameAgain' }

const OF_EVERY_PHASE: ChangeCounts = { how: 'everyPhase' }
/** The most letters of a message that names a phase, with its key written out. */
const MOST = 120

/** Each name in its share of `room` letters: a short name leaves what it does not need to the longer ones. */
function inShares(names: readonly string[], room: number): string[] {
  const rooms: number[] = []
  let left = room
  const shortestFirst = names.map((name, at) => ({ at, length: name.length })).sort((a, b) => a.length - b.length)
  shortestFirst.forEach(({ at, length }, done) => {
    rooms[at] = Math.max(1, Math.min(length, Math.floor(left / (names.length - done))))
    left -= rooms[at]
  })
  return names.map((name, at) => shortName(name, rooms[at]))
}

/** A sentence in `MOST` letters at the most: `say` is handed each name in its share of the room that the other words leave. */
function inRoom(names: readonly string[], say: (...short: string[]) => string): string {
  for (let room = MOST - say(...names.map(() => '')).length; ; room -= 1) {
    const said = say(...inShares(names, room))
    if (said.length <= MOST || room <= names.length) return said
  }
}

/**
 * What the changed shapes had that only their old kind has, and so do not keep (model/wentWithKind.ts): each
 * account id as it was shown (empty where it showed nothing), how many notes were documents, and how many
 * pictures those notes had.
 */
export interface WentSaid {
  accountIds: readonly string[]
  documents: number
  pictures: number
}

/** The clause that says what went: `sole` is the one shape that changed, `id` the one account id that went as the message has room for it. */
function wentSays({ accountIds, documents, pictures }: WentSaid, sole: boolean, id: string): string {
  const ids = accountIds.length
  if (ids > 0 && documents > 0) return `Not kept: ${counted(ids, 'account id')}, and ${counted(documents, 'note')} as ${documents === 1 ? 'a document' : 'documents'}${pictures > 0 ? ` with ${counted(pictures, 'picture')}` : ''}.`
  if (ids > 0) return `${ids === 1 ? `The account id${id && ` ${id}`} is` : `${counted(ids, 'account id')} are`} not kept: only an account zone has one.`
  const plain = `${sole ? 'Its words are' : `${counted(documents, 'note')} ${documents === 1 ? 'is' : 'are'}`} plain text now`
  // The pictures are named by their count in the room of the reason: the key after this clause brings them back.
  if (pictures > 0) return `${plain}, and ${sole ? 'its' : 'their'} ${pictures === 1 ? 'picture is' : `${pictures} pictures are`} gone.`
  return `${plain}: only a sticky note is a document.`
}

/** What the phase shown on gave the changed shapes and gives them no more (model/wentWithKind.ts): what the one shape is called there now, how many names went and how many sizes. */
export interface PhaseWentSaid {
  now: string
  names: number
  sizes: number
}

/** The sentence that says it, behind what changed. */
function phaseWentSays({ now, names, sizes }: PhaseWentSaid, one: boolean): string {
  if (!one) {
    const gone = names + sizes === 1 ? (names === 1 ? 'name' : 'size') : [...(names > 0 ? [counted(names, 'name')] : []), ...(sizes > 0 ? [counted(sizes, 'size')] : [])].join(' and ')
    return `The ${gone} this phase gave them ${names + sizes === 1 ? 'is' : 'are'} gone.`
  }
  const size = 'the size this phase gave it is gone.'
  if (names === 0) return `T${size.slice(1)}`
  return `It is called ${shortName(now)} now${sizes > 0 ? `, and ${size}` : '.'}`
}

/**
 * Said when shapes were changed, by their names; `undo` is the key that turns them back, where there is one.
 * Where the change counts from the phase shown on, where it was taken away and where a later phase still draws
 * the one shape as something else, the message says so (the words of phases: ../phases/words.ts) in 120 letters
 * at the most, whatever the names. So it does where the change took what only the old kind has (`went`): one
 * clause after what changed. Where it took a name or a size that the phase shown on gave (`phaseWent`), one
 * sentence before the key says so, in letters of its own beside the 120.
 */
export function changedToast(names: readonly string[], to: string, undo: string | undefined, counts: ChangeCounts = OF_EVERY_PHASE, went?: WentSaid, phaseWent?: PhaseWentSaid): string {
  if (phaseWent !== undefined) {
    const said = changedToast(names, to, undo, counts, went)
    const key = said.lastIndexOf(`${undo ?? 'Undo'} turns `)
    return `${said.slice(0, key)}${phaseWentSays(phaseWent, names.length === 1)} ${said.slice(key)}`
  }
  const one = names.length === 1
  const who = (name: string): string => (one ? name : `${names.length} shapes`)
  const back = `${undo ?? 'Undo'} turns ${one ? 'it' : 'them'} back.`
  // The one account id that went takes its share of the room, as a name does.
  const ids = went === undefined ? [] : [went.accountIds.length === 1 && went.documents === 0 ? went.accountIds[0] : '']
  const lost = (id: string): string => (went === undefined ? '' : ` ${wentSays(went, one, id)}`)
  if (counts.how === 'sameAgain') return inRoom([names[0], ...ids], (name, id = '') => `${who(name)} ${sameAgainSays(one)}${lost(id)} ${back}`)
  if (counts.how === 'fromPhaseOn') return inRoom([names[0], to, counts.phase, ...ids], (name, sort, phase, id = '') => `${who(name)} changed to ${sort} ${fromPhaseOnSays(phase, one)}${lost(id)} ${back}`)
  const { still } = counts
  if (still !== undefined) return inRoom([names[0], to, still.phase, still.sort, ...ids], (name, sort, phase, there, id = '') => `${who(name)} changed to ${sort}.${lost(id)} ${stillFromSays(phase, there)} ${back}`)
  if (went === undefined) return `${who(names[0])} changed to ${to}. ${back}`
  return inRoom([names[0], to, ...ids], (name, sort, id) => `${who(name)} changed to ${sort}.${lost(id)} ${back}`)
}
