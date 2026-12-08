import { describe, expect, it, vi } from 'vitest'
import type { CasePage } from '../../factory/case'
import { example, pageOf } from '../../factory/case/testkit'
import type { FlatLabel, FlatRaster } from '../flat/types'
import { imagesDrawn, imagesIn } from '../testing/pdfFile'
import { buildCasePdf } from './pdf'

/** Two words that the page's font does not cover: each goes into the PDF as a picture. */
const WORDS = vi.hoisted(() => ({ one: '東京', other: '大阪' }))

// No canvas stands here: the drawer of a word's picture is stood in for, and hands two pictures that the PDF's library reckons alike.
vi.mock('../flat/raster', async (original) => {
  const { OTHER_WORD_RECKONED_AS_IT, WORD_DRAWN } = await import('../testing/reckonedAlike')
  const picture = (label: FlatLabel): FlatRaster => ({ href: label.text === WORDS.one ? WORD_DRAWN : OTHER_WORD_RECKONED_AS_IT, x: label.x, y: label.y, width: 43, height: 30 })
  return { ...(await original<typeof import('../flat/raster')>()), rasteriseLabel: picture }
})

const page = pageOf(example('review-bottleneck'))
const fileOf = async (of: CasePage): Promise<string> => Buffer.from(await (await buildCasePdf(of, '#ffffff')).arrayBuffer()).toString('latin1')

describe('the business case as a PDF', () => {
  it('holds the pictures of two words that the PDF’s library reckons alike as two images, each drawn in its own place', async () => {
    const pdf = await fileOf({ ...page, about: `From ${WORDS.one} to ${WORDS.other}` })

    const drawn = imagesDrawn(pdf)
    expect({ images: imagesIn(pdf), drawn: drawn.map(({ image }) => image), places: new Set(drawn.map(({ at }) => at)).size }).toEqual({ images: 2, drawn: ['I0', 'I1'], places: 2 })
  })

  it('holds no image where the page’s font covers every word', async () => {
    const pdf = await fileOf(page)

    expect(imagesIn(pdf)).toBe(0)
    expect(imagesDrawn(pdf)).toEqual([])
  })
})
