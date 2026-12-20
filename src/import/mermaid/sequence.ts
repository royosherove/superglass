import { leaveOut } from '../leftOut'
import type { SHARED_KINDS, Tally } from '../leftOut'
import type { Importer, Refused } from '../result'
import { SEQUENCE_LIMITS } from '../sequence/sequenceLimits'
import { BLOCK_BRANCHES } from '../sequence/sequenceRead'
import type { BlockHead, Participant, Sequence, SequenceEvent } from '../sequence/sequenceRead'
import { SEQUENCE_SAYS } from '../sequence/sequenceWords'
import { MERMAID_LIMITS } from './limits'
import { blanks, endsLine, isBlank, lineEndFrom, seek } from './signs'
import type { Place } from './signs'
import { eachStatement, firstWord, pastUndrawn } from './walk'
import { labelOfWords } from './words'

/**
 * The ten arrows of a message, the longer before the shorter that begins as it does, so that the first that stands
 * at a place is the whole arrow. `dotted`: its line is dotted. `plain`: its head is the one that the drawing shows.
 */
const ARROWS: ReadonlyMap<string, { dotted?: true; plain?: true }> = new Map([
  ['<<-->>', { dotted: true }],
  ['<<->>', {}],
  ['-->>', { dotted: true, plain: true }],
  ['--x', { dotted: true }],
  ['--)', { dotted: true }],
  ['-->', { dotted: true }],
  ['->>', { plain: true }],
  ['-x', {}],
  ['-)', {}],
  ['->', {}],
])
const ARROW_SIGNS: readonly string[] = [...ARROWS.keys()]
/** The marks after an arrow that begin and end an activation of the receiver. */
const ACTIVATES = '+'
const DEACTIVATES = '-'
/** The mark beside an arrow of a message that begins or ends at the middle of a lifeline. */
const CENTRE = '()'
/** What stands before the words of a message and of a note. */
const WORDS = ':'
/** The word between the id of a participant and the words that it shows. */
const AS = 'as'
/** What opens the settings of a participant after its id, and what closes them. */
const SETTINGS = '@{'
const SETTINGS_END = '}'
/** What begins a comment, and what begins a code of a sign (`#59;`). */
const HASH = '#'
/** The signs that no name of a participant holds: each parts names or is a sign of an arrow. */
const NEVER_IN_A_NAME: readonly string[] = [':', ',', '+', '<', '>']
/** The sides of a participant that a note stands on, and the word of a note over participants with how many it may name. */
const NOTE_SIDES: ReadonlySet<string> = new Set(['left', 'right'])
const OVER = 'over'
const MOST_OVER = 2
/** The heads that open a block of messages in this grammar. */
const OPENS: readonly BlockHead[] = ['alt', 'opt', 'loop', 'par', 'critical', 'break']
/** No participant: the statement that declares one was not read. */
const NONE = -1

/** What the Mermaid reader says of a sequence diagram: what the drawing leaves out, and why a file under its header is not opened. */
export const MESSAGES_SAY = {
  leftOut: {
    ...SEQUENCE_SAYS.leftOut,
    settings: { one: 'the settings in braces of 1 participant', several: (n: string) => `the settings in braces of ${n} participants` },
  },
  refusals: {
    sequenceNoMessage: { why: 'is a Mermaid sequence diagram that holds no message' },
  },
} as const satisfies Pick<Importer, 'leftOut' | 'refusals'>

/** A kind that the walk counts: one that is worded here, or one that every format shares. */
type Kind = keyof typeof MESSAGES_SAY.leftOut | (typeof SHARED_KINDS)[number]

/** Why a text under the header of a sequence diagram is not opened where no line of it is a message. */
export const NO_MESSAGE: Refused = { kind: 'own', key: 'sequenceNoMessage' satisfies keyof typeof MESSAGES_SAY.refusals }

const isWordSign = (sign: string): boolean => (sign >= 'a' && sign <= 'z') || (sign >= 'A' && sign <= 'Z') || (sign >= '0' && sign <= '9') || sign === '_'

/**
 * Where the statement that begins here ends: at the next line end or `;`. The `;` that closes a code of a sign
 * (`#59;`) ends nothing: it is a sign of the words.
 */
function statementEnd(text: string, from: number): number {
  /** Where the code begins that the signs up to here may be; -1 where they are none. */
  let code = -1
  for (let at = from; at < text.length; at++) {
    const sign = text[at]
    if (endsLine(sign)) return at
    if (sign === ';' && (code < 0 || at === code + 1)) return at
    if (sign === HASH) code = at
    else if (!isWordSign(sign)) code = -1
  }
  return text.length
}

/** Whether these signs may be the name of a participant. */
const names = (id: string): boolean => id !== '' && id.length <= MERMAID_LIMITS.id && !NEVER_IN_A_NAME.some((sign) => id.includes(sign))

