import { describe, expect, it } from 'vitest'
import { importsOf } from '../../src/testing/imports'
import { TYPED_MOST, choiceOf } from './choice'
import type { Choice } from './choice'
import { listOf } from './list'
import type { Thing } from './list'

/** Five numbered things, as the list of three agents numbers them. */
const NUMBERED: Thing[] = [
  { agent: 'claude', part: 'skill' },
  { agent: 'claude', part: 'tools' },
  { agent: 'codex', part: 'tools' },
  { agent: 'kiro', part: 'skill' },
  { agent: 'kiro', part: 'tools' },
]
const [ONE, TWO, THREE, FOUR, FIVE] = NUMBERED
const setUp = (...chosen: Thing[]): Choice => ({ is: 'setUp', chosen, leftOut: NUMBERED.filter((thing) => !chosen.includes(thing)) })
const ALL = setUp(...NUMBERED)
const NO: Choice = { is: 'no' }
const NOTHING: Choice = { is: 'nothing' }
/** A character by its number: none that is no plain letter is typed into this file. */
const mark = (number: number): string => String.fromCodePoint(number)
const QUESTION = listOf([{ id: 'claude', name: 'Claude Code', skill: { is: 'current' }, tools: { is: 'unknown', program: '/usr/bin/claude' } }], '/opt/app/cli/bin.js').question.join(' ')

const CHOICES: [string, string, Choice][] = [
  ['y', 'y', ALL],
  ['Y', 'Y', ALL],
  ['y between blanks and tabs', ' \t y\t  ', ALL],
  ['yes', 'yes', ALL],
  ['YES', 'YES', ALL],
  ['Yes', 'Yes', ALL],
  ['1', '1', setUp(ONE)],
  ['1 3', '1 3', setUp(ONE, THREE)],
  ['1,3', '1,3', setUp(ONE, THREE)],
  ['1, 3', '1, 3', setUp(ONE, THREE)],
  ['1 and 3 with a tab between them', '1\t3', setUp(ONE, THREE)],
  ['3 1', '3 1', setUp(ONE, THREE)],
  ['1 1', '1 1', setUp(ONE)],
  ['1 2 3 5', '1 2 3 5', setUp(ONE, TWO, THREE, FIVE)],
  ['every number of the list', '1 2 3 4 5', ALL],
  ['the last two numbers between blanks', '  4 5 ', setUp(FOUR, FIVE)],
  ['Enter alone', '', NO],
  ['blanks alone', '  \t ', NO],
  ['n', 'n', NO],
  ['N', 'N', NO],
  ['no', 'no', NO],
  ['NO', 'NO', NO],
]

const NOT_ANSWERS: [string, string][] = [
  ['0', '0'],
  ['01', '01'],
  ['1-3', '1-3'],
  ['1.0', '1.0'],
  ['+1', '+1'],
  ['-1', '-1'],
  ['the number one past the last', '6'],
  ['a number of the list beside one past the last', '1 6'],
  ['a number of forty digits', '1'.repeat(40)],
  ['a full-width digit', mark(0xff11)],
  ['an Arabic-Indic digit', mark(0x661)],
  ['a superscript digit', mark(0xb9)],
  ['a thousand numbers', Array.from({ length: 1000 }, (_, place) => String((place % 5) + 1)).join(' ')],
  ['y 1', 'y 1'],
  ['1 y', '1 y'],
  ['y y', 'y y'],
  ['y,', 'y,'],
  ['all', 'all'],
  ['a name of an agent', 'claude'],
  ['a range in words', '1 to 3'],
  ['a comma alone', ','],
  ['commas between blanks', ' , ,'],
  ['two numbers with a blank that is no space and no tab between them', `1${mark(0xa0)}3`],
  ['a number after a blank that is no space and no tab', `${mark(0x2003)}1`],
  ['a line of 10,000 letters', 'y'.repeat(10000)],
  ['a line of 10,000 digits', '1'.repeat(10000)],
  ['a line of 10,000 blanks', ' '.repeat(10000)],
  ['the question itself', QUESTION],
  ['a property of every object', '__proto__'],
  ...[27, 0, 13, 7, 155].flatMap((number): [string, string][] => [
    [`the character ${number} alone`, mark(number)],
    [`the character ${number} after a y`, `y${mark(number)}`],
    [`the character ${number} before a number`, `${mark(number)}1`],
    [`the character ${number} between two numbers`, `1${mark(number)}3`],
  ]),
]

describe('the one line typed under the list of agents', () => {
  it.each(CHOICES)('reads %s as a choice', (_, typed, choice) => {
    expect(choiceOf(typed, NUMBERED)).toEqual(choice)
  })

  it.each(NOT_ANSWERS)('reads %s as nothing', (_, typed) => {
    expect(choiceOf(typed, NUMBERED)).toEqual(NOTHING)
  })

  it('never chooses a thing that had no number, and none twice', () => {
    for (const typed of [...CHOICES, ...NOT_ANSWERS].map(([, line]) => line)) {
      const choice = choiceOf(typed, NUMBERED)
      if (choice.is !== 'setUp') continue
      const { chosen, leftOut } = choice
      expect([...chosen, ...leftOut].every((thing) => NUMBERED.includes(thing))).toBe(true)
      expect(new Set([...chosen, ...leftOut]).size).toBe(NUMBERED.length)
      expect(chosen.length + leftOut.length).toBe(NUMBERED.length)
    }
  })

  it('chooses nothing where no thing was numbered', () => {
    for (const typed of [...CHOICES, ...NOT_ANSWERS].map(([, line]) => line)) {
      const choice = choiceOf(typed, [])
      expect(choice.is === 'setUp' ? [...choice.chosen, ...choice.leftOut] : []).toEqual([])
    }
    expect(choiceOf('1', [])).toEqual(NOTHING)
  })

  it('hands back no letter of a line with an escape', () => {
    const typed = `${mark(27)}[31mForged${mark(27)}[0m`
    expect(JSON.stringify(choiceOf(typed, NUMBERED))).toBe('{"is":"nothing"}')
  })

  it('does not walk a line longer than its bound', () => {
    expect(TYPED_MOST).toBe(200)
    const long = `1${' '.repeat(TYPED_MOST - 1)}`
    expect(choiceOf(long, NUMBERED)).toEqual(setUp(ONE))
    expect(choiceOf(`${long} `, NUMBERED)).toEqual(NOTHING)
    // A line past the bound is not asked for its parts: it is nothing whatever they would answer.
    const asked: string[] = []
    const line = new Proxy(new String(`${long} `), { get: (text, name) => (asked.push(String(name)), Reflect.get(text, name)) }) as unknown as string
    expect(choiceOf(line, NUMBERED)).toEqual(NOTHING)
    expect(asked).toEqual(['length'])
  })

  it('takes in only the list', () => {
    expect(importsOf('cli/host/choice.ts').map(({ from, takes }) => `${from} ${takes}`).sort()).toEqual(['./list { Thing }', './list { numberSaid }'])
  })
})
