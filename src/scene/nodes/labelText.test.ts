import { describe, expect, it } from 'vitest'
import { displayText, needsSystemFont, WHOLE_WORD_LETTERS, wordsStayWhole } from './labelText'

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

describe('whether the words of a text stay whole where one is wider than its line', () => {
  const letters = (count: number) => String.fromCodePoint(0x61).repeat(count)

  it('keeps words of up to 60 letters whole, and counts a word to its hyphen', () => {
    expect(WHOLE_WORD_LETTERS).toBe(60)
    expect(wordsStayWhole('Compliance and Orchestration')).toBe(true)
    expect(wordsStayWhole(letters(60))).toBe(true)
    expect(wordsStayWhole(`${letters(59)}-${letters(60)} ${letters(60)}\n${letters(60)}`)).toBe(true)
  })

  it('cuts a text that holds a word of more than 60 letters', () => {
    expect(wordsStayWhole(letters(61))).toBe(false)
    expect(wordsStayWhole(`Compliance ${letters(61)}`)).toBe(false)
    expect(wordsStayWhole(`${letters(60)}-`)).toBe(false)
  })

  it('cuts a text in a writing that puts no spaces between its words', () => {
    // One letter each of Han, Hiragana, Katakana, Thai, Lao, Khmer and Myanmar.
    for (const code of [0x4e00, 0x3042, 0x30a2, 0x0e01, 0x0e81, 0x1780, 0x1000]) expect(wordsStayWhole(`Kyoto ${String.fromCodePoint(code)}`), code.toString(16)).toBe(false)
    // Korean puts spaces between its words, as Hebrew and Greek do.
    for (const code of [0xd55c, 0x05e9, 0x03b1]) expect(wordsStayWhole(String.fromCodePoint(code).repeat(8)), code.toString(16)).toBe(true)
  })
})
