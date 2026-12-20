import { describe, expect, it } from 'vitest'
import { HUGE_PHOTO, jpegHead, photoAddress, pngHead } from '../../art/testing/madePhotos'
import { HONEST, svgAddress } from '../../art/testing/madePictures'
import { blocksOfMarks } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { HEADING_SCALES } from '../../model/noteDoc'
import { noteDocBlocks } from '../../model/noteDocBlocks'
import { PICTURE_GONE } from '../../model/noteDocPictures'
import type { ExplanationBlock } from '../../model/types'
import { PICTURE_MISSING, PICTURE_TOO_LARGE } from '../../ui/explain/words'
import { firstLineOf, noteDocRows, PAGE_FLOOR, pageIsThin } from './noteDocRows'

const rowsOf = (text: string) => noteDocRows(blocksOfMarks(text, [], AS_NOTE).blocks)

describe('the rows of a note that is a document', () => {
  it('are a row a block: a heading larger and bold, a paragraph and a list at the size of the note, none with its marks', () => {
    expect(rowsOf('# Plan\n\nShip the **first** cut *today*.\n\n- one\n- two')).toEqual([
      { text: 'Plan', scale: HEADING_SCALES[0], bold: true },
      {
        text: 'Ship the first cut today.',
        scale: 1,
        bold: false,
        runs: [{ text: 'Ship the ' }, { text: 'first', strong: true }, { text: ' cut ' }, { text: 'today', em: true }, { text: '.' }],
      },
      { text: '• one\n• two', scale: 1, bold: false },
    ])
  })

  it('carry the runs of a row only where one of them is strong, slanted or code, and never where the words are drawn otherwise than read', () => {
    expect(rowsOf('See [the plan](https://example.com/plan) today.')[0].runs).toBeUndefined()
    expect(rowsOf('1. run `npm test`\n2. ship')[0].runs?.map((run) => run.text)).toEqual(['1. ', 'run ', 'npm test', '\n2. ', 'ship'])
    const hidden = String.fromCodePoint(0x200b)
    expect(rowsOf(`${hidden}A **strong** word`)[0]).toEqual({ text: 'A strong word', scale: 1, bold: false })
  })

  it('set a heading in one of three sizes by its hashes, each bold, and a deeper one as the third', () => {
    const typed = [1, 2, 3, 4, 6].map((count) => `${'#'.repeat(count)} Part`).join('\n\n')
    expect(rowsOf(typed)).toEqual([1.6, 1.3, 1.15, 1.15, 1.15].map((scale) => ({ text: 'Part', scale, bold: true })))
  })

  it('number the items of a numbered list from one', () => {
    expect(rowsOf('1. measure\n2. cut\n3. sand')).toEqual([{ text: '1. measure\n2. cut\n3. sand', scale: 1, bold: false }])
  })

  it('say after the words of a link where it leads, and show the address itself where the words read as one', () => {
    expect(rowsOf('Read [the guide](https://docs.example.org/start) first.')[0].text).toBe('Read the guide (docs.example.org) first.')
    expect(rowsOf('[www.bank.example](https://other.example/pay)')[0].text).toBe('other.example/pay')
  })

  it('show a picture by its address as words, never as a picture', () => {
    const rows = rowsOf('![a chart](https://pictures.example/chart.png)')
    expect(rows).toHaveLength(1)
    expect(rows[0].text).toContain('a chart')
    expect(rows[0]).toMatchObject({ scale: 1, bold: false })
  })

  it('leave out a block that has no words to draw', () => {
    // A mark that no font draws, alone on its line.
    expect(rowsOf(`${String.fromCodePoint(0x200b)}\n\nwords`).map((row) => row.text)).toEqual(['words'])
    expect(rowsOf('   ')).toEqual([])
  })

  it('keep the columns of a line in the monospace font', () => {
    expect(noteDocRows([{ block: 'text', runs: [{ text: 'a   b' }] }], 'mono')[0].text).toHaveLength(5)
    expect(noteDocRows([{ block: 'text', runs: [{ text: 'a   b' }] }])[0].text).toBe('a   b')
  })

  it('give the tag the first line of the first row', () => {
    expect(firstLineOf(rowsOf('# Plan\n\nwords'))).toBe('Plan')
    expect(firstLineOf(rowsOf('- one\n- two'))).toBe('• one')
    expect(firstLineOf([])).toBe('')
  })
})

describe('a page seen from far', () => {
  it('is thin where its lines are under the floor, and whole from the floor on', () => {
    expect(pageIsThin(PAGE_FLOOR - 1, false)).toBe(true)
    expect(pageIsThin(PAGE_FLOOR, false)).toBe(false)
    expect(pageIsThin(PAGE_FLOOR * 3, true)).toBe(false)
  })

  it('does not flicker at the floor: a thin page stays thin a little over it, a whole one whole a little under it', () => {
    expect(pageIsThin(PAGE_FLOOR + 0.1, true)).toBe(true)
    expect(pageIsThin(PAGE_FLOOR - 0.1, false)).toBe(false)
  })
})

