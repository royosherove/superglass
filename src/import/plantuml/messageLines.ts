import { leaveOut } from '../leftOut'
import type { SHARED_KINDS, Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import type { Refused } from '../result'
import { SEQUENCE_LIMITS } from '../sequence/sequenceLimits'
import { BLOCK_OPENS } from '../sequence/sequenceRead'
import type { BlockHead, Participant, Sequence, SequenceEvent } from '../sequence/sequenceRead'
import { NOTES } from '../sequence/sequenceWords'
import type { SequenceKind } from '../sequence/sequenceWords'
import { looks, passOver, preprocessor, styleBlock, toLine, wordFrom } from './everyBlock'
import type { Passed, Run } from './everyBlock'
import { own } from './kinds'
import { firstSigns, labelWords } from './label'
import { PLANTUML_LIMITS } from './limits'
import { closesComment, isComment, opensComment } from './lines'
import { afterBlanks, arrowAt, termAt, wordAt } from './link'
import type { Term } from './link'

/** The reader of the lines of one sequence diagram: each line once, from the first to the last. */
export interface MessageReader {
  take(line: string): undefined
  /** How many participants, and how many pairs of a sender and a receiver, the lines so far name. */
  drawn(): { shapes: number; connectors: number }
  /** The sequence, once its last line is read; a refusal where no line of the block is a message. */
  end(): Sequence | Refused
}

/** What a word that declares a participant draws: a box, a person, or a plain box that is counted as another shape. */
type Declares = 'box' | 'person' | 'other'

const DECLARES: ReadonlyMap<string, Declares> = new Map<string, Declares>([
  ['participant', 'box'],
  ['actor', 'person'],
  ['boundary', 'other'],
  ['control', 'other'],
  ['entity', 'other'],
  ['database', 'other'],
  ['collections', 'other'],
  ['queue', 'other'],
])
const OPENS: ReadonlyMap<string, BlockHead> = new Map(BLOCK_OPENS.map((head) => [head, head]))
/** The words of a note: its lines run to `end` with the same word where it says no words on its own line. */
const NOTE_WORDS: ReadonlySet<string> = new Set(['note', 'hnote', 'rnote'])
/** The lines of the looks that only a sequence diagram writes: they draw nothing and are not counted. */
const LOOKS_OF_ITS_OWN: ReadonlySet<string> = new Set(['mainframe', 'newpage'])
/** The signs of a half arrowhead, which stand before or after the dashes: two at the most. */
const HALF_HEADS = '\\/'
/** The marks after the receiver of a message. */
const ACTIVATES = '++'
const DEACTIVATES = '--'
const CREATES = '**'
const DESTROYS = '!!'
/** No participant: the line that declares one was not read. */
const NONE = -1

/** A kind that the walk counts: one of a sequence diagram, a note, or one that every format shares. */
type Kind = SequenceKind | typeof NOTES | (typeof SHARED_KINDS)[number]

/** Where the signs that begin at `at` end: at a blank, at the sign `stop` or at the end of the line. */
function afterSigns(line: string, at: number, stop = ''): number {
  let end = at
  while (end < line.length && line[end] !== ' ' && line[end] !== '\t' && line[end] !== stop) end++
  return end
}

/** Where the half arrowheads that begin at `at` end. */
function afterHalfHeads(line: string, at: number): number {
  let end = at
  while (end - at < 2 && end < line.length && HALF_HEADS.includes(line[end])) end++
  return end
}

/** Where the first colon stands that no name in quotes holds; -1 where none does. */
function colonAt(line: string): number {
  let quoted = false
  for (let at = 0; at < line.length; at++) {
    if (line[at] === '"') quoted = !quoted
    else if (line[at] === ':' && !quoted) return at
  }
  return -1
}

/** The name of a participant that is written at `at`, bare or in quotes. None where another thing stands there: the edge of the diagram, or a name that is too long. */
function nameAt(line: string, at: number): Term | null {
  const term = termAt(line, at)
  if (term === null || 'marker' in term || (term.form !== 'bare' && term.form !== 'quoted')) return null
  return term.name.length > PLANTUML_LIMITS.name ? null : term
}

/** The signs of an arrow without the words in brackets inside it. */
function withoutBrackets(arrow: string): string {
  const open = arrow.indexOf('[')
  return open < 0 ? arrow : arrow.slice(0, open) + arrow.slice(arrow.indexOf(']', open) + 1)
}

/**
 * Reads the lines of a PlantUML sequence diagram into what it draws, a line at a time. A participant is a box, an
 * actor a person, each where the block first names it, and the messages are handed on in their order, with every
 * block head, divider, creation and destruction, to the one place that draws a sequence. A message inside a block
 * is read where it stands. One dash in an arrow is a solid line, two are a dotted one, and the sender of an arrow
 * that points left is the name at its right.
 *
 * What the walk reads past is counted into `tally`: notes, activations, numbering, the other kinds of arrowhead,
 * colours, and each line that it does not read. No line of the preprocessor is run and no file that one names is
 * opened.
 */
export function messageReader(tally: Tally): MessageReader {
  const most = SEQUENCE_LIMITS.drawnOfEach
  const participants: Participant[] = []
  const groups: Array<{ label: string }> = []
  const events: SequenceEvent[] = []
  /** Names are a stranger's words: keys of a `Map`, never of an object. */
  const placeOf = new Map<string, number>()
  /** The pairs of a sender and a receiver so far, each under one number: the cast is within the bound, so no two pairs share one. */
  const pairs = new Set<number>()
  /** The lines that are passed over until one ends them. */
  let run: Run | null = null
  /** How many blocks are open: each is closed by an `end`. */
  let open = 0
  /** The box that is open, by its place among the groups. */
  let box: number | undefined
  /** Whether a line was a message. */
  let told = false
  /** Whether a line names another file: the messages of the block may stand there. */
  let elsewhere = false
  let labelCharacters = 0

  const counts = (kind: Kind): void => leaveOut(tally, kind)
  const notRead = (): void => counts('notRead')
  /** Counts a line that draws nothing. */
  function counted(kind: Kind): boolean {
    counts(kind)
    return true
  }
  /** The cast and the pairs are bounded before more is kept: past the bound the block is refused, so the walk ends there. */
  const pastTheBound = (): boolean => participants.length > most || pairs.size > most

  /** The words that the diagram keeps of what is written: cut to the most of one label, empty past the most of all labels. */
  function kept(written: string): string {
    const label = labelWords(firstSigns(written, IMPORT_LIMITS.labelCharacters), tally)
    if (labelCharacters + label.length > IMPORT_LIMITS.labelCharactersInAll) {
      notRead()
      return ''
    }
    labelCharacters += label.length
    return label
  }

  /** Keeps the lines that a line which every block passes over begins. False where the line is not passed over. */
  function passed(over: Passed | undefined): boolean {
    if (over === undefined) return false
    if (over.runs !== undefined) run = over.runs
    return true
  }

  /** The participant of a name, made where the name is new: in the box that is open. */
  function participantAt(name: string): number {
    const at = placeOf.get(name) ?? participants.push({ label: kept(name), ...(box !== undefined && { group: box }) }) - 1
    placeOf.set(name, at)
    return at
  }

  /** Where what stands after the names of a declared participant ends: an order, a colour and a stereotype. */
  function afterItsLooks(rest: string, from: number): number {
    let at = from
    for (;;) {
      const close = rest.startsWith('<<', at) ? rest.indexOf('>>', at + 2) : -1
      if (close >= 0) at = close + 2
      else if (rest[at] === '#') at = afterSigns(rest, at)
      else if (wordAt(rest, at, 'order')) at = afterSigns(rest, afterBlanks(rest, at + 'order'.length))
      else break
      at = afterBlanks(rest, at)
    }
    return at
  }

  /**
   * What stands after a word that declares a participant: its name, bare or in quotes, `as` with a second name,
   * and its looks, which are counted as a style. The name in quotes is shown, the first where neither or both stand in quotes, and the
   * participant is known by both. A description in brackets over several lines is passed over. The place of the
   * participant; `NONE` where the line is not read.
   */
  function declared(as: Declares, rest: string): number {
    const first = nameAt(rest, 0)
    if (first === null) return NONE
    let at = afterBlanks(rest, first.next)
    let second: Term | null = null
    if (wordAt(rest, at, 'as')) {
      second = nameAt(rest, afterBlanks(rest, at + 'as'.length))
      if (second === null) return NONE
      at = afterBlanks(rest, second.next)
    }
    const overLines = rest.endsWith('[') && at === rest.length - 1
    const looksEnd = overLines ? at : afterItsLooks(rest, at)
    if (!overLines && looksEnd < rest.length) return NONE
    const shown = second !== null && second.form === 'quoted' && first.form !== 'quoted' ? second : first
    const known = placeOf.get(first.name) ?? (second === null ? undefined : placeOf.get(second.name))
    const place = known ?? participantAt(shown.name)
    for (const { name } of second === null ? [first] : [first, second]) if (!placeOf.has(name)) placeOf.set(name, place)
    if (known !== undefined && second !== null) participants[place].label = kept(shown.name)
    if (as === 'person') participants[place].person = true
    if (as === 'other') counts('otherShapes')
    if (looksEnd > at) counts('styles')
    if (overLines) {
      run = toLine(']')
      notRead()
    }
    return place
  }

  /** `create` with a name, or with a word that declares a participant before it: the participant begins here. */
  function created(rest: string): boolean {
    const word = wordFrom(rest, 0)
    const as = wordAt(rest, 0, word) ? DECLARES.get(word) : undefined
    const participant = as === undefined ? declared('box', rest) : declared(as, rest.slice(word.length).trimStart())
    if (participant === NONE) return false
    events.push({ kind: 'created', participant })
    return true
  }

  /** The participant that a line of one name says something of, with a colour after it or nothing; `NONE` where the line is not read. */
  function namedAlone(rest: string): number {
    const name = nameAt(rest, 0)
    if (name === null) return NONE
    const after = afterBlanks(rest, name.next)
    return after < rest.length && rest[after] !== '#' ? NONE : participantAt(name.name)
  }

  /** `destroy name`: the participant ends here. */
  function destroyed(rest: string): boolean {
    const participant = namedAlone(rest)
    if (participant === NONE) return false
    events.push({ kind: 'destroyed', participant })
    return true
  }

  /** `activate name` and `deactivate name`: the first is counted, the second ends it and counts nothing. */
  function activation(rest: string, begins: boolean): boolean {
    if (namedAlone(rest) === NONE) return false
    if (begins) counts('activations')
    return true
  }

  /** `box` with its words and its colour: a group, for the participants that are first named up to `end box`. One box at a time. */
  function boxed(rest: string): boolean {
    if (box !== undefined) return false
    const colour = ` ${rest}`.lastIndexOf(' #')
    const coloured = colour >= 0 && afterSigns(rest, colour) === rest.length
    const title = coloured ? rest.slice(0, colour).trim() : rest
    if (coloured) counts('styles')
    const quoted = title.length > 1 && title.startsWith('"') && title.endsWith('"')
    box = groups.push({ label: kept(quoted ? title.slice(1, -1) : title) }) - 1
    return true
  }

  /** The head of a block with its condition, or of a further branch of the block that is open. */
  function block(head: BlockHead, rest: string): boolean {
    events.push({ kind: 'block', head, words: kept(rest) })
    return true
  }

  /** `end`, alone: closes the block that was opened last. `end box` closes the box. */
  function ended(rest: string): boolean {
    if (rest === 'box' && box !== undefined) box = undefined
    else if (rest === '' && open > 0) open--
    else return false
    return true
  }

  /** A note: counted, with its lines to its end where it says its words on lines of their own. No word of it is kept. */
  function note(word: string, rest: string): boolean {
    if (colonAt(rest) < 0) run = toLine(`end ${word}`, `end${word}`)
    return counted(NOTES)
  }

  /** `ref over` participants: counted as not read, with its lines to `end ref` where it says its words on lines of their own. */
  function reference(rest: string): boolean {
    if (!wordAt(rest, 0, 'over')) return false
    if (colonAt(rest) < 0) run = toLine('end ref', 'endref')
    return counted('notRead')
  }

  /** `== words ==`: a line across the diagram, with its title. */
  function divider(line: string): void {
    const closed = line.length >= 4 && line.endsWith('==')
    events.push({ kind: 'divider', words: kept(line.slice(2, closed ? -2 : undefined).trim()) })
  }

  /** A line that begins with a word of the grammar. False where the word begins no such line here: the line may still be a message. */
  function byWord(word: string, rest: string): boolean {
    const declares = DECLARES.get(word)
    if (declares !== undefined) return declared(declares, rest) !== NONE
    const opens = OPENS.get(word)
    if (opens !== undefined) {
      open++
      return block(opens, rest)
    }
    if (NOTE_WORDS.has(word)) return note(word, rest)
    if (LOOKS_OF_ITS_OWN.has(word)) return true
    switch (word) {
      case 'create':
        return created(rest)
      case 'destroy':
        return destroyed(rest)
      case 'activate':
        return activation(rest, true)
      case 'deactivate':
        return activation(rest, false)
      case 'autoactivate':
        return rest === 'on' && counted('activations')
      case 'autonumber':
        return counted('numbering')
      case 'else':
        return open > 0 && block('else', rest)
      case 'end':
        return ended(rest)
      case 'box':
        return boxed(rest)
      case 'ref':
        return reference(rest)
      default:
        return passed(looks(word, rest))
    }
  }

  /**
   * `sender arrow receiver: words`, with the marks of an activation, a creation and a destruction after the
   * receiver. Nothing of it is kept or counted before the whole line is read. A participant stands where the
   * line names it, the left name first, whichever way the arrow points.
   */
  function message(line: string): boolean {
    const left = nameAt(line, 0)
    if (left === null) return false
    const from = afterBlanks(line, left.next)
    const dashesFrom = afterHalfHeads(line, from)
    const arrow = arrowAt(line, dashesFrom)
    if (arrow === null) return false
    const arrowEnd = afterHalfHeads(line, arrow.next)
    const right = nameAt(line, afterBlanks(line, arrowEnd))
    if (right === null) return false
    const written = line.slice(dashesFrom, arrow.next)
    const signs = withoutBrackets(written)
    const dashes = signs.split('-').length - 1
    if (dashes === 0) return false

    const marks = { activates: false, creates: false, destroys: false, coloured: false }
    let at = afterBlanks(line, right.next)
    for (;;) {
      if (line.startsWith(ACTIVATES, at)) marks.activates = true
      else if (line.startsWith(CREATES, at)) marks.creates = true
      else if (line.startsWith(DESTROYS, at)) marks.destroys = true
      else if (line[at] === '#') marks.coloured = true
      else if (!line.startsWith(DEACTIVATES, at)) break
      at = afterBlanks(line, line[at] === '#' ? afterSigns(line, at, ':') : at + 2)
    }
    if (at < line.length && line[at] !== ':') return false

    const halves = dashesFrom > from || arrowEnd > arrow.next
    const heads = signs.split('-').join('')
    const pointsLeft = (heads.includes('<') || dashesFrom > from) && !(heads.includes('>') || arrowEnd > arrow.next)
    const [leftPlace, rightPlace] = [participantAt(left.name), participantAt(right.name)]
    const [sender, receiver] = pointsLeft ? [rightPlace, leftPlace] : [leftPlace, rightPlace]
    if (marks.creates) events.push({ kind: 'created', participant: receiver })
    events.push({ kind: 'message', from: sender, to: receiver, words: at < line.length ? kept(line.slice(at + 1).trim()) : '', ...(dashes > 1 && { dotted: true }) })
    if (marks.destroys) events.push({ kind: 'destroyed', participant: receiver })
    if (marks.activates) counts('activations')
    if (halves || (heads !== '>' && heads !== '<')) counts('arrowKinds')
    if (marks.coloured || signs !== written) counts('styles')
    if (sender !== receiver) pairs.add(sender * (most + 2) + receiver)
    told = true
    return true
  }

  /** A line that begins with a slash: a note that stands beside the one before it. Any other is not read. */
  function beside(line: string): void {
    const inner = line.slice(1).trimStart()
    const word = wordFrom(inner, 0)
    if (!NOTE_WORDS.has(word) || !wordAt(inner, 0, word) || !note(word, inner.slice(word.length).trim())) notRead()
  }

  function take(written: string): undefined {
    if (pastTheBound()) return
    const line = written.trim()
    if (run !== null) {
      if (passOver(run, line, tally)) run = null
      return
    }
    if (line === '' || isComment(line)) return
    if (line.length > PLANTUML_LIMITS.lineCharacters) return void notRead()
    if (line.startsWith("/'")) {
      if (opensComment(line)) run = { ends: closesComment }
      return
    }
    const directive = preprocessor(line, tally)
    if (directive !== undefined) {
      if (directive.namesFile) elsewhere = true
      return void passed(directive)
    }
    if (passed(styleBlock(line))) return
    if (line.startsWith('==')) return void divider(line)
    if (line.startsWith('/')) return void beside(line)
    const word = wordFrom(line, 0)
    if (word !== '' && wordAt(line, 0, word) && byWord(word, line.slice(word.length).trim())) return
    if (!message(line)) notRead()
  }

  function end(): Sequence | Refused {
    if (run !== null) notRead()
    // A cast past the bound is refused as too many where the drawing is made, with or without a message.
    if (!told && participants.length <= most) return own(elsewhere ? 'macros' : 'sequence')
    return { participants, groups, events }
  }

  return { take, drawn: () => ({ shapes: participants.length, connectors: pairs.size }), end }
}
