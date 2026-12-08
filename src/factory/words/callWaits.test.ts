import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ALL_FREE_ALREADY,
  CALL_FREES_LABEL,
  CALL_FREES_SHORT,
  CALL_FREES_SHORTEST,
  callAsksWords,
  callFreesFor,
  callHoldsWords,
  callWaitsSentence,
  callWaitsWords,
  FREE_ITS_PLACE,
  FREE_THEIR_PLACE_FOR_PEOPLE,
  FREEING_FIRST,
  nameNow,
  TRY_FREE_ITS_PLACE,
} from './callWaits'

describe('how a call is said whose asker frees its place while it waits', () => {
  it('says what is freed or kept, in every length', () => {
    expect(callHoldsWords(true)).toBe('frees its place')
    expect(callHoldsWords(false)).toBe('keeps its place')
    expect(callHoldsWords(true, true)).toBe('free their place')
    expect(callHoldsWords(false, true)).toBe('keep their place')
    expect(callWaitsWords(true)).toBe('frees its place while it waits')
    expect(callWaitsWords(false)).toBe('keeps its place while it waits')
    expect(callAsksWords(true)).toBe('frees its place while it asks')
    expect(callAsksWords(false, true)).toBe('keep their place while they ask')
    expect(callFreesFor('Lead agent', 'Reviewer')).toBe('Lead agent frees its place and what it uses while it waits for Reviewer to answer.')
  })

  it('names the row, the bar’s button, the lever and its button with the same words', () => {
    const upper = (words: string) => words[0].toUpperCase() + words.slice(1)
    expect(CALL_FREES_LABEL).toBe(upper(callWaitsWords(true)))
    expect(CALL_FREES_SHORT).toBe(upper(callHoldsWords(true)))
    expect(FREE_ITS_PLACE).toBe('Free its place while it waits')
    expect(TRY_FREE_ITS_PLACE).toBe(`Try: ${FREE_ITS_PLACE[0].toLowerCase()}${FREE_ITS_PLACE.slice(1)}`)
    expect(FREEING_FIRST).toBe('Freeing its place first.')
    expect(ALL_FREE_ALREADY).toBe('Every call to people here frees its place already.')
  })

  it('has a sentence for each way the switch stands, and each says what happens to the place and the computer', () => {
    expect(callWaitsSentence(true)).toBe('Until the answer comes, other work can use its place and any computer it runs on.')
    expect(callWaitsSentence(false)).toBe('Until the answer comes, its place and any computer it runs on stand idle.')
  })

  it('never says "lets go" alone', () => {
    const said = [callHoldsWords(true), callHoldsWords(false), callWaitsWords(true), callAsksWords(true, true), CALL_FREES_LABEL, CALL_FREES_SHORT, CALL_FREES_SHORTEST, FREE_ITS_PLACE, FREE_THEIR_PLACE_FOR_PEOPLE, TRY_FREE_ITS_PLACE, FREEING_FIRST, ALL_FREE_ALREADY, callWaitsSentence(true), callWaitsSentence(false)]
    for (const words of said) expect(words).not.toMatch(/\blet(s|ting)? go\b/i)
  })

  it('has one word for the bar that is short of room: the first of the words of the bar that is whole', () => {
    expect(CALL_FREES_SHORTEST).toBe('Frees')
    expect(CALL_FREES_SHORT.startsWith(`${CALL_FREES_SHORTEST} `)).toBe(true)
  })

  it('names the what-if for the whole factory by what is freed', () => {
    expect(FREE_THEIR_PLACE_FOR_PEOPLE).toBe('Free their place while waiting for people')
    expect(FREE_THEIR_PLACE_FOR_PEOPLE.toLowerCase().startsWith(callHoldsWords(true, true))).toBe(true)
  })

  it.each([
    ['Lets go while it waits', CALL_FREES_LABEL],
    ['Let go while it waits', FREE_ITS_PLACE],
    ['Let go while waiting for people', FREE_THEIR_PLACE_FOR_PEOPLE],
  ])('still knows the former name "%s" by the name it has now, however it is typed', (was, now) => {
    expect(nameNow(was)).toBe(now)
    expect(nameNow(`  ${was.toUpperCase().replace(' ', '   ')} `)).toBe(now)
  })

  it('leaves every other name as it was given', () => {
    for (const name of ['A second reviewer', CALL_FREES_LABEL, FREE_ITS_PLACE, FREE_THEIR_PLACE_FOR_PEOPLE, ' Let go ', '']) expect(nameNow(name)).toBe(name)
  })
})

/* ------------------------------------------------------------------ one source: no second wording anywhere */

const SRC = path.resolve(__dirname, '../..')
const SOURCE = 'factory/words/callWaits.ts'

/** The words before the cure and after it, as a file of the app would write them in a literal. */
const WORDS = /lets go while|[Ll]et go while|Lets go|'lets? go'|lets go already|ask lets go|Letting go first|frees? (?:its|their) place|Frees? its place|Freeing its place/

/**
 * The files that may hold them beside the source, each with its reason. A row that is no longer needed fails
 * the case below.
 */
const ALLOWED: Readonly<Record<string, string>> = {
  // What the list of commands finds "Try the card’s first suggestion" by: the old words and the new, typed by a person.
  'ui/factory/simulate/commands.ts': 'keywords',
  // The list's table of what a person TYPES and what must come first: a typed word is that table's law (it imports
  // nothing), and the walk types every row of it into the real list. The wording the list reads (./alsoSaid.ts) is
  // read from the source.
  'commands/palette/firstRows.ts': 'what a person types into the list of commands, in the table of its first rows',
}

/** Every script of the app that is no test, as a path from `src`. */
function scripts(folder = ''): string[] {
  return readdirSync(path.join(SRC, folder), { withFileTypes: true }).flatMap((entry) => {
    const at = folder === '' ? entry.name : `${folder}/${entry.name}`
    if (entry.isDirectory()) return scripts(at)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [at] : []
  })
}

/** The lines of a file that are code: a line that is all comment says what it likes. */
function codeLines(file: string): string[] {
  return readFileSync(path.join(SRC, file), 'utf8')
    .split('\n')
    .filter((line) => !/^\s*(?:\*|\/\/|\/\*|\{\/\*)/.test(line))
}

describe('the words of a call that frees its place are written once', () => {
  const holding = scripts().filter((file) => file !== SOURCE && codeLines(file).some((line) => WORDS.test(line)))

  it('no file of the app but the source writes them, old or new', () => {
    expect(holding.filter((file) => !(file in ALLOWED))).toEqual([])
  })

  it('every exception is still one', () => {
    expect(Object.keys(ALLOWED).filter((file) => !holding.includes(file))).toEqual([])
  })
})
