import { describe, expect, it } from 'vitest'
import { pathPart } from './pathPart'

describe('a name as one part of a path', () => {
  it.each([
    ['Coding agent', 'coding-agent'],
    ['  CI / CD:  pipeline!  ', 'ci-cd-pipeline'],
    ['../x', 'x'],
    ['a/b', 'a-b'],
    ['a\\b', 'a-b'],
    ['Line one\nline two', 'line-one-line-two'],
    ['Überprüfung', 'überprüfung'],
  ])('%j is %j', (name, part) => {
    expect(pathPart(name, 'shape')).toBe(part)
  })

  it.each(['', '   ', '...', '///', '?!'])('%j, which names nothing, is the fallback', (name) => {
    expect(pathPart(name, 'ci-pipeline')).toBe('ci-pipeline')
  })

  it.each(['CON', 'nul', 'Com1', 'LPT9'])('%j, a device of Windows, gets "-shape"', (name) => {
    expect(pathPart(name, 'shape')).toBe(`${name.toLowerCase()}-shape`)
  })

  it('keeps a name of 200 letters to 60 code points, with no dash at its end', () => {
    expect(pathPart('a'.repeat(200), 'shape')).toBe('a'.repeat(60))
    expect(pathPart(`${'a'.repeat(59)} b`, 'shape')).toBe('a'.repeat(59))
    expect([...pathPart('😀'.repeat(3) + '字'.repeat(100), 'shape')]).toHaveLength(60)
  })

  it('keeps the marks of a script that writes its vowels as marks', () => {
    expect(pathPart('समीक्षा एजेंट', 'shape')).toBe('समीक्षा-एजेंट')
    expect(pathPart('ตรวจสอบ', 'shape')).toBe('ตรวจสอบ')
  })

  it('writes a letter and its accent as one letter, however they were typed', () => {
    expect(pathPart('Café', 'shape')).toBe('café')
  })
})
