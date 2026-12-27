import { describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME, flattenElement, packArtwork, parseArtwork, shapeThemes } from '../../art'
import type { ArtElement, Artwork } from '../../art'
import { officialSetOf, officialText } from '../../art/official/loader'
import { conceptById, conceptLook } from '../../model/defaults'
import { roomFor } from '../../testing/time'
import { awsRowArt } from './awsRowArt'
import { KEEPS_THE_CHIP, markRowPicture, PRODUCTS_WITH_A_MARK, productRowArt, ROW_PICTURE } from './productRowArt'

/**
 * Which rows of the list of commands show the drawing that recalls a product's logo in place of a colour chip,
 * and what that drawing is: the rule alone. That the list draws it is held where the list is drawn
 * (AwsRowSign.test.tsx) and in the running app (e2e/product-row-art.spec.ts).
 */

/** How often the art module was asked to write forms as markup: once for each picture that is made. */
const makings = vi.hoisted(() => ({ count: 0 }))

vi.mock('../../art', async (importOriginal) => {
  const art = await importOriginal<typeof import('../../art')>()
  const counted: typeof art.artElementsMarkup = (...asked) => {
    makings.count += 1
    return art.artElementsMarkup(...asked)
  }
  return { ...art, artElementsMarkup: counted }
})

const ICON_TILES = 'tiles'

/** The longer side of the mark in the row's picture, in px, as the picture itself says it: the rest is ground. */
const MARK_ON_ROW = 12

const marksOf = (artwork: Artwork): ArtElement[] => artwork.elements.filter((element) => element.role === 'mark')
const tileOf = (id: string): Artwork => packArtwork(`${ICON_TILES}/${id}`) as Artwork
const formsIn = (markup: string): number => markup.split('<').length - 1

/** The box that forms paint, worked out apart from the file that is held: every point, grown by half the line of its form. */
function paintedBox(forms: readonly ArtElement[]): { left: number; top: number; right: number; bottom: number } {
  const reached = forms.flatMap((form) => {
    const reach = form.stroke === null ? 0 : form.strokeWidth / 2
    return flattenElement(form.tag, form.geometry).flatMap((ring) => ring.points.map((point) => ({ ...point, reach })))
  })
  return {
    left: Math.min(...reached.map((point) => point.x - point.reach)),
    top: Math.min(...reached.map((point) => point.y - point.reach)),
    right: Math.max(...reached.map((point) => point.x + point.reach)),
    bottom: Math.max(...reached.map((point) => point.y + point.reach)),
  }
}

