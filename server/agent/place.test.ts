import { describe, expect, it } from 'vitest'
import { lackSaid, whereFrom } from './place'

const OWN = 'Claude Code is not installed on this machine. Install Claude Code (npm install -g @anthropic-ai/claude-code), then run "claude" once to sign in.'

describe('where the server runs', () => {
  it('is a person\'s own computer unless it was started with a name', () => {
    expect(whereFrom({})).toEqual({ place: 'this-computer' })
    expect(whereFrom({ SUPERGLASS_HOSTED: '  ' })).toEqual({ place: 'this-computer' })
  })

  it('is hosted under the short name it was started with, and says what puts an agent there', () => {
    expect(whereFrom({ SUPERGLASS_HOSTED: 'Team server' })).toEqual({ place: 'hosted', placeName: 'Team server', add: 'Whoever set this server up chooses which agents it has.' })
    expect(whereFrom({ SUPERGLASS_HOSTED: 'x', SUPERGLASS_HOSTED_ADD: 'Update the stack with another agent.' })).toEqual({ place: 'hosted', placeName: 'x', add: 'Update the stack with another agent.' })
  })

  it('keeps the name to 40 characters and the sentence to 200, each one line', () => {
    expect(whereFrom({ SUPERGLASS_HOSTED: `a\nb${'n'.repeat(60)}`, SUPERGLASS_HOSTED_ADD: 's'.repeat(300) })).toEqual({ place: 'hosted', placeName: `a b${'n'.repeat(37)}`, add: 's'.repeat(200) })
  })
})

describe('the sentence for an agent that is not there or not signed in', () => {
  it('is the server\'s own, to the letter, on a person\'s own machine', () => {
    expect(lackSaid(whereFrom({}), 'not-installed', 'Claude Code', OWN)).toBe(OWN)
  })

  it('names no terminal and no machine on a hosted server', () => {
    const hosted = whereFrom({ SUPERGLASS_HOSTED: 'x' })
    expect(lackSaid(hosted, 'not-installed', 'Claude Code', OWN)).toBe('Claude Code is not on this server.')
    expect(lackSaid(hosted, 'signed-out', 'Kiro CLI', 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.')).toBe('Nobody is signed in to Kiro CLI on this server.')
  })
})
