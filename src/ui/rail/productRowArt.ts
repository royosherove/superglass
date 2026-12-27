import { artElementsMarkup, flattenElement, packArtwork, themeArtId } from '../../art'
import type { ArtElement, Artwork } from '../../art'
import { contrast } from '../../model/colors'
import { conceptById, conceptLook } from '../../model/defaults'
import type { Color } from '../../model/types'

/**
 * The drawing that stands before the title of a row of the list of commands that adds a product: the mark of its
 * tile alone (the drawing of ours that recalls its logo), enlarged, on a square of the colour of the tile's body.
 * The whole tile at the side of a row would draw that mark 5 to 8 px across, where no mark reads.
 */

/** The side of a picture on a row of the list of commands, in px: the room a row keeps before its title. */
export const ROW_PICTURE = 16

/** The longer side of a mark in that picture, in px: the rest is ground round it. */
const MARK_SIDE = 12

/** The least width of a line of a mark on the row, in px. The points of a flattened arc are not exact, so a line a rounding under one pixel counts as one. */
const LEAST_LINE = 0.995

/** The least contrast of an ink of a mark against the ground it stands on. */
const LEAST_CONTRAST = 3

/** The icon set whose tiles bear the marks, by its id (the registry's own name for it is not exported). */
const ICON_TILES = 'tiles'

/**
 * The products whose tile in "Icon tiles" bears a drawing that recalls their logo, by the id of their shape.
 * One more product joins by one line.
 */
export const PRODUCTS_WITH_A_MARK: readonly string[] = [
  'jira',
  'linear',
  'notion',
  'e2b',
  'slack',
  'teams',
  'telegram',
  'whatsapp',
  'claude-code',
  'claude-platform',
  'clickhouse',
  'gemini-cli',
  'chatgpt-desktop',
  'vscode-copilot',
  'delta-table',
  'iceberg-table',
  'grok-bot',
  'meta-muse',
  'cursor',
]

/** The products of that table whose row keeps its chip by name, each with why its mark does not read in 12 px. */
export const KEEPS_THE_CHIP: Readonly<Record<string, string>> = {
  slack: 'a pinwheel of four pills and four dots in one ink: eight small forms in 12 px',
  'iceberg-table': 'an iceberg at its water line: its line is under a pixel wide',
  clickhouse: 'four upright bars and one short bar: five lines side by side in 12 px',
  'claude-code': 'a burst of ten rays: in 12 px the rays run together and cannot be counted',
  'claude-platform': 'the burst of Claude Code on the same body: the two chips differ, the two drawings would not',
}

/** What a row draws for a product. */
export interface RowPicture {
  /** The colour of the square: the body of the tile. */
  ground: Color
  /** The square of the tile that the row shows, in the units of the tile: the mark in its middle, ground round it. */
  square: { left: number; top: number; side: number }
  /** The forms of the mark and nothing else of the tile, as the art module writes parsed artwork. */
  markup: string
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

function marksOf(artwork: Artwork): ArtElement[] {
  return artwork.elements.filter((element) => element.role === 'mark')
}

/** The box that forms paint: the points of their geometry, each grown by half the line of its form; null where they draw no point. */
function paintedBox(forms: readonly ArtElement[]): Box | null {
  const box: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const form of forms) {
    const reach = form.stroke === null ? 0 : form.strokeWidth / 2
    for (const { points } of flattenElement(form.tag, form.geometry)) {
      for (const { x, y } of points) {
        box.left = Math.min(box.left, x - reach)
        box.top = Math.min(box.top, y - reach)
        box.right = Math.max(box.right, x + reach)
        box.bottom = Math.max(box.bottom, y + reach)
      }
    }
  }
  return box.left <= box.right && box.top <= box.bottom ? box : null
}

/** Whether a form reads where one unit of its tile is `px` wide on `ground`: its line a pixel or more, its inks clear of the ground. */
function reads(form: ArtElement, px: number, ground: Color): boolean {
  if (form.stroke !== null && form.strokeWidth * px < LEAST_LINE) return false
  return [form.fill, form.stroke].every((ink) => ink === null || contrast(ink, ground) >= LEAST_CONTRAST)
}

function drawn(artwork: Artwork): RowPicture | null {
  const forms = marksOf(artwork)
  const box = paintedBox(forms)
  if (box === null) return null
  const longer = Math.max(box.right - box.left, box.bottom - box.top)
  if (!(longer > 0) || !forms.every((form) => reads(form, MARK_SIDE / longer, artwork.bodyFill))) return null
  const side = (longer * ROW_PICTURE) / MARK_SIDE
  return {
    ground: artwork.bodyFill,
    square: { left: (box.left + box.right - side) / 2, top: (box.top + box.bottom - side) / 2, side },
    markup: artElementsMarkup({ ...artwork, elements: forms }),
  }
}

/** Each picture as it was made the first time it was asked for: the list asks for the same ones at every typed letter. */
const made = new WeakMap<Artwork, RowPicture | null>()

/**
 * The mark of a picture as a row draws it, or null where it has no mark that reads there: no form that says it
 * is the mark, a mark that draws no point, a line that would be under a pixel wide, an ink too like the body.
 */
export function markRowPicture(artwork: Artwork): RowPicture | null {
  let picture = made.get(artwork)
  if (picture === undefined) made.set(artwork, (picture = drawn(artwork)))
  return picture
}

function sameGeometry(a: ArtElement, b: ArtElement): boolean {
  const names = Object.keys(a.geometry)
  return a.tag === b.tag && names.length === Object.keys(b.geometry).length && names.every((name) => a.geometry[name] === b.geometry[name])
}

/** Whether two pictures hold the same mark: the same geometry, form by form. */
function sameMark(a: Artwork, b: Artwork): boolean {
  const [ours, theirs] = [marksOf(a), marksOf(b)]
  return ours.length === theirs.length && ours.every((form, index) => sameGeometry(form, theirs[index]))
}

/**
 * What the row that adds a shape of a concept draws in an icon set, or null where the row keeps its chip: a
 * shape that is none of the products, a product that keeps the chip by name, "Classic shapes" (the shape placed
 * there is the plain one), and an icon set that draws the product its own way, so that the row never shows a
 * mark that a click does not place. It reads pictures that the page starts with and fetches nothing.
 */
export function productRowArt(conceptId: string | undefined, themeId: string): RowPicture | null {
  if (conceptId === undefined || !PRODUCTS_WITH_A_MARK.includes(conceptId) || Object.hasOwn(KEEPS_THE_CHIP, conceptId)) return null
  const concept = conceptById(conceptId)
  if (!concept) return null
  const placed = packArtwork(conceptLook(concept, themeId).art)
  const tile = packArtwork(themeArtId(ICON_TILES, concept.id))
  return placed && tile && sameMark(placed, tile) ? markRowPicture(placed) : null
}
