import { describe, expect, it } from 'vitest'
import { LONGEST_LINE, terminalLinesOf } from './agentSetup'

/** The lines to run in a terminal, as the page reads them from the list of agents: made-up lines of a made-up agent. */

const INSTALL = 'fetch-agent --get faraway'
const LOGIN = 'faraway hello'

describe('the lines to run in a terminal, read from what the list says of setting an agent up', () => {
  it('reads the two lines of an honest list to the letter, and nothing else that stands beside them', () => {
    expect(terminalLinesOf({ install: INSTALL, login: LOGIN, key: 'export FARAWAY_KEY=<your key>', add: 'Ask whoever runs the server.' })).toEqual({ install: INSTALL, login: LOGIN })
    expect(terminalLinesOf({ login: LOGIN })).toEqual({ login: LOGIN })
    expect(terminalLinesOf({ install: INSTALL })).toEqual({ install: INSTALL })
    expect(terminalLinesOf({ install: 'x', login: `~!@#$%^&*()_+{}|:"<>? '\\` })).toEqual({ install: 'x', login: `~!@#$%^&*()_+{}|:"<>? '\\` })
  })

  it.each<[string, unknown]>([
    ['a line break', 'faraway hello\nfaraway bye'],
    ['a line break as a return', 'faraway hello\rfaraway bye'],
    ['a line break of both', 'faraway hello\r\nfaraway bye'],
    ['a line break at its end', 'faraway hello\n'],
    ['a tab', 'faraway\thello'],
    ['an escape of a terminal', 'faraway \u001b[2Jhello'],
    ['a mark that turns the direction of a line', 'faraway \u202Eolleh'],
    ['a mark that takes no room', 'faraway\u200Bhello'],
    ['a blank that is no plain blank', 'faraway\u00A0hello'],
    ['a letter of another alphabet that looks like a plain one', 'f\u0430raway hello'],
    ['a blank at its head', ' faraway hello'],
    ['a blank at its end', 'faraway hello '],
    ['no character', ''],
    ['one character more than the longest', 'x'.repeat(LONGEST_LINE + 1)],
    ['a megabyte', 'x'.repeat(1 << 20)],
    ['a list in its place', [LOGIN]],
    ['a number in its place', 7],
    ['an object in its place', { line: LOGIN }],
    ['nothing in its place', null],
  ])('takes no line of %s: the other line stands as it came, and nothing is cleaned or cut', (_what, line) => {
    expect(terminalLinesOf({ install: line, login: LOGIN })).toEqual({ login: LOGIN })
    expect(terminalLinesOf({ install: INSTALL, login: line })).toEqual({ install: INSTALL })
    expect(terminalLinesOf({ install: line })).toBeUndefined()
  })

  it('takes a line of 200 characters whole, with a blank inside it or without', () => {
    expect(LONGEST_LINE).toBe(200)
    const long = 'x'.repeat(LONGEST_LINE)
    const spaced = `faraway ${'y'.repeat(LONGEST_LINE - 8)}`
    expect(terminalLinesOf({ install: long, login: spaced })).toEqual({ install: long, login: spaced })
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a text', INSTALL],
    ['a number', 7],
    ['a list of lines', [INSTALL, LOGIN]],
    ['an object without the two', { add: 'Ask whoever runs the server.' }],
  ])('has no lines where what the list says is %s', (_what, how) => {
    expect(terminalLinesOf(how)).toBeUndefined()
  })
})
