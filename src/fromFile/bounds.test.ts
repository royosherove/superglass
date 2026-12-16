import { describe, expect, it } from 'vitest'
import { cutAtBound, cutLine, HANDED_MOST, plainLines } from './bounds'
import { unitsAsked } from './testing/asked'
import { cutSays } from './words'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
/** What a reader of a stored file hands over: the bound and one byte more. */
const head = (all: Uint8Array): Uint8Array => all.subarray(0, HANDED_MOST + 1)

describe('a text is cut at the bound', () => {
  it('hands a text within the bound over whole and says nothing of a cut', () => {
    const all = bytes('name: CI\non: push\n')
    expect(cutAtBound(head(all), all.length)).toEqual({ text: 'name: CI\non: push\n', cut: null })
  })

  it('cuts a longer text at the last line end within the bound and counts the lines read', () => {
    const line = `${'x'.repeat(99)}\n`
    const all = bytes(line.repeat(700) + 'y'.repeat(50))
    const { text, cut } = cutAtBound(head(all), all.length)
    expect(text.endsWith('\n')).toBe(true)
    expect(cut).toEqual({ read: 60_000, of: 70_050, line: 600 })
    expect(cutSays(cut!)).toBe('Read up to line 600: 60,000 of 70,050 bytes.')
  })

  it('cuts one long line at the bound, on the edge of a character', () => {
    // "é" is two bytes: the bound falls inside the last one, which is left out whole.
    const all = bytes(`x${'é'.repeat(40_000)}`)
    const { text, cut } = cutAtBound(head(all), all.length)
    expect(text).toBe(`x${'é'.repeat(29_999)}`)
    expect(cut).toEqual({ read: 59_999, of: 80_001, line: null })
    expect(cutSays(cut!)).toBe('Read the first 59,999 of 80,001 bytes.')
  })
})

describe('the line that the bound cuts', () => {
  const said = (all: Uint8Array): string => new TextDecoder().decode(cutLine(head(all), cutAtBound(head(all), all.length).cut))

  it('is the bytes behind the last line end within the bound, up to the bound on the edge of a character', () => {
    // "é" is two bytes: the bound falls inside one, which is left out whole.
    const all = bytes(`on\n${'é'.repeat(40_000)}`)
    expect(cutAtBound(head(all), all.length)).toEqual({ text: 'on\n', cut: { read: 3, of: 80_003, line: 1 } })
    expect(said(all)).toBe('é'.repeat(29_998))
    expect(said(bytes(`on\n${'x'.repeat(70_000)}`))).toBe('x'.repeat(59_997))
  })

  it('holds no byte of a text within the bound, of one long line, and of a text whose last line ends at the bound', () => {
    expect(said(bytes('name: CI\non: push\n'))).toBe('')
    expect(said(bytes('x'.repeat(70_000)))).toBe('')
    expect(said(bytes(`${'x'.repeat(99)}\n`.repeat(700)))).toBe('')
  })
})

describe('a text as it is screened for a secret and handed over', () => {
  it('ends every line in a line feed and holds no other control: the tab stays', () => {
    expect(plainLines(`a\r\nb\rc\n${String.fromCharCode(27)}[2Jd\te${String.fromCharCode(0)}${String.fromCharCode(0x9b)}`)).toBe('a\nb\nc\n[2Jd\te')
  })

  it('asks its one pattern of each unit of a text of the bound once, whatever the text holds', () => {
    expect(unitsAsked(() => plainLines(String.fromCharCode(7).repeat(HANDED_MOST)))).toBe(HANDED_MOST)
    expect(unitsAsked(() => plainLines('a'.repeat(HANDED_MOST)))).toBe(HANDED_MOST)
  })
})
