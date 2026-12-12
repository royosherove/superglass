import { describe, expect, it } from 'vitest'
import { linesLeft } from './linesLeft'

/** Which lines are left to run in a terminal before an agent can answer: made-up lines of a made-up agent. */

const INSTALL = 'fetch-agent --get faraway'
const LOGIN = 'faraway hello'
const BOTH = { install: INSTALL, login: LOGIN }

describe('the lines that are left to run before an agent can answer', () => {
  it('are none for an agent that can answer, whatever lines the list has for it', () => {
    expect(linesLeft({ installed: true, terminalLines: BOTH })).toEqual([])
    expect(linesLeft({ installed: true, signedOut: false, terminalLines: BOTH })).toEqual([])
  })

  it('are the line that installs it and then the line that signs in, for an agent that is not on this computer', () => {
    expect(linesLeft({ installed: false, terminalLines: BOTH })).toEqual([INSTALL, LOGIN])
  })

  it('are the line that signs in alone, for an agent that is installed with nobody signed in', () => {
    expect(linesLeft({ installed: true, signedOut: true, terminalLines: BOTH })).toEqual([LOGIN])
  })

  it('are the one line that the list has, where it has one of the two and that one can be run', () => {
    expect(linesLeft({ installed: false, terminalLines: { install: INSTALL } })).toEqual([INSTALL])
    expect(linesLeft({ installed: true, signedOut: true, terminalLines: { login: LOGIN } })).toEqual([LOGIN])
    expect(linesLeft({ installed: true, signedOut: true, terminalLines: { install: INSTALL } })).toEqual([])
  })

  it('are none for an agent that is not installed and has no line that installs it: nothing signs in to a program that is not there', () => {
    expect(linesLeft({ installed: false, terminalLines: { login: LOGIN } })).toEqual([])
  })

  it('are none for an agent of which the list has no line', () => {
    expect(linesLeft({ installed: false })).toEqual([])
    expect(linesLeft({ installed: true, signedOut: true })).toEqual([])
  })
})
