import { describe, expect, it } from 'vitest'
import { freedOnMain } from './testing/freedOnMain'
import { BESIDE_WAYS, CUT_WAYS, PLAIN_WAYS, RUN_KINDS, TOLD_KINDS, UNSEEN_WAYS, WIDE_WAYS, holdsNone, timesIn } from './testing/kindsByWays'
import type { Kind, Way } from './testing/kindsByWays'
import { madePlain } from './unseenSigns'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

const MOST = 1000
const KINDS: readonly Kind[] = [...TOLD_KINDS, ...RUN_KINDS]
const TABLE_WAYS: readonly Way[] = [...PLAIN_WAYS, ...UNSEEN_WAYS, ...CUT_WAYS]

/** Whether a freeing gives back no eight signs in a row of the value of a cell, read in plain letters. */
const leavesOut = (free: (text: string, most: number) => string, one: Kind, way: Way): boolean => holdsNone(free(way.lay(one).text, MOST), one.value, madePlain)

/** The cells that the freeing before leaves out and the freeing of today hands on, each as its kind and its way: never a value. */
const handedOn = (ways: readonly Way[]): string[] =>
  KINDS.flatMap((one) => ways.filter((way) => leavesOut(freedOnMain, one, way) && !leavesOut(withoutSecrets, one, way)).map((way) => `${one.kind}, ${way.way}`))

describe('the freeing of a spoken text beside the freeing before it', () => {
  it('has ways of their own names: 64 with a sign that draws nothing beside the value, four in other letters', () => {
    expect([BESIDE_WAYS.length, WIDE_WAYS.length]).toEqual([64, 4])
    expect(new Set([...TABLE_WAYS, ...BESIDE_WAYS, ...WIDE_WAYS].map((way) => way.way)).size).toBe(16 + 64 + 4)
  })

  it('hands on no value that the freeing before leaves out: every kind in every way of the table', () => {
    expect(handedOn(TABLE_WAYS)).toEqual([])
  })

  it('hands on no value that the freeing before leaves out: a sign that draws nothing beside the value, with a letter, a word or a digit', () => {
    expect(KINDS.length * BESIDE_WAYS.length).toBe(2048)
    // The yardstick leaves out some of these cells: the row holds something.
    expect(KINDS.flatMap((one) => BESIDE_WAYS.filter((way) => leavesOut(freedOnMain, one, way))).length).toBeGreaterThan(500)
    expect(handedOn(BESIDE_WAYS)).toEqual([])
  })

  it('hands on no value that the freeing before leaves out: a value in other letters', () => {
    expect(handedOn(WIDE_WAYS)).toEqual([])
  })
})

describe('a made-up secret in signs that read as the plain letters', () => {
  it.each(WIDE_WAYS.map((way) => [way.way, way] as const))('is left out, the sentence said once and the honest lines kept: every kind %s', (_name, way) => {
    const open = KINDS.filter((one) => {
      const { text, around } = way.lay(one)
      const back = withoutSecrets(text, MOST)
      return !(holdsNone(back, one.value, madePlain) && timesIn(back, LEFT_OUT) === 1 && around.every((line) => back.split('\n').includes(line)))
    })
    expect(open.map((one) => one.kind)).toEqual([])
  })

  it('goes on as it came where nothing is found: the lines of a text in such letters are not turned', () => {
    const text = WIDE_WAYS[0].lay({ kind: 'plain words', said: 'First the builder, then the judge.', value: 'judge' }).text
    expect(text).not.toBe(madePlain(text))
    expect(withoutSecrets(text, MOST)).toBe(text)
  })
})
