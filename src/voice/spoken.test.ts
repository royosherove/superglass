import { describe, expect, it } from 'vitest'
import { SPOKEN, spokenWord } from './spoken'

const said = (heard: string) => spokenWord(heard.toLowerCase().trim().split(/\s+/))?.act ?? null

describe("the app's own spoken words", () => {
  it('are seven, and three alone are heard under a dialog', () => {
    expect(SPOKEN.map((word) => word.phrase)).toEqual(['stop listening', 'stop', 'quiet', 'send it', 'scratch that', 'undo', 'redo'])
    expect(SPOKEN.filter((word) => word.underDialog).map((word) => word.phrase)).toEqual(['stop listening', 'stop', 'quiet'])
  })

  it('takes a phrase with the marks a recogniser adds, and the phrases also taken', () => {
    expect(said('Undo.')).toBe('undo')
    expect(said('Stop!')).toBe('stop-agent')
    expect(said('Quiet.')).toBe('quiet')
    expect(said(' Scratch that… ')).toBe('scratch')
    expect(said('Send it,')).toBe('send')
    expect(said('microphone off')).toBe('stop-listening')
    expect(said('Stop the agent.')).toBe('stop-agent')
    expect(said('undo that')).toBe('undo')
    expect(said('Redo that!')).toBe('redo')
  })

  it('leaves a sentence that only begins with one of them to the agent', () => {
    for (const heard of ['undo the reviewer', 'stop the second agent from sending', 'send it to the planner', 'please undo', 'send', 'new diagram', 'quiet the alarm', '']) {
      expect(said(heard), heard).toBeNull()
    }
  })
})
