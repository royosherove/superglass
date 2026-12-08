import { describe, expect, it } from 'vitest'
import { displayText, needsSystemFont } from './labelText'

describe('the text of a label and the bundled font', () => {
  it('draws Latin text, accents and everyday punctuation with the bundled font', () => {
    for (const text of ['Orders', 'Café déjà vu', 'Üb er – “quoted” … 5 €', 'two\nlines', 'a\ttab']) {
      expect(needsSystemFont(text)).toBe(false)
    }
  })

  it('needs the system’s fonts for arrows, other scripts and emoji', () => {
    for (const text of ['Flow → out', 'Orders שלום', 'Kyoto 京都', 'αβγ', 'Ship it 🚀', 'a ≤ b']) {
      expect(needsSystemFont(text)).toBe(true)
    }
  })

  it('draws a label without the white space around it', () => {
    expect(displayText('  Orders \n')).toBe('Orders')
    expect(displayText('\n\nOrders')).toBe('Orders')
    expect(displayText('   ')).toBe('')
  })

  it('drops invisible characters when they are all that keeps a label from the bundled font', () => {
    const zeroWidthSpace = '​'
    const directionMark = '‎'
    expect(displayText(`Orders${zeroWidthSpace}`)).toBe('Orders')
    expect(needsSystemFont(displayText(`Or${directionMark}ders`))).toBe(false)
    // With other characters that need the system's fonts anyway, the text is left exactly as it was typed.
    const hebrew = `שלום${directionMark} Orders`
    expect(displayText(hebrew)).toBe(hebrew)
  })

  it('keeps the columns of a label in the monospace font: the spaces before a line and inside it stay', () => {
    const space = '\u00a0'
    expect(displayText('  ┌──┐  \n  │ab│\n', 'mono')).toBe(`${space.repeat(2)}┌──┐\n${space.repeat(2)}│ab│`)
    expect(displayText('a  b', 'mono')).toBe(`a${space.repeat(2)}b`)
  })

  it('draws box characters with the monospace font where the label is set in it, and with the system’s fonts where it is not', () => {
    expect(needsSystemFont('┌─┐', 'mono')).toBe(false)
    expect(needsSystemFont('┌─┐')).toBe(true)
    expect(needsSystemFont('Kyoto 京都', 'mono')).toBe(true)
  })
})
