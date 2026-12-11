import { describe, expect, it } from 'vitest'
import { subDiagramsOf } from '../../model/diagrams'
import { loadSample, SAMPLES } from '../../samples'
import { OBEYED } from '../fields'
import { pathPart } from './pathPart'

/** A text made of code points: no file holds a character that nobody sees. */
const unseen = (...points: number[]): string => String.fromCodePoint(...points)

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

  it.each([
    ['a space of no width and a direction override between letters', `re${unseen(0x200b)}view${unseen(0x202e)}er`, 'reviewer'],
    ['a blank filler and a variation selector among letters', `ab${unseen(0x3164)}cd${unseen(0xfe00)}`, 'abcd'],
    ['a blank filler after two words', `Coding agent${unseen(0x3164)}`, 'coding-agent'],
    ['a filler and a word joiner at the end', `gate${unseen(0x115f, 0x2060)}`, 'gate'],
  ])('leaves out %s', (_what, name, part) => {
    expect(pathPart(name, 'shape')).toBe(part)
  })

  it.each([
    ['a blank filler and a variation selector', unseen(0x3164, 0xfe00)],
    ['a direction override and a space of no width', unseen(0x202e, 0x200b)],
    ['a half-width filler', unseen(0xffa0)],
  ])('%s alone name nothing: the fallback', (_what, name) => {
    expect(pathPart(name, 'reviewer-agent')).toBe('reviewer-agent')
  })

  it('leaves out every character that the app writes out as an escape, alone or between two letters', () => {
    const writtenOut = new RegExp(OBEYED.source, 'u')
    const stays: string[] = []
    for (let point = 0; point <= 0x10ffff; point += 1) {
      const mark = String.fromCodePoint(point)
      if (!writtenOut.test(mark)) continue
      if (pathPart(mark, 'shape') !== 'shape' || pathPart(`a${mark}b`, 'shape') !== 'ab') stays.push(`U+${point.toString(16)}`)
    }
    expect(stays).toEqual([])
  })

  it('leaves out every variation selector, alone or between two letters', () => {
    const stays: string[] = []
    for (let point = 0; point <= 0x10ffff; point += 1) {
      const selector = String.fromCodePoint(point)
      if (!/\p{Variation_Selector}/u.test(selector)) continue
      if (pathPart(selector, 'shape') !== 'shape' || pathPart(`a${selector}b`, 'shape') !== 'ab') stays.push(`U+${point.toString(16)}`)
    }
    expect(stays).toEqual([])
  })

  it('leaves no selector behind where an emoji was made a dash', () => {
    const rocket = unseen(0x1f680, 0xfe0f)
    const gear = unseen(0x2699, 0xfe0f)
    expect(pathPart(`Deploy ${rocket} now`, 'shape')).toBe('deploy-now')
    expect(pathPart(`${gear} Settings`, 'shape')).toBe('settings')
  })

  it('takes a name of marks alone, with no letter and no digit of any script, as naming nothing', () => {
    const named: string[] = []
    for (let point = 0; point <= 0x10ffff; point += 1) {
      const mark = String.fromCodePoint(point)
      if (!/\p{M}/u.test(mark)) continue
      if (pathPart(mark, 'shape') !== 'shape' || pathPart(`${mark} ${mark}`, 'shape') !== 'shape') named.push(`U+${point.toString(16)}`)
    }
    expect(named).toEqual([])
  })

  it.each([
    ['a joiner of no width', unseen(0x200d)],
    ['an accent with no letter under it', unseen(0x301)],
    ['a vowel sign of Devanagari with no letter', unseen(0x93e)],
  ])('%s alone names nothing: the fallback', (_what, name) => {
    expect(pathPart(name, 'ci-fixer-agent')).toBe('ci-fixer-agent')
  })

  it.each(['7', unseen(0x663), 'x'])('keeps a name of one digit or one letter: %j', (name) => {
    expect(pathPart(name, 'shape')).toBe(name)
  })

  it('finds no name in the examples that such a character or the lack of a letter would turn, so their starters keep every name', () => {
    const names = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id)
      if (!doc) throw new Error(`There is no example "${id}".`)
      const inside = Object.values(subDiagramsOf(doc))
      return [doc.name, ...inside.map((diagram) => diagram.name), ...[doc, ...inside].flatMap((diagram) => Object.values(diagram.nodes).map((node) => node.label))]
    })
    const turns = (name: string): boolean => name.replace(OBEYED, '') !== name || /\p{Variation_Selector}/u.test(name) || (/\p{M}/u.test(name) && !/[\p{L}\p{N}]/u.test(name))
    expect(names.filter(turns)).toEqual([])
  })

  it('writes a letter and its accent as one letter, however they were typed', () => {
    expect(pathPart('Café', 'shape')).toBe('café')
  })
})