/**
 * Reads the text of a Mermaid sequence diagram, from where its statements begin, into what it draws: one walk from
 * the left, a statement at a time, that never starts again. A participant is a box, an actor a person, each where
 * the text first names it, and the messages are handed on in their order, with every note, block head, creation
 * and destruction, to the one place that draws a sequence. A message inside a block is read where it stands. What
 * the walk reads past is counted: activations, numbering, the kinds of arrowhead, links, coloured backgrounds and
 * the settings in braces of a participant, which are stepped over and never handed to a parser. A statement that
 * is not read is counted and nothing of it is kept.
 */
export function walkSequence(text: string, body: number): { sequence: Sequence; tally: Tally } | { refused: Refused } {
  const most = SEQUENCE_LIMITS.drawnOfEach
  const tally: Tally = new Map()
  const participants: Participant[] = []
  const groups: Array<{ label: string }> = []
  const events: SequenceEvent[] = []
  /** Names are a stranger's words: keys of a `Map`, never of an object. */
  const placeOf = new Map<string, number>()
  /** How many blocks and coloured backgrounds are open: each is closed by an `end`, and none of them is kept. */
  let open = 0
  /** The box that is open: its group, and how many blocks were open where it began, so that its `end` is told from theirs. */
  let box: { group: number; open: number } | undefined
  /** Whether a statement was a message. */
  let told = false
  const place: Place = { text, at: body, stop: body }

  const counts = (kind: Kind): void => leaveOut(tally, kind)
  /** What is left of the statement, without the blanks around it; the statement is then read. */
  function rest(): string {
    const words = text.slice(place.at, place.stop).trim()
    place.at = place.stop
    return words
  }

  /** The participant of a name, made where the name is new: in the box that is open. */
  function participantAt(id: string): number {
    const at = placeOf.get(id) ?? participants.push({ label: id, ...(box && { group: box.group }) }) - 1
    placeOf.set(id, at)
    return at
  }

  /** Where the word `as` stands between two blanks in what is left of the statement; -1 where it does not. */
  function asAt(): number {
    for (let at = place.at + 1; at + AS.length < place.stop; at++)
      if (isBlank(text[at - 1]) && isBlank(text[at + AS.length]) && text.slice(at, at + AS.length).toLowerCase() === AS) return at
    return -1
  }

  /** The end of a line and the next brace that closes settings: each holds for every place up to it, so it is sought once for all the statements before it. */
  let lineEnd = -1
  let nextClose = -1

  /**
   * `participant id` and `actor id`, each with settings in braces after the id, and then with `as` and the words
   * that it shows. The settings are stepped over to the first brace that closes them on their line. Braces that
   * close further down, or nowhere, are not read: the statement ends with its line, and what stands under it is
   * read as it is. The place of the participant; `NONE` where it is not read.
   */
  function declared(person: boolean): number {
    blanks(place)
    const from = place.at
    const settings = seek(place, [SETTINGS])
    if (settings) {
      if (settings.at > lineEnd) lineEnd = lineEndFrom(text, settings.at)
      if (settings.at > nextClose) {
        const close = text.indexOf(SETTINGS_END, settings.at)
        nextClose = close < 0 ? text.length : close
      }
      if (nextClose >= lineEnd) return NONE
      place.at = nextClose + 1
      place.stop = statementEnd(text, place.at)
    }
    const as = asAt()
    const idEnd = as < 0 ? place.stop : as
    const id = text.slice(from, settings ? settings.at : idEnd).trim()
    if (!names(id) || (settings && text.slice(place.at, idEnd).trim() !== '')) return NONE
    const at = participantAt(id)
    const shown = as < 0 ? '' : labelOfWords(text.slice(as + AS.length, place.stop).trim(), tally)
    if (shown !== '') participants[at].label = shown
    if (person) participants[at].person = true
    if (settings) counts('settings')
    return at
  }

  /** `create participant id` and `create actor id`: the participant, which begins here. */
  function created(): boolean {
    blanks(place)
    const word = firstWord(place)
    const kind = word.toLowerCase()
    if (kind !== 'participant' && kind !== 'actor') return false
    place.at += word.length
    const participant = declared(kind === 'actor')
    if (participant === NONE) return false
    events.push({ kind: 'created', participant })
    return true
  }

  /** `destroy id`: the participant ends here. */
  function destroyed(): boolean {
    const id = rest()
    if (!names(id)) return false
    events.push({ kind: 'destroyed', participant: participantAt(id) })
    return true
  }

  /** `activate id` and `deactivate id`: the first is counted, the second ends it and counts nothing. */
  function activation(begins: boolean): boolean {
    const id = rest()
    if (!names(id)) return false
    participantAt(id)
    if (begins) counts('activations')
    return true
  }

  /** `box` with its colour and its words: a group, for the participants that are first named up to its `end`. One box at a time. */
  function boxed(): boolean {
    if (box) return false
    box = { group: groups.push({ label: labelOfWords(rest(), tally) }) - 1, open }
    return true
  }

  /** The head of a block with its condition, or of a further branch of the block that is open. */
  function block(head: BlockHead, branch: boolean): boolean {
    if (branch && open === 0) return false
    if (!branch) open++
    events.push({ kind: 'block', head, words: labelOfWords(rest(), tally) })
    return true
  }

  /** `end`, alone: closes the box where no block was opened inside it, else the block or the coloured background that was opened last. */
  function end(): boolean {
    if (rest() !== '') return false
    if (box && box.open === open) box = undefined
    else if (open > 0) open--
    else return false
    return true
  }

  /** `note left of id: words`, `note right of id: words`, and `note over` one id or two with a comma between them. */
  function note(): boolean {
    blanks(place)
    const side = firstWord(place)
    place.at += side.length
    const over = side.toLowerCase() === OVER
    if (!over) {
      blanks(place)
      const of = firstWord(place)
      if (!NOTE_SIDES.has(side.toLowerCase()) || of.toLowerCase() !== 'of') return false
      place.at += of.length
    }
    const colon = seek(place, [WORDS])
    if (!colon) return false
    const ids = text.slice(place.at, colon.at).split(',', MOST_OVER + 1).map((id) => id.trim())
    if (ids.length > (over ? MOST_OVER : 1) || !ids.every(names)) return false
    place.at = colon.at + WORDS.length
    events.push({ kind: 'note', words: labelOfWords(rest(), tally), at: ids.map(participantAt) })
    return true
  }

  /** `link` and `links` of a participant: counted, and read past to the end of the line, so that no sign of an address or of its braces parts a statement. */
  function linked(): boolean {
    counts('links')
    place.at = place.stop = lineEndFrom(text, place.at)
    return true
  }

  /** Counts a statement that draws nothing and reads past it. */
  function pastCounted(kind: Kind): boolean {
    counts(kind)
    place.at = place.stop
    return true
  }

  /** `rect` with its colour: a coloured background, counted as a style and closed by an `end` as a block is. */
  function framed(): boolean {
    open++
    return pastCounted('styles')
  }

  /** The statements that begin with a word of their own, in small letters: the grammar reads its words in any case. */
  const worded: ReadonlyMap<string, () => boolean> = new Map<string, () => boolean>([
    ['participant', () => declared(false) !== NONE],
    ['actor', () => declared(true) !== NONE],
    ['create', created],
    ['destroy', destroyed],
    ['activate', () => activation(true)],
    ['deactivate', () => activation(false)],
    ['box', boxed],
    ['end', end],
    ['note', note],
    ['link', linked],
    ['links', linked],
    ['autonumber', () => pastCounted('numbering')],
    ['rect', framed],
    ...OPENS.map((head) => [head, () => block(head, false)] as const),
    ...BLOCK_BRANCHES.map((head) => [head, () => block(head, true)] as const),
  ])

  /**
   * `sender arrow receiver: words`, with a mark of an activation after the arrow and the mark of the middle of a
   * lifeline beside it. Nothing of it is kept or counted before the whole statement is read.
   */
  function message(): boolean {
    const arrow = seek(place, ARROW_SIGNS)
    if (!arrow) return false
    let sender = text.slice(place.at, arrow.at).trim()
    place.at = arrow.at + arrow.mark.length
    const mark = text[place.at]
    if (mark === ACTIVATES || mark === DEACTIVATES) place.at++
    const colon = seek(place, [WORDS])
    if (!colon) return false
    let receiver = text.slice(place.at, colon.at).trim()
    const central = sender.endsWith(CENTRE) || receiver.startsWith(CENTRE)
    if (sender.endsWith(CENTRE)) sender = sender.slice(0, -CENTRE.length).trimEnd()
    if (receiver.startsWith(CENTRE)) receiver = receiver.slice(CENTRE.length).trimStart()
    if (!names(sender) || !names(receiver)) return false
    place.at = colon.at + WORDS.length
    const { dotted, plain } = ARROWS.get(arrow.mark) ?? {}
    const [from, to] = [participantAt(sender), participantAt(receiver)]
    events.push({ kind: 'message', from, to, words: labelOfWords(rest(), tally), ...(dotted && { dotted }) })
    if (mark === ACTIVATES) counts('activations')
    if (central || !plain) counts('arrowKinds')
    told = true
    return true
  }

  /**
   * Reads the statement at the place; false where it is not read. A name may begin with a word of the grammar:
   * where that word's statement is not read, the statement may still be a message. One that was read past its
   * own end is none: nothing of the lines that were stepped over is read again.
   */
  function statement(): boolean {
    if (text[place.at] === HASH) {
      place.at = place.stop = lineEndFrom(text, place.at)
      return true
    }
    const { at: from, stop } = place
    const word = firstWord(place)
    place.at += word.length
    if (worded.get(word.toLowerCase())?.()) return true
    if (place.stop !== stop) return false
    place.at = from
    if (message()) return true
    place.at = from + word.length
    return pastUndrawn(place, word, tally)
  }

  eachStatement(place, tally, statementEnd, () => {
    const read = statement()
    // The cast is bounded before more is kept: past the bound the file is refused, so the walk ends here.
    if (participants.length > most) place.stop = text.length
    return read
  })

  // A cast past the bound is refused as too many where the drawing is made, with or without a message.
  if (!told && participants.length <= most) return { refused: NO_MESSAGE }
  return { sequence: { participants, groups, events }, tally }
}
