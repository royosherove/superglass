import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf } from '../../testing/time'
import type { Tally } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { drawnOf } from './read'
import { lineEndFrom, stopFrom } from './signs'
import type { Place } from './signs'
import { bytesOf } from './testing/text'
import { eachStatement, firstWord, pastUndrawn } from './walk'

type Ended = (text: string, from: number) => number

/** Each head with where a statement under it ends: at a line end, and under a flowchart at `;` too. */
const HEADS: ReadonlyArray<readonly [string, string, Ended]> = [
  ['a flowchart', 'flowchart TD', stopFrom],
  ['a state diagram', 'stateDiagram-v2', lineEndFrom],
]

/** So many descriptions in braces, all on one line. */
const descriptions = (count: number): string => 'accDescr {} '.repeat(count)

/**
 * Walks a text with a reader of descriptions alone, which end inside their line: how many times the end of a
 * statement was sought, and how many statements were handed another end than a seek from their own place finds.
 */
function walked(text: string, ended: Ended): { sought: number; astray: number } {
  let sought = 0
  let astray = 0
  const tally: Tally = new Map()
  const place: Place = { text, at: 0, stop: 0 }
  const counting: Ended = (all, from) => {
    sought++
    return ended(all, from)
  }
  eachStatement(place, tally, counting, () => {
    if (place.stop !== ended(text, place.at)) astray++
    const word = firstWord(place)
    place.at += word.length
    return pastUndrawn(place, word, tally)
  })
  return { sought, astray }
}

/** Whole numbers from 0 up to `below` that are the same in every run. */
function seeded(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below)
  }
}

/** What stands on a line: descriptions that end in it, that hold `;` and that run over lines, a directive, and statements of both grammars. */
const PIECES = ['accDescr {}', 'accDescr { one; two }', 'accDescr {\nover\nlines }', 'accTitle { a title }', 'accDescr: to the line end', '%%{ init }%%', 'A --> B', 'state Idle', 'Pier : wet', '}']
/** What joins two pieces of a line, and what ends a line. */
const JOINTS = [' ', '', '\t', ';', ' ; ']
const LINE_ENDS = ['\n', '\r\n', '\r']

/** A text of some lines, each of one to seven pieces. */
function textOf(pick: (below: number) => number): string {
  const one = <T>(of: readonly T[]): T => of[pick(of.length)]
  const line = (): string => Array.from({ length: 1 + pick(7) }, () => one(PIECES) + one(JOINTS)).join('')
  return Array.from({ length: 1 + pick(6) }, () => line() + one(LINE_ENDS)).join('')
}

describe('the walk of statements over a line that holds many of them', () => {
  it.each(HEADS)('seeks the end of a line of 1,000 descriptions in braces once under %s', (_what, _header, ended) => {
    expect(walked(descriptions(1000), ended).sought).toBe(1)
  })

  it.each(HEADS)('hands each statement of 3,000 seeded texts the end that a seek from its own place finds under %s', (_what, _header, ended) => {
    const pick = seeded(20261220)
    let astray = 0
    for (let nth = 0; nth < 3000; nth++) astray += walked(textOf(pick), ended).astray
    expect(astray).toBe(0)
  })

  itByTheClock.each(HEADS)('reads a megabyte of descriptions in braces on one line of %s in under a second', (_what, header) => {
    const line = descriptions(Math.floor((IMPORT_LIMITS.megabyte - 64) / descriptions(1).length))
    const bytes = bytesOf(`${header}\n${line}\n`)
    expect(quickestOf(5, () => drawnOf(bytes))).toBeLessThan(1000)
  })
})
