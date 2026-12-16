import { describe, expect, it } from 'vitest'
import { KINDS } from '../../model/defaults'
import { tooLarge, tooLargeSentence as sentence } from '../../testing/tooLarge'
import { insideLeftOut } from './bound'
import { readFactory } from './graph'

const CUT = String.fromCharCode(0x2026)
const said = (label: string): string => insideLeftOut(readFactory(tooLarge(300, label)))?.say ?? ''

describe('the name of a shape in the sentence of a drawing too large to run', () => {
  it('is the label whole where it has 48 letters or fewer', () => {
    expect(said('Holder')).toBe(sentence('Holder'))
    expect(said('n'.repeat(48))).toBe(sentence('n'.repeat(48)))
  })

  it('is the first 48 letters and the mark of a cut where the label is longer, however long it is', () => {
    expect(said('n'.repeat(49))).toBe(sentence(`${'n'.repeat(48)}${CUT}`))
    expect(said('n'.repeat(10_000))).toBe(sentence(`${'n'.repeat(48)}${CUT}`))
  })

  it('is on one line where the label has line breaks and tabs, and cut as any other', () => {
    const label = ['first', 'second', 'third', 'n'.repeat(60)].join(String.fromCharCode(10, 9))
    expect(said(label)).toBe(sentence(`first second third ${'n'.repeat(29)}${CUT}`))
  })

  it('is what the shape is where it has no label', () => {
    expect(said('')).toBe(sentence(KINDS.roundedBox.label))
  })
})