/** A made-up tile of 96 units on a dark blue body, with what is drawn on it. */
const BODY = '#123a6b'
const picture = (onIt: string): Artwork =>
  parseArtwork(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="0" y="0" width="96" height="96" fill="${BODY}" data-role="body"/>${onIt}</svg>`).artwork as Artwork

/** A level line as the mark: with its line it is `length + width` units long, so one unit is 12 / (length + width) px on the row. */
const levelLine = (length: number, width: number, ink = '#ffffff'): Artwork =>
  picture(`<path d="M10 48H${10 + length}" fill="none" stroke="${ink}" stroke-width="${width}" data-role="mark"/>`)

describe('the table of the products whose tile recalls a logo', () => {
  it('names shapes of the catalogue whose picture in Icon tiles says its mark, each once', () => {
    expect(new Set(PRODUCTS_WITH_A_MARK).size).toBe(PRODUCTS_WITH_A_MARK.length)
    for (const id of PRODUCTS_WITH_A_MARK) {
      expect(conceptById(id), id).toBeDefined()
      expect(marksOf(tileOf(id)).length, id).toBeGreaterThan(0)
    }
  })

  it('keeps the chip only for products that it names, each with its reason', () => {
    for (const [id, why] of Object.entries(KEEPS_THE_CHIP)) {
      expect(PRODUCTS_WITH_A_MARK, id).toContain(id)
      expect(why.trim().length, id).toBeGreaterThan(0)
      expect(productRowArt(id, ICON_TILES), id).toBeNull()
    }
  })

  it('in Icon tiles every product is drawn or is named among those that keep the chip', () => {
    for (const id of PRODUCTS_WITH_A_MARK) {
      expect(productRowArt(id, ICON_TILES) !== null || Object.hasOwn(KEEPS_THE_CHIP, id), id).toBe(true)
    }
  })
})

describe('whether a mark reads on a row', () => {
  it('a line of exactly one pixel is drawn', () => {
    // 4 units of 12 / (44 + 4) px each.
    expect(markRowPicture(levelLine(44, 4))).not.toBeNull()
  })

  it('a line of 0.98 px keeps the chip', () => {
    // 4.9 units of 12 / (55.1 + 4.9) px each.
    expect(markRowPicture(levelLine(55.1, 4.9))).toBeNull()
  })

  it('a filled mark has no line and is drawn', () => {
    expect(markRowPicture(picture('<rect x="30" y="40" width="36" height="16" fill="#ffffff" data-role="mark"/>'))).not.toBeNull()
  })

  it('an ink too like the body keeps the chip, as a line and as a fill', () => {
    const LIKE_THE_BODY = '#1d4f8f'
    expect(markRowPicture(levelLine(44, 4, LIKE_THE_BODY))).toBeNull()
    expect(markRowPicture(picture(`<rect x="30" y="40" width="36" height="16" fill="${LIKE_THE_BODY}" data-role="mark"/>`))).toBeNull()
  })

  it('a picture that says no mark has none', () => {
    expect(markRowPicture(picture('<path d="M10 48H54" fill="none" stroke="#ffffff" stroke-width="4"/>'))).toBeNull()
  })

  it('a mark that draws no point has none, and nothing throws', () => {
    const whole = levelLine(44, 4)
    const pointless: Artwork = { ...whole, elements: whole.elements.map((element) => (element.role === 'mark' ? { ...element, geometry: { d: '' } } : element)) }
    expect(markRowPicture(pointless)).toBeNull()
    const onePoint: Artwork = { ...whole, elements: whole.elements.map((element) => (element.role === 'mark' ? { ...element, stroke: null, fill: '#ffffff', geometry: { d: 'M10 48Z' } } : element)) }
    expect(markRowPicture(onePoint)).toBeNull()
  })

  it('an id that is no concept, a shape that is no product and no id at all have none', () => {
    expect(productRowArt('no-such-concept', ICON_TILES)).toBeNull()
    expect(productRowArt('reviewer-agent', ICON_TILES)).toBeNull()
    expect(productRowArt(undefined, ICON_TILES)).toBeNull()
    expect(productRowArt(PRODUCTS_WITH_A_MARK[0], 'no-such-icon-set')).toBeNull()
  })
})

describe('the picture of a product on a row', () => {
  const drawn = PRODUCTS_WITH_A_MARK.flatMap((id) => {
    const row = productRowArt(id, ICON_TILES)
    return row === null ? [] : [{ id, row }]
  })

  it('shows a square about the middle of its mark, the mark 12 of its 16 px on the longer side', () => {
    expect(drawn.length).toBeGreaterThan(0)
    for (const { id, row } of drawn) {
      expect(row, id).toBe(markRowPicture(tileOf(id)))
      const box = paintedBox(marksOf(tileOf(id)))
      const { left, top, side } = row.square
      expect(left + side / 2, id).toBeCloseTo((box.left + box.right) / 2, 6)
      expect(top + side / 2, id).toBeCloseTo((box.top + box.bottom) / 2, 6)
      expect((side * MARK_ON_ROW) / ROW_PICTURE, id).toBeCloseTo(Math.max(box.right - box.left, box.bottom - box.top), 6)
    }
  })

  it('holds every form of the mark and no other form of the tile, on the colour of the body', () => {
    for (const { id, row } of drawn) {
      expect(formsIn(row.markup), id).toBe(marksOf(tileOf(id)).length)
      expect(formsIn(row.markup), id).toBeLessThan(tileOf(id).elements.length)
      expect(row.ground, id).toBe(tileOf(id).bodyFill)
    }
  })

  it('a made-up mark stands in the middle of its square with a sixth of the side as ground at each end', () => {
    // The line runs from 10 to 54 and is 4 wide: its box is 8 to 56 by 46 to 50, 48 on the longer side.
    expect(markRowPicture(levelLine(44, 4))?.square).toEqual({ left: 0, top: 16, side: 64 })
    expect(markRowPicture(levelLine(44, 4))?.ground).toBe(BODY)
  })
})

describe('in which icon sets a row shows the drawing', () => {
  it(
    'only where the picture that a click places holds the forms of the mark as Icon tiles has them; never in Classic shapes',
    () => {
      const sets = shapeThemes()
      expect(sets.length).toBeGreaterThan(2)
      for (const set of sets) {
        for (const id of PRODUCTS_WITH_A_MARK) {
          const row = productRowArt(id, set.id)
          const placed = packArtwork(conceptLook(conceptById(id)!, set.id).art)
          const asIconTiles = placed !== null && JSON.stringify(marksOf(placed).map((form) => [form.tag, form.geometry])) === JSON.stringify(marksOf(tileOf(id)).map((form) => [form.tag, form.geometry]))
          if (!asIconTiles || set.id === CLASSIC_THEME) expect(row, `${id} in ${set.id}`).toBeNull()
          if (row !== null) expect(row.ground, `${id} in ${set.id}`).toBe(placed?.bodyFill)
        }
      }
      // A picture of AWS that comes later is still its square alone: no set of pictures was sent for.
      expect(officialSetOf('aws-braket')).toBe('rest')
      expect(officialText('aws-braket')).not.toContain('<path')
    },
    // Measured: 2 s for every set and every product.
    roomFor(8),
  )

  it('a shape that wears a picture of AWS is left to the rule of that picture', () => {
    expect(awsRowArt('aws-context', ICON_TILES)).not.toBeNull()
    expect(productRowArt('aws-context', ICON_TILES)).toBeNull()
    expect(productRowArt('bedrock', ICON_TILES)).toBeNull()
  })

  it.each(['slack', 'clickhouse', 'iceberg-table'])(
    '%s: in Icon tiles the row shows the mark of its tile alone on the body of the tile, 12 of its 16 px on the longer side; in every other icon set it keeps the chip',
    (id) => {
      const tile = tileOf(id)
      const row = productRowArt(id, ICON_TILES)
      expect(row).not.toBeNull()
      expect(row?.ground).toBe(tile.bodyFill)
      expect(formsIn(row?.markup ?? '')).toBe(marksOf(tile).length)
      expect(formsIn(row?.markup ?? '')).toBeLessThan(tile.elements.length)
      const box = paintedBox(marksOf(tile))
      expect(((row?.square.side ?? 0) * MARK_ON_ROW) / ROW_PICTURE).toBeCloseTo(Math.max(box.right - box.left, box.bottom - box.top), 6)
      const others = shapeThemes().filter((set) => set.id !== ICON_TILES)
      expect(others.map((set) => set.id)).toContain(CLASSIC_THEME)
      expect(others.length).toBeGreaterThan(1)
      for (const set of others) expect(productRowArt(id, set.id), set.id).toBeNull()
    },
    roomFor(8),
  )
})

describe('a picture is made once', () => {
  it('a made-up picture asked a thousand times is written once and is the same picture each time', () => {
    const own = levelLine(44, 4)
    const before = makings.count
    const first = markRowPicture(own)
    for (let time = 0; time < 1000; time += 1) expect(markRowPicture(own)).toBe(first)
    expect(makings.count - before).toBe(1)
  })

  it('a product asked a thousand times is written no more than once', () => {
    const id = PRODUCTS_WITH_A_MARK.find((product) => productRowArt(product, ICON_TILES) !== null)
    expect(id).toBeDefined()
    const first = productRowArt(id, ICON_TILES)
    const before = makings.count
    for (let time = 0; time < 1000; time += 1) expect(productRowArt(id, ICON_TILES)).toBe(first)
    expect(makings.count).toBe(before)
  })

  it('a picture with no mark is asked a thousand times and written never', () => {
    const plain = picture('')
    const before = makings.count
    for (let time = 0; time < 1000; time += 1) expect(markRowPicture(plain)).toBeNull()
    expect(makings.count).toBe(before)
  })
})
