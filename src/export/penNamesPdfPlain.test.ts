// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { streamsOf, writtenPdf } from './testing/pdfDrawn'
import { timesIn } from './testing/pdfFile'
import { fontNamesOf, wordsOf } from './testing/pdfWords'
import { penDrawing } from './testing/penNameFiles'
import { penPart } from './testing/penPart'

/*
 * A PDF that cannot carry the label font writes its words in the font that every reader of PDF has, each as a
 * string in round brackets. The words of a name by the pen stand there too, unpainted, with their brackets and
 * their backslash escaped as the writer of PDF escapes every string. The rows take names as a part by hand, and
 * the files of the label font are not to be had.
 */

vi.mock('../freehand/on', async (original) => (await import('./testing/penPart')).penPartTaken(await original<typeof import('../freehand/on')>()))
vi.mock('./flat/fonts', async (original) => ({ ...(await original<typeof import('./flat/fonts')>()), loadLabelFonts: () => Promise.reject(new Error('no font file here')) }))

/** A text from the numbers of its signs: the marks of a PDF are typed nowhere in this file. */
const signs = (...codes: number[]): string => String.fromCharCode(...codes)
const [LESS, MORE, OPEN, CLOSE, BACK, PERCENT] = [60, 62, 40, 41, 92, 37]

/** Names that the pen writes, made of the signs and the words that the instructions of a PDF are written in. */
const HOSTILE: readonly string[] = [
  `${signs(CLOSE)} Tj ET Q ${signs(OPEN, BACK, BACK, CLOSE)} ${signs(BACK)}`,
  signs(OPEN).repeat(3),
  signs(BACK) + '051' + signs(BACK),
  `ET endstream endobj ${signs(MORE, MORE)}`,
  `${signs(LESS, LESS)}/S /JavaScript /JS ${signs(OPEN)}x${signs(CLOSE, MORE, MORE)}`,
  `${signs(PERCENT, PERCENT)}EOF trailer`,
  'Sort by door',
]

beforeEach(() => {
  penPart.taken = true
})

describe('the words of a name by the pen in a PDF without the label font', () => {
  it('stand as strings of the built-in bold font, unpainted, read back to the letter; the file names no font beside those of the printed file and carries none', async () => {
    const doc = penDrawing(HOSTILE.map((name, at) => ({ id: `n${at}`, kind: 'text' as const, label: name })))
    const raw = await writtenPdf(doc)
    // A name is broken into lines at its spaces alone here: its lines, a space apart, are the name.
    expect(wordsOf(raw, false).join(' ')).toBe(HOSTILE.join(' '))
    const lines = wordsOf(raw, false).length
    expect(lines).toBeGreaterThanOrEqual(HOSTILE.length)
    expect(wordsOf(raw, true)).toEqual(['Yard'])
    expect(fontNamesOf(raw)).toEqual(['Helvetica-Bold'])
    expect(timesIn(raw, '/FontFile')).toBe(0)
    // The words are strings in round brackets here, and each text that is begun is ended.
    const drawn = streamsOf(raw)
    expect(timesIn(drawn, `${signs(OPEN)}Sort by door${signs(CLOSE)} Tj\n`)).toBe(1)
    expect(timesIn(drawn, '\nBT\n')).toBe(lines + 1)
    expect(timesIn(drawn, '\nET\n')).toBe(lines + 1)
    expect(raw.trimEnd().endsWith(signs(PERCENT, PERCENT) + 'EOF')).toBe(true)
    expect(timesIn(raw, '/Type /Page\n')).toBe(1)
  })
})
