import type { SetupCause } from '../../src/api/agentSetup'
import { causeOfPieces } from './causes'
import type { OutputStyle } from './harnesses'
import { createParser } from './streams'
import type { Sink, StreamParser } from './streams'

/**
 * What an agent's program prints, scrubbed before it leaves the server and before it is kept: a key in use
 * becomes "(the key)", and the account's number inside an AWS name "(account)". A program may well echo a
 * refused key in its complaint, and AWS names the role that was refused.
 */

const THE_KEY = '(the key)'
const ACCOUNT = '(account)'
/** A key shorter than this is not looked for: it would be found in ordinary words. */
const SHORTEST_KEY = 8
/** An AWS name (ARN): partition, service, Region, then the twelve figures of the account. */
const AWS_NAME = /\b(arn:[a-z0-9-]+:[a-z0-9-]+:[a-z0-9-]*:)\d{12}(?=:)/g

/** A key that is looked for, with the table its reader goes back by: for each beginning of the key, how long the longest shorter beginning is that also ends it. */
type KeyRead = { key: string; back: Uint32Array }

/**
 * The keys one run is scrubbed of, read for once: the longest first, so that a key inside another leaves none
 * of the longer key's ends, and `looked`, how often a unit of the output or of a key was held against a unit
 * of a key. The work is counted so that a case can hold it: it grows with the output, not with a key's length.
 */
type InUse = { keys: KeyRead[]; looked: number }

function inUse(keys: readonly string[]): InUse {
  const used: InUse = { keys: [], looked: 0 }
  const longestFirst = [...new Set(keys)].filter((key) => key.length >= SHORTEST_KEY).sort((a, b) => b.length - a.length)
  used.keys = longestFirst.map((key) => ({ key, back: backOf(key, used) }))
  return used
}

/** How far the beginning of `key` goes on from `held` units of it with `unit` next: the table is followed back until a beginning does. */
function goesOn(key: string, back: Uint32Array, held: number, unit: number, used: InUse): number {
  for (let length = held; ; length = back[length - 1]) {
    used.looked++
    if (key.charCodeAt(length) === unit) return length + 1
    if (length === 0) return 0
  }
}

function backOf(key: string, used: InUse): Uint32Array {
  const back = new Uint32Array(key.length)
  for (let at = 1; at < key.length; at++) back[at] = goesOn(key, back, back[at - 1], key.charCodeAt(at), used)
  return back
}

/**
 * The scrubber of a stream, for a run's keys. `push` gives a piece's text without the keys in it and without
 * an end that may be the beginning of a key; `end` gives that end where the text stops: before a line of
 * activity, at a stop, or when no more is coming. After it the text may go on.
 */
type Carry = { push: (piece: string) => string; end: () => string }

/**
 * One key's reader. It goes through the text once and keeps no text: `held` is how many units of the key's
 * beginning stand at the end of what came, and those are held back. Where the text stops, what is held is
 * said: "(the key)" for eight units or more, since nothing honest stops in so much of a key's beginning but
 * a piece of that key; fewer as they were printed, since they are found in ordinary words. The rest of the
 * key is then awaited, and swallowed where the next text begins with it. So a key printed in pieces around
 * lines of activity is said as "(the key)", and shows seven of its units at the most.
 */
function keyReader({ key, back }: KeyRead, used: InUse): Carry {
  let held = 0
  /** After a stop: the place in the key from which its rest is awaited. Zero where none is. */
  let awaited = 0
  /** How many units of the awaited rest the text since has gone on with. */
  let met = 0
  /** Whether "(the key)" was said for the key whose rest is awaited. */
  let said = false

  const read = (piece: string): string => {
    // The held units stand before the piece: places are counted from the first of them.
    const before = held
    let out = ''
    let from = 0
    const letOutUpTo = (to: number): void => {
      if (to <= from) return
      if (from < before) out += key.slice(from, Math.min(to, before))
      if (to > before) out += piece.slice(Math.max(from, before) - before, to - before)
      from = to
    }
    for (let at = 0; at < piece.length; at++) {
      held = goesOn(key, back, held, piece.charCodeAt(at), used)
      if (held < key.length) continue
      letOutUpTo(before + at + 1 - held)
      out += THE_KEY
      from = before + at + 1
      held = 0
    }
    letOutUpTo(before + piece.length - held)
    return out
  }

  const swallow = (piece: string): string => {
    let at = 0
    for (; at < piece.length && awaited + met < key.length; at++, met++) {
      used.looked++
      if (piece.charCodeAt(at) !== key.charCodeAt(awaited + met)) break
    }
    if (awaited + met < key.length && at === piece.length) return ''
    // The rest came whole: the key is said, once. Or the text does not go on with it: what did is said after all, read anew.
    const whole = awaited + met === key.length
    const out = whole ? (said ? '' : THE_KEY) : read(key.slice(awaited, awaited + met))
    awaited = 0
    met = 0
    said = false
    return out + read(piece.slice(at))
  }

  return {
    push: (piece) => (awaited === 0 ? read(piece) : swallow(piece)),
    end() {
      // The units of the key that came since the text last stopped, and how many have come in all.
      const piece = awaited === 0 ? key.slice(0, held) : key.slice(awaited, awaited + met)
      awaited += held + met
      held = 0
      met = 0
      if (said) return ''
      said = awaited >= SHORTEST_KEY
      return said ? THE_KEY : piece
    },
  }
}

