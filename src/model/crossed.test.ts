import { describe, expect, it } from 'vitest'
import { linesPass } from './crossed'

describe('the shapes that a line passes', () => {
  it('a zone is passed: a line crosses its border to reach what is inside', () => {
    expect(linesPass({ kind: 'zone' })).toBe(true)
  })

  it('a Trust boundary line is passed, whatever draws it', () => {
    expect(linesPass({ kind: 'art', concept: 'threat-trust-line' })).toBe(true)
    expect(linesPass({ kind: 'box', concept: 'threat-trust-line' })).toBe(true)
  })

  it('every other shape stands in the way of a line', () => {
    expect(linesPass({ kind: 'box' })).toBe(false)
    expect(linesPass({ kind: 'text' })).toBe(false)
    expect(linesPass({ kind: 'ellipse', concept: 'threat-process' })).toBe(false)
    // A name of every object is no shape of the list.
    expect(linesPass({ kind: 'box', concept: 'constructor' })).toBe(false)
  })
})
