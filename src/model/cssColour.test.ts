import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'
import { NO_COLOUR, OTHER_FORM, readCssColour } from './cssColour'

const LEAF = 'src/model/cssColour.ts'

describe('a colour as CSS writes it', () => {
  it('reads hex digits, rgb(), hsl(), a name and transparent as a colour with its alpha', () => {
    expect(readCssColour('#abc')).toEqual({ color: '#aabbcc', alpha: 1 })
    expect(readCssColour('#AABBCC')).toEqual({ color: '#aabbcc', alpha: 1 })
    expect(readCssColour('#00ff0080')).toEqual({ color: '#00ff00', alpha: expect.closeTo(0.5, 2) })
    expect(readCssColour('rgb(255, 128, 0)')).toEqual({ color: '#ff8000', alpha: 1 })
    expect(readCssColour('rgb(100% 0% 0% / 50%)')).toEqual({ color: '#ff0000', alpha: 0.5 })
    expect(readCssColour('rgba(0,0,255,.25)')).toEqual({ color: '#0000ff', alpha: 0.25 })
    expect(readCssColour('hsl(120, 100%, 50%)')).toEqual({ color: '#00ff00', alpha: 1 })
    expect(readCssColour('hsla(0 100% 50% / 0.5)')).toEqual({ color: '#ff0000', alpha: 0.5 })
    expect(readCssColour('RebeccaPurple')).toEqual({ color: '#663399', alpha: 1 })
    expect(readCssColour('transparent')).toEqual({ color: '#000000', alpha: 0 })
  })

  it('says OTHER_FORM for a value in none of its forms: two hex digits, a word that is no name, an empty text, lab()', () => {
    for (const value of ['#12', 'not-a-colour', '', 'lab(50% 0 0)']) expect(readCssColour(value), value).toBe(OTHER_FORM)
  })

  it('says NO_COLOUR for a value in one of its forms that is no colour: five or seven hex digits, too few parts, a part that is no number', () => {
    for (const value of ['#12345', '#1234567', 'rgb(1,2)', 'rgb(a,b,c)', 'hsl(a,50%,50%)']) expect(readCssColour(value), value).toBe(NO_COLOUR)
  })

  it('reads the first name of its table, the last and one between', () => {
    expect(readCssColour('aliceblue')).toEqual({ color: '#f0f8ff', alpha: 1 })
    expect(readCssColour('yellowgreen')).toEqual({ color: '#9acd32', alpha: 1 })
    expect(readCssColour('rebeccapurple')).toEqual({ color: '#663399', alpha: 1 })
  })

  it('reads each of the seven names with gray as its twin with grey', () => {
    for (const name of ['darkgray', 'darkslategray', 'dimgray', 'gray', 'lightgray', 'lightslategray', 'slategray']) {
      const paint = readCssColour(name)
      expect(paint, name).toEqual({ color: expect.stringMatching(/^#[0-9a-f]{6}$/), alpha: 1 })
      expect(readCssColour(name.replace('gray', 'grey')), name).toEqual(paint)
    }
  })

  it('reads a name in any capitals and with blanks around it', () => {
    expect(readCssColour(' \t YellowGREEN \n')).toEqual({ color: '#9acd32', alpha: 1 })
  })

  it('takes no word that every object answers by itself for a name', () => {
    for (const word of ['constructor', 'toString', '__proto__']) expect(readCssColour(word), word).toBe(OTHER_FORM)
  })

  it('loads no other file and no package, and names no document', () => {
    const { files, packages, others } = loadedWith(LEAF)
    expect(files).toEqual([LEAF])
    expect([...packages.keys()]).toEqual([])
    expect([...others.keys()]).toEqual([])
    expect(readFileSync(new URL('./cssColour.ts', import.meta.url), 'utf8')).not.toContain('document')
  })
})
