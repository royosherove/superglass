import { describe, expect, it } from 'vitest'
import { fileNameAsOf } from './fileOfPhase'

const bytes = (name: string): number => new TextEncoder().encode(name).length

describe('the name of a file of a drawing as of one phase', () => {
  it('is the name without a phase, the folded id of the phase and a mark of eight letters', () => {
    expect(fileNameAsOf('ticket', '', 'p_pilot', 'svg')).toBe('ticket-p_pilot-65519755.svg')
  })

  it('is the same every time for the same drawing and phase', () => {
    expect(fileNameAsOf('plan', '-g1', 'a.b', 'png')).toBe(fileNameAsOf('plan', '-g1', 'a.b', 'png'))
  })

  it('differs for ids that fold alike, and for a drawing with something inside against a drawing named so', () => {
    const names = [
      ...['a.b', 'a:b', 'a-b', 'a b', '..', '.', ':'].map((phase) => fileNameAsOf('plan', '', phase, 'svg')),
      fileNameAsOf('plan', '-g1', 'p2', 'svg'),
      fileNameAsOf('plan-g1', '', 'p2', 'svg'),
    ]
    expect(new Set(names).size).toBe(names.length)
    expect(names[7].slice(0, -13)).toBe(names[8].slice(0, -13))
  })

  it('is 255 bytes at the most: the name without a phase gives way at a whole letter, the phase and the mark stay', () => {
    const han = String.fromCodePoint(0x56fe).repeat(120)
    const long = fileNameAsOf(han, '', 'p'.repeat(80), 'svg')
    expect(bytes(long)).toBeLessThanOrEqual(255)
    expect(bytes(long)).toBeGreaterThan(250)
    expect(long).toMatch(new RegExp(`^${String.fromCodePoint(0x56fe)}+-p{80}-[0-9a-f]{8}\\.svg$`))
    const other = `${han.slice(0, -1)}${String.fromCodePoint(0x56fd)}`
    expect(fileNameAsOf(other, '', 'p'.repeat(80), 'svg')).not.toBe(long)
  })

  it('keeps 80 letters of a word that is longer than any id', () => {
    const name = fileNameAsOf('plan', '', 'w'.repeat(200), 'pptx')
    expect(name).toMatch(/^plan-w{80}-[0-9a-f]{8}\.pptx$/)
    expect(name).not.toBe(fileNameAsOf('plan', '', 'w'.repeat(199), 'pptx'))
  })
})