/** The keys' readers in a row, each reading what the one before let out. With no key nothing is held back and every piece comes out as it went in. */
function carry(used: InUse): Carry {
  const readers = used.keys.map((read) => keyReader(read, used))
  const through = (piece: string, stops: boolean): string => readers.reduce((text, reader) => reader.push(text) + (stops ? reader.end() : ''), piece)
  return { push: (piece) => through(piece, false), end: () => through('', true) }
}

function withoutKeys(text: string, used: InUse): string {
  const carried = carry(used)
  return carried.push(text) + carried.end()
}

const withoutAccounts = (text: string): string => text.replace(AWS_NAME, `$1${ACCOUNT}`)

/** A whole string (a turn's failing sentence, a line of activity) without the keys in use and without an AWS account's number. */
export function scrubWhole(text: string, keys: readonly string[]): string {
  return withoutAccounts(withoutKeys(text, inUse(keys)))
}

/**
 * The scrubber of one turn's streamed text (`Carry`). It carries between pieces: where a piece ends in what may
 * be the beginning of a key in use, that end is held back until the next piece or until the text stops, so a
 * key cut across two pieces is still found. `looked` says the work it has done (`InUse`).
 */
export function carryScrubber(keys: readonly string[]): Carry & { looked: () => number } {
  const used = inUse(keys)
  return { ...carry(used), looked: () => used.looked }
}

/** The mark `brief` (activity.ts) ends a string with that it cut short. */
const CUT_SHORT = '…'

/**
 * A string the parser made, in which it may have cut the program's words short before they came here: scrubbed
 * whole, and at each cut without what may be the beginning of a key. The cut took the rest of such a key away,
 * so it can no longer be found whole; what is dropped is a few characters of words that were being cut anyway.
 */
function scrubCut(text: string, used: InUse): string {
  const parts = withoutAccounts(withoutKeys(text, used)).split(CUT_SHORT)
  return parts.map((part, index) => (index === parts.length - 1 ? part : carry(used).push(part))).join(CUT_SHORT)
}

/** How much of what a program wrote to standard error is kept: its end. */
const COMPLAINT_KEPT = 4000

/**
 * The complaint of one run: what its program wrote to standard error. It is scrubbed BEFORE it is cut to its
 * kept end, so a key or an AWS name that stands where the kept end begins leaves no part of itself, and its
 * cause is named from all of it, also from what the cut let go.
 */
export function complaintOf(keys: readonly string[]): { push: (chunk: string) => void; end: () => string; cause: (besides?: string) => SetupCause } {
  const carried = carry(inUse(keys))
  const named = causeOfPieces()
  let kept = ''
  // An AWS name that two chunks cut is whole once the second has come: it stands at the end, which the cut keeps.
  const keep = (clean: string): void => {
    kept = withoutAccounts(kept + clean).slice(-COMPLAINT_KEPT)
  }
  return {
    push(chunk) {
      named.push(chunk)
      keep(carried.push(chunk))
    },
    /** The kept end, scrubbed. Asked once, when the program is gone. */
    end() {
      keep(carried.end())
      return kept
    },
    cause: named.cause,
  }
}

/**
 * A sink whose every word reaches the run's own sink scrubbed: the answer through the run's carrying scrubber,
 * a line of activity and a failing sentence whole, also where they were cut short before they came here. What
 * the scrubber holds back is let out before anything else is said and before the run is ended by the
 * program's own word; `letOut` lets it out when the program's output has ended, or a stop ends the run.
 */
export function scrubbedSink(keys: readonly string[], sink: Sink): { sink: Sink; letOut: () => void } {
  const used = inUse(keys)
  const carried = carry(used)
  const say = (text: string): void => {
    if (text !== '') sink.text(text)
  }
  const letOut = (): void => say(carried.end())
  return {
    sink: {
      text: (delta) => say(carried.push(delta)),
      activity: (line, kind, diagram, look) => {
        letOut()
        sink.activity(scrubCut(line, used), kind, diagram, look)
      },
      session: sink.session,
      result: (ok, message) => {
        letOut()
        sink.result(ok, message === undefined ? undefined : scrubCut(message, used))
      },
    },
    letOut,
  }
}

/**
 * A parser of a command's output whose every word reaches the sink scrubbed (`scrubbedSink`). `letOut` says
 * what the scrubber holds back, for a run that is stopped: its parser is not ended.
 */
export function scrubbedParser(style: OutputStyle, keys: readonly string[], sink: Sink): StreamParser & { letOut: () => void } {
  const scrubbed = scrubbedSink(keys, sink)
  const parser = createParser(style, scrubbed.sink)
  return {
    push: parser.push,
    end() {
      parser.end()
      scrubbed.letOut()
    },
    letOut: scrubbed.letOut,
  }
}
