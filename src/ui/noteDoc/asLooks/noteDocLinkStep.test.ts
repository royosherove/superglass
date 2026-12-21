import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { PNG } from '../../../model/testing/pictures'
import { ADDRESS_NOT_TAKEN, WORDS_NOT_A_LINK } from '../noteDocWords'
import { linked, linkInHand, wordsInHand } from './noteDocLinkStep'
import { rangeOf, wornIn } from './noteDocLinkStepTestkit'
import { NO_ROOM, NOT_SAID, NOTHING_SELECTED, RUNS_FULL, sameBlocks, wordsByLine } from './noteDocSteps'
import type { Range, Stepped } from './noteDocSteps'
import { heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote } from './noteDocStepsTexts'

/*
 * An address put on the words of a range of a note as it looks, changed and taken off: a step, held by what the
 * one reader reads back. The addresses of a person's typing are in ./noteLooksLinkAddress.test.ts.
 */

const NIGHT = 'https://guide.example/night'
const DESK = 'https://desk.example/'

/** The step done, with what every step is held to. */
function done(stepped: Stepped): Extract<Stepped, { ok: true }> {
  heldAfter(stepped)
  return stepped
}

describe('an address put on the words of a range', () => {
  it('makes a link of plain words, from either end of the range, and leaves the caret at the later end', () => {
    const note = blocksOfNote('Ask the night shift.')
    for (const backward of [false, true]) {
      const range = rangeOf(note, 'night shift', backward)
      const after = done(linked(note, range, NIGHT))
      expect(marksOfBlocks(after.blocks)).toBe(`Ask the [night shift](${NIGHT}).`)
      expect(after.caret).toMatchObject({ block: 0, item: 0, offset: 19 })
      expect(wordsInHand(after.blocks, range)).toEqual(['night shift'])
    }
  })

  it('changes the address of a link and takes it off: the note without it is the note of before', () => {
    const note = blocksOfNote('Ask the night shift.')
    const range = rangeOf(note, 'night shift')
    const first = done(linked(note, range, NIGHT))
    const second = done(linked(first.blocks, range, DESK))
    expect(marksOfBlocks(second.blocks)).toBe(`Ask the [night shift](${DESK}).`)
    expect(sameBlocks(done(linked(second.blocks, range, null)).blocks, note)).toBe(true)
  })

  it.each([
    ['strong words and code', 'Run **npm** `ci` at night', 'npm ci at'],
    ['two lines', 'First line\n\nSecond line', 'line\nSecond'],
    ['a list', 'Above\n\n- one thing\n- two things\n\nBelow', 'thing\ntwo things\nBel'],
    ['a heading and a numbered list', '# The plan\n\n1. count\n2. call', 'plan\ncount\nca'],
  ])('crosses %s: each line of words gets its own link and keeps its other marks', (_name, markdown, words) => {
    const note = blocksOfNote(markdown)
    const [first, ...rest] = words.split('\n')
    const last = rest.pop() ?? first
    const range: Range = { from: rangeOf(note, first).from, to: rangeOf(note, last).to }
    const after = done(linked(note, range, NIGHT))
    expect(wordsByLine(after.blocks)).toEqual(wordsByLine(note))
    expect(wornIn(after.blocks, false)).toEqual(wornIn(note, false))
    expect(linkInHand(after.blocks, range)).toEqual({ address: NIGHT, words: range })
    expect(wordsInHand(after.blocks, range)).toEqual(wordsInHand(note, range))
    expect(sameBlocks(done(linked(after.blocks, range, null)).blocks, note)).toBe(true)
  })

  it('crosses a picture between two lines: the picture stays a picture', () => {
    const note = blocksOfMarks('Above it\n\n![gate](picture 1)\n\nBelow it', [PNG], AS_NOTE).blocks
    const range: Range = { from: rangeOf(note, 'it').from, to: rangeOf(note, 'Below').to }
    const after = done(linked(note, range, NIGHT))
    expect(after.blocks.map((one) => one.block)).toEqual(['text', 'picture', 'text'])
    expect(marksOfBlocks(after.blocks)).toBe(`Above [it](${NIGHT})\n\n![gate](picture 1)\n\n[Below](${NIGHT}) it`)
  })

  it.each([
    ['in front of a link of the same paragraph', `Ask the desk and [the guide](${NIGHT}) too`, 'the desk', `Ask [the desk](${DESK}) and [the guide](${NIGHT}) too`],
    ['between two links', `[Ask](${NIGHT}) the desk [too](${NIGHT})`, 'the desk', `[Ask](${NIGHT}) [the desk](${DESK}) [too](${NIGHT})`],
    ['on a part of a link: the rest keeps its address', `Ask [the night guide](${NIGHT})`, 'night', `Ask [the ](${NIGHT})[night](${DESK})[ guide](${NIGHT})`],
    ['in front of a full stop', 'Ask the guide.', 'guide', `Ask the [guide](${DESK}).`],
    ['in front of a colon', 'The guide: ask', 'guide', `The [guide](${DESK}): ask`],
    ['in front of a slash', 'The guide/desk', 'guide', `The [guide](${DESK})/desk`],
    ['in front of a word', 'The guidebook', 'guide', `The [guide](${DESK})book`],
  ])('is laid %s, and the range holds the same words after', (_name, markdown, words, becomes) => {
    const note = blocksOfNote(markdown)
    const range = rangeOf(note, words)
    const after = done(linked(note, range, DESK))
    expect(marksOfBlocks(after.blocks)).toBe(becomes)
    expect(wordsInHand(after.blocks, range)).toEqual([words])
    expect(after.caret.offset).toBe(Math.max(range.from.offset, range.to.offset))
    expect(wornIn(after.blocks, false)).toEqual(wornIn(note, false))
  })

  it('wears the address as it is read back, not as it was laid: a round bracket comes back as its percent code', () => {
    const note = blocksOfNote('Ask the guide.')
    const range = rangeOf(note, 'guide')
    const after = done(linked(note, range, 'https://guide.example/a(b)c'))
    expect(linkInHand(after.blocks, range)?.address).toBe('https://guide.example/a%28b%29c')
  })

  it('lays nothing where Markdown cannot say the address on those words, and says so', () => {
    const note = blocksOfNote('*some words here*')
    expect(linked(note, rangeOf(note, 'words'), 'https://guide.example/a*b')).toEqual({ ok: false, why: NOT_SAID })
  })

  it('refuses an address that the one rule does not take, and a range with no words', () => {
    const note = blocksOfNote('Ask the guide.')
    expect(linked(note, rangeOf(note, 'guide'), 'ftp://files.example/a')).toEqual({ ok: false, why: ADDRESS_NOT_TAKEN })
    const nowhere = rangeOf(note, 'guide').from
    expect(linked(note, { from: nowhere, to: nowhere }, NIGHT)).toEqual({ ok: false, why: NOTHING_SELECTED })
  })
})

