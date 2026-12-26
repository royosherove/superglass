// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rasteriseLabel } from './raster'
import type { FlatLabel } from './types'

vi.mock('./layoutless', () => ({ hasLayoutEngine: () => true }))

/** Each letter is this wide on the canvas of these rows. */
const LETTER = 10

/** What a canvas was asked to paint: the words, where they begin, in which colour and from which side. */
type Painted = [words: string, x: number, colour: string, align: string]

/** Lets every canvas of the page record what it is asked to paint, and hands that record over. */
function recordingCanvas(): Painted[] {
  const painted: Painted[] = []
  const context = {
    font: '',
    fillStyle: '',
    textAlign: 'left',
    textBaseline: '',
    scale: () => {},
    measureText: (text: string) => ({ width: text.length * LETTER }),
    fillText(words: string, x: number) {
      painted.push([words, x, this.fillStyle, this.textAlign])
    },
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,')
  return painted
}

const TEXT = '#f5f7fb'
const SOFT = '#a4aebb'
const SIGN = '#6ee7a0'

/** A label of a command and its answer, twenty units high, that begins at its left edge or stands on its middle. */
const label = (align: FlatLabel['align'], inks: boolean): FlatLabel => ({
  text: '$ ls\nrye',
  lines: ['$ ls', 'rye'],
  x: 0,
  y: 0,
  align,
  valign: 'top',
  maxWidth: 200,
  fontSize: 10,
  lineHeight: 12,
  bold: false,
  italic: false,
  font: 'mono',
  color: TEXT,
  width: 40,
  height: 24,
  ...(inks && {
    inks: {
      words: '$ ls\nrye',
      runs: [
        { start: 0, colour: SIGN },
        { start: 1, colour: TEXT },
        { start: 5, colour: SOFT },
      ],
    },
  }),
})

/** The room that the painter leaves round the words of these rows: four tenths of the size of the letters. */
const PAD = 4

describe('a label that is painted into a picture, as a PDF takes its words in the monospace font', () => {
  afterEach(() => vi.restoreAllMocks())

  it('paints a line that wears inks a stretch at a time, each in its colour, from where the line begins', () => {
    const painted = recordingCanvas()
    rasteriseLabel(label('start', true))
    expect(painted).toEqual([
      ['$ ', PAD, SIGN, 'left'],
      ['ls', PAD + 2 * LETTER, TEXT, 'left'],
      ['rye', PAD, SOFT, 'left'],
    ])
  })

  it('begins a line that stands on its middle half its width before the middle', () => {
    const painted = recordingCanvas()
    rasteriseLabel(label('middle', true))
    const middle = PAD + (4 * LETTER) / 2
    expect(painted).toEqual([
      ['$ ', middle - 2 * LETTER, SIGN, 'left'],
      ['ls', middle, TEXT, 'left'],
      ['rye', middle - 1.5 * LETTER, SOFT, 'left'],
    ])
  })

  it('paints a label without inks a whole line at a time in its one colour, as before', () => {
    const painted = recordingCanvas()
    rasteriseLabel(label('middle', false))
    const middle = PAD + (4 * LETTER) / 2
    expect(painted).toEqual([
      ['$ ls', middle, TEXT, 'center'],
      ['rye', middle, TEXT, 'center'],
    ])
  })
})