/** A picture of a note's own: a PNG that says forty by thirty in its first bytes. */
const SMALL = photoAddress(pngHead(40, 30))
const withPictures = (text: string, pictures: readonly string[]) => noteDocRows(noteDocBlocks(text, pictures))
const pictureBlock = (src: string | undefined, alt = ''): ExplanationBlock => (src === undefined ? { block: 'picture', alt } : { block: 'picture', src, alt })

describe('the pictures of a note that is a document', () => {
  it('are a row each where a line names one: the picture itself with the measure that its first bytes say, between the rows of words', () => {
    expect(withPictures('Before\n\n![a chart](picture 1)\n\nAfter', [SMALL])).toEqual([
      { text: 'Before', scale: 1, bold: false },
      { text: '(picture: a chart)', scale: 1, bold: false, picture: { src: SMALL, measure: { width: 40, height: 30 } } },
      { text: 'After', scale: 1, bold: false },
    ])
  })

  it('keep the picture of a row whose words are drawn otherwise than read', () => {
    const hidden = String.fromCodePoint(0x200b)
    const [row] = noteDocRows([pictureBlock(SMALL, `${hidden}a chart`)])
    expect(row.text).toBe('(picture: a chart)')
    expect(row.picture?.src).toBe(SMALL)
  })

  it('say no measure where the first bytes of a picture say none', () => {
    // A JPEG whose scan begins before any frame was said.
    const unmeasured = photoAddress(Uint8Array.of(0xff, 0xd8, 0xff, 0xda, 0, 2), 'image/jpeg')
    expect(noteDocRows([pictureBlock(unmeasured)])[0].picture).toEqual({ src: unmeasured, measure: null })
    const measured = photoAddress(jpegHead(64, 48), 'image/jpeg')
    expect(noteDocRows([pictureBlock(measured)])[0].picture?.measure).toEqual({ width: 64, height: 48 })
  })

  it('show a picture that is gone as its place: what it showed in the strong face, and that it is missing', () => {
    expect(withPictures('![a chart](picture 1)', [PICTURE_GONE])).toEqual([
      { text: `a chart ${PICTURE_MISSING}`, scale: 1, bold: false, runs: [{ text: 'a chart', strong: true }, { text: ` ${PICTURE_MISSING}` }] },
    ])
    expect(noteDocRows([pictureBlock(undefined)])).toEqual([{ text: PICTURE_MISSING, scale: 1, bold: false }])
  })

  it.each([
    ['over the bound of an image', HUGE_PHOTO],
    ['of one pixel more than a note draws', photoAddress(pngHead(2049, 2048))],
    ['of a JPEG that says more pixels than a note draws', photoAddress(jpegHead(4000, 3000), 'image/jpeg')],
  ])('show a picture %s by its first bytes as its place, and say that it is too large to draw: the stage is never handed it', (_, large) => {
    expect(withPictures('![a wall](picture 1)', [large])).toEqual([
      { text: `a wall ${PICTURE_TOO_LARGE}`, scale: 1, bold: false, runs: [{ text: 'a wall', strong: true }, { text: ` ${PICTURE_TOO_LARGE}` }] },
    ])
    expect(withPictures('![](picture 1)', [large])).toEqual([{ text: PICTURE_TOO_LARGE, scale: 1, bold: false }])
  })

  it('hand the stage a picture of as many pixels as a note draws, by its first bytes', () => {
    const most = photoAddress(pngHead(2048, 2048))
    expect(withPictures('![a wall](picture 1)', [most])[0].picture).toEqual({ src: most, measure: { width: 2048, height: 2048 } })
  })

  it.each([
    ['an address of a server', 'https://pictures.example/chart.png'],
    ['an address without a scheme', '//pictures.example/chart.png'],
    ['a path of this server', '/opt/pictures/chart.png'],
    ['an SVG picture', svgAddress(HONEST)],
    ['an SVG picture that names itself a PNG', svgAddress(HONEST).replace('image/svg+xml', 'image/png')],
    ['a page', `data:text/html;base64,${btoa('<p>words</p>')}`],
    ['a picture of a kind that a note does not hold', photoAddress(pngHead(4, 4), 'image/bmp')],
  ])('hand the stage nothing of %s: it is the place of a picture that is gone', (_, src) => {
    const rows = noteDocRows([pictureBlock(src, 'a chart')])
    expect(rows).toHaveLength(1)
    expect(rows[0].picture).toBeUndefined()
    expect(rows[0].text).toBe(`a chart ${PICTURE_MISSING}`)
  })

  it('give the tag the first line of words past a picture, and what the first picture is where the note has no words', () => {
    expect(firstLineOf(withPictures('![a chart](picture 1)\n\n# Plan', [SMALL]))).toBe('Plan')
    expect(firstLineOf(withPictures('![a chart](picture 1)', [SMALL]))).toBe('(picture: a chart)')
  })
})