describe('the bounds of a link put on words', () => {
  it('says that there is no room where the note would pass its characters', () => {
    const note = blocksOfNote(`Ask the guide ${'w'.repeat(9_980)}`)
    expect(linked(note, rangeOf(note, 'guide'), NIGHT)).toEqual({ ok: false, why: NO_ROOM })
  })

  it('says that the line is full where it would pass its stretches of marked words', () => {
    const note = blocksOfNote(`${Array.from({ length: 39 }, (_, at) => `**b${at}** p${at}`).join(' ')} **last** guide`)
    expect(linked(note, rangeOf(note, 'p7'), NIGHT)).toEqual({ ok: false, why: RUNS_FULL })
  })

  it.each([
    ['of 201 characters', `Ask ${'w'.repeat(201)} now`, 'w'.repeat(201)],
    ['with a closing square bracket', 'Ask the gui]de now', 'gui]de'],
  ])('says that words %s cannot be a link, and lays nothing', (_name, markdown, words) => {
    const note = blocksOfNote(markdown)
    expect(linked(note, rangeOf(note, words), NIGHT)).toEqual({ ok: false, why: WORDS_NOT_A_LINK })
  })

  it('says the same of a range that holds a picture and no word', () => {
    const note = blocksOfMarks('Above\n\n![gate](picture 1)', [PNG], AS_NOTE).blocks
    expect(linked(note, { from: { block: 1, item: 0, offset: 0 }, to: { block: 1, item: 0, offset: 1 } }, NIGHT)).toEqual({ ok: false, why: WORDS_NOT_A_LINK })
  })
})

describe('the address in hand', () => {
  const note = blocksOfNote(`Ask [the guide](${NIGHT}) or [the desk](${DESK}) now`)
  const guide = rangeOf(note, 'the guide')

  it.each([
    ['right before a link', 4, NIGHT],
    ['inside a link', 8, NIGHT],
    ['right after a link', 13, NIGHT],
    ['outside every link', 2, undefined],
    ['between two links, a letter from each', 15, undefined],
  ])('is answered at a caret %s', (_name, offset, address) => {
    const hand = linkInHand(note, { block: 0, item: 0, offset })
    expect(hand?.address).toBe(address)
    if (address !== undefined) expect(hand?.words).toEqual(guide)
  })

  it('is the one address that every word of a range wears, else none', () => {
    expect(linkInHand(note, guide)).toEqual({ address: NIGHT, words: guide })
    expect(linkInHand(note, rangeOf(note, 'guide'))?.address).toBe(NIGHT)
    expect(linkInHand(note, rangeOf(note, 'Ask the'))).toBeNull()
    expect(linkInHand(note, { from: guide.from, to: rangeOf(note, 'the desk').to })).toBeNull()
  })

  it('is none in a line with no words yet', () => {
    expect(linkInHand(note, { block: 0, item: 0, offset: 8, opens: 'text' })).toBeNull()
  })
})
