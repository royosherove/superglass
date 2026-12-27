import { describe, expect, it } from 'vitest'
import { LIMITS } from '../model/validate'
import { wrapLines } from './glb'

describe('the wrap of a label of a 3D model file', () => {
  // Held as a count: the letters that the wrap hands to its measure, so no clock is read.
  it('the longest word of a label, seventeen letters to a line, hands the measure under a million letters', () => {
    const onALine = 17
    const word = 'a'.repeat(LIMITS.label)
    let handed = 0
    const lines = wrapLines(word, (line) => {
      handed += line.length
      return line.length <= onALine
    })
    expect(lines.join('')).toBe(word)
    expect(lines).toHaveLength(Math.ceil(LIMITS.label / onALine))
    expect(lines.slice(0, -1).every((line) => line.length === onALine)).toBe(true)
    expect(handed).toBeLessThan(1_000_000)
  })
})
