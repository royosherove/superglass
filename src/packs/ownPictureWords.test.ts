import { describe, expect, it } from 'vitest'
import { ownPictureSays, readShape } from './shape'
import type { ShapeLists } from './shape'

/**
 * What a pack is told of a shape that has a picture of its own and whose style says the font, a prompt or the
 * inks of its label. Held with the files of a made-up saddler.
 */
const LISTS: ShapeLists<'note' | 'text' | 'box', 'Bench' | 'Loft'> = { kinds: ['note', 'text', 'box'], groups: ['Bench', 'Loft'], hasGlyph: () => false }
const GIRTH = { name: 'Girth chart', hint: 'The girths of one season, a horse each', group: 'Bench', kind: 'note' }
const FONT_ELSEWHERE = '"style.font" is drawn on a text shape and a note: the shape was taken without it.'
const ONE = (word: string): string => `"style.${word}" is for the shape as its outline: a shape placed with its own picture comes without it.`
const THREE = '"style.font", "style.prompt" and "style.inks" are for the shape as its outline: a shape placed with its own picture comes without them.'
/** The words that the sentence can name, each with a value that a file can say for it. */
const NAMED = { font: 'mono', prompt: '%', inks: 'code' } as const
const EVERY_OTHER_WORD = { fill: '#b5651d', stroke: '#3a2415', dash: 'dotted', opacity: 0.8, strokeWidth: 3, fontSize: 21, bold: true, labelMode: 'flat' }

function read(file: object, id = 'girth-chart') {
  const shape = readShape(id, JSON.stringify(file), LISTS)
  if (!shape.ok) throw new Error(`The file was refused: ${shape.faults.join(' ')}`)
  return shape
}

const says = (file: object): string | undefined => ownPictureSays(read(file).shape.style)

describe('the sentence for a shape with its own picture whose style says words of its label', () => {
  it('names the inks alone where the file of a note says the inks alone', () => {
    expect(says({ ...GIRTH, style: { fill: '#f1e6d0', inks: 'code' } })).toBe(ONE('inks'))
  })

  it('names the font, the prompt and the inks in the order in which a style lists them', () => {
    expect(says({ ...GIRTH, style: { inks: 'shell', prompt: '%', font: 'mono' } })).toBe(THREE)
  })

  it('joins two words by and', () => {
    expect(says({ ...GIRTH, style: { prompt: '%', font: 'mono' } })).toBe('"style.font" and "style.prompt" are for the shape as its outline: a shape placed with its own picture comes without them.')
  })

  it('does not name a font that the reader left: a box is told of its font once, by the reader, and the sentence names the inks alone', () => {
    const box = read({ ...GIRTH, kind: 'box', style: { font: 'mono', inks: 'code' } })
    expect(box.left.filter((sentence) => sentence === FONT_ELSEWHERE)).toHaveLength(1)
    expect(ownPictureSays(box.shape.style)).toBe(ONE('inks'))
  })

  it('says nothing of a style that says every other word and none of the three', () => {
    expect(says({ ...GIRTH, style: EVERY_OTHER_WORD })).toBeUndefined()
  })

  it('says nothing of a shape with no style', () => {
    expect(says(GIRTH)).toBeUndefined()
    expect(ownPictureSays(undefined)).toBeUndefined()
  })

  it('says the same sentence to the letter of two files that differ in every text and say the same of the three', () => {
    const marks = [0x22, 0x3c, 0x202e, 0x1b, 0x200b].map((mark) => String.fromCodePoint(mark)).join('')
    const plain = { ...GIRTH, label: 'girth 48', style: { font: 'mono', prompt: '%', inks: 'shell' } }
    const marked = { name: `Bit ${marks} rack`, hint: `Where ${marks} the bits hang`, label: `snaffle ${marks} 5`, group: 'Loft', kind: 'text', style: { font: 'mono', prompt: '>', inks: 'code' } }
    expect(says(marked)).toBe(says(plain))
    expect(read(marked, 'bit-rack').shape.style).toMatchObject({ prompt: '>', inks: 'code' })
    expect(says(plain)).toBe(THREE)
  })

  it('answers one of seven texts, whatever a style says', () => {
    const words = Object.keys(NAMED) as (keyof typeof NAMED)[]
    const answers = new Set<string | undefined>()
    for (let chosen = 0; chosen < 1 << words.length; chosen++) {
      const style = Object.fromEntries(words.filter((_, at) => chosen & (1 << at)).map((word) => [word, NAMED[word]]))
      answers.add(ownPictureSays({ ...EVERY_OTHER_WORD, ...style } as Parameters<typeof ownPictureSays>[0]))
      answers.add(ownPictureSays(style))
    }
    answers.add(ownPictureSays({ inks: 'shell' }))
    answers.add(ownPictureSays({ prompt: 'forge $' }))
    expect(answers.has(undefined)).toBe(true)
    answers.delete(undefined)
    expect(answers.size).toBe(7)
    expect(Math.max(...[...answers].map((answer) => answer?.length ?? 0))).toBe(THREE.length)
  })
})
