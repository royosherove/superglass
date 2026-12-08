import { LinearMipmapLinearFilter } from 'three'
import type { Badge } from '../../factory'
import type { KindSign, OutcomeSign } from '../../factory/words/lineSigns'
import { inkFor } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { Color } from '../../model/types'
import { tintOn } from '../edges/tint'
import { strokeGlyph } from './itemMeshes'
import { beginPaint, createPlate, plateFont } from './plate'
import type { Plate } from './plate'
import { blockLayout, DRAWING_SHARE, DRAWING_STROKE, RING_LINE, RING_PAPER, SIGN_SMALL, signBox, TILE_CORNER_SHARE, TILE_FRAME } from './signRules'
import type { BlockLayout } from './signRules'
import { TAG_FONT, TAG_GAP, TAG_HEIGHT, TAG_PAD, TAG_WIDEST, TAGS_MOST, tagsWidth } from './tagRules'

/**
 * What is painted for the signs of a connector (src/factory/words/lineSigns.ts; their sizes are `signRules.ts`):
 * a ring with the outcome's drawing inside, on a disc of the canvas colour; the tile of a kind of work, framed,
 * under the words that name it; and the words of a tag, which are those words' painter too. Everything is
 * measured in pixels of the stage, as large as it is at 100 per cent and nearer: zoomed out a painting is drawn
 * smaller, with the drawing (`lineScale` of signRules.ts), and a sign too small to tell its drawing is a plain
 * dot in its colour (`drawDot`).
 *
 * A sign is told by its drawing, never by its colour alone; an outcome's colour is the tone's, deepened on a
 * light canvas as the colour of a lens on a connector is, a tile's is its kind's own.
 */

const TAU = Math.PI * 2
/** The grid a drawing is made on (src/glyphs). */
const GRID = 24

/**
 * The colour a tone is drawn in on a canvas of this colour, for a sign and for the words of a tag: the tone's own on
 * a dark canvas, deepened on a light one; a plain one is in the drawing's ink.
 */
export function toneInk(tone: Tone, background: Color): Color {
  return tone === 'plain' ? inkFor(background) : tintOn(TONE_COLORS[tone], background)
}

/**
 * Draws a sign with its middle on (cx, cy), in the units the context is set to: a ring `size` across with the
 * drawing inside, on a solid disc of the colour it stands on, a little wider than the ring, so that it stands
 * off whatever it lies on. The legend paints its samples with this, so that they are the signs the stage draws.
 */
export function drawRing(context: CanvasRenderingContext2D, cx: number, cy: number, size: number, sign: OutcomeSign, background: Color): void {
  const radius = size / 2
  const drawing = size * DRAWING_SHARE
  context.save()
  context.fillStyle = background
  context.beginPath()
  context.arc(cx, cy, radius + RING_PAPER, 0, TAU)
  context.fill()
  context.strokeStyle = toneInk(sign.tone, background)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.lineWidth = RING_LINE
  context.beginPath()
  context.arc(cx, cy, radius - RING_LINE / 2, 0, TAU)
  context.stroke()
  context.translate(cx - drawing / 2, cy - drawing / 2)
  context.scale(drawing / GRID, drawing / GRID)
  context.lineWidth = DRAWING_STROKE
  strokeGlyph(context, sign.glyph)
  context.restore()
}

/**
 * Draws the plain dot a sign is where its drawing would tell nothing, its middle on (cx, cy): a disc `size`
 * across in the sign's colour, on the paper a ring stands on.
 */
export function drawDot(context: CanvasRenderingContext2D, cx: number, cy: number, size: number, colour: Color, background: Color): void {
  context.save()
  context.fillStyle = background
  context.beginPath()
  context.arc(cx, cy, size / 2 + RING_PAPER, 0, TAU)
  context.fill()
  context.fillStyle = colour
  context.beginPath()
  context.arc(cx, cy, size / 2, 0, TAU)
  context.fill()
  context.restore()
}

/** The words of a tag as they are printed: fitted to one line, and how wide their letters are drawn. */
interface TagWords {
  words: string
  width: number
}

/**
 * The words of a tag as they are printed, measured on this context in the tags' font: on one line, and no
 * wider than a tag may be. The words over a kind's tile are a tag's words: one painter for both.
 */
function tagWords(context: CanvasRenderingContext2D, text: string): TagWords {
  context.font = plateFont(600, TAG_FONT)
  let words = text.replace(/\s+/g, ' ').trim()
  if (context.measureText(words).width > TAG_WIDEST) {
    while (words.length > 1 && context.measureText(`${words}…`).width > TAG_WIDEST) words = words.slice(0, -1)
    words = `${words.trimEnd()}…`
  }
  return { words, width: Math.ceil(context.measureText(words).width) }
}

/** Paints one tag with the top left corner of its wash on (x, y): its words in `color` on a wash of the canvas colour that reaches `TAG_PAD` either side of them. */
function paintTag(context: CanvasRenderingContext2D, tag: TagWords, color: Color, background: Color, x: number, y: number): void {
  context.font = plateFont(600, TAG_FONT)
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  // The wash is the background's own colour, solid and square. A plate's canvas goes to the graphics card
  // with its colours multiplied by their alpha and is read back in linear light, so a see-through wash, and
  // the smoothed rim of a rounded one, come out darker than they were painted: a grey box on a light diagram.
  context.fillStyle = background
  context.fillRect(x, y, tag.width + TAG_PAD * 2, TAG_HEIGHT)
  context.fillStyle = color
  // By the height of a capital letter: every tag stands on one line, whatever its own letters reach to.
  context.fillText(tag.words, x + TAG_PAD, y + (TAG_HEIGHT + context.measureText('H').actualBoundingBoxAscent) / 2)
}

/** The tags of one connector that are printed, the first `TAGS_MOST` of them in their order, each with its words as they are printed: measured on the plate's own canvas, at the size the words are painted. Null with nothing to measure on. */
function printedTags(plate: Plate, tags: readonly Badge[]): Array<{ words: TagWords; tone: Tone }> | null {
  const measure = plate.canvas.getContext('2d')
  if (!measure) return null
  measure.setTransform(1, 0, 0, 1, 0, 0)
  const shown: Array<{ words: TagWords; tone: Tone }> = []
  for (let i = 0; i < Math.min(TAGS_MOST, tags.length); i++) {
    const words = tagWords(measure, tags[i].text)
    if (words.words !== '') shown.push({ words, tone: tags[i].tone })
  }
  return shown
}

/** How wide the tags of one connector are painted together, in pixels of the stage: 0 with nothing to paint or nothing to measure on. */
export function tagsWide(plate: Plate, tags: readonly Badge[]): number {
  return tagsWidth((printedTags(plate, tags) ?? []).map((tag) => tag.words.width))
}

/**
 * Paints the tags of one connector, the first `TAGS_MOST` of them in their order; the plate is then as large
 * as they are together, in pixels of the stage. False when there is nothing to paint or nothing to paint on.
 */
export function paintTags(plate: Plate, tags: readonly Badge[], background: Color, resolution: number): boolean {
  const count = Math.min(TAGS_MOST, tags.length)
  let key = `tags|${background}|${resolution}`
  for (let i = 0; i < count; i++) key += `|${tags[i].tone}:${tags[i].text}`
  if (plate.painted === key) return true
  const shown = printedTags(plate, tags)
  if (!shown || shown.length === 0) return false
  const context = beginPaint(
    plate,
    tagsWidth(shown.map((tag) => tag.words.width)),
    TAG_HEIGHT,
    resolution,
  )
  if (!context) return false
  plate.painted = key
  let x = 0
  for (const tag of shown) {
    // Plain words are in the diagram's ink; an outcome is in its tone's colour, as its sign is.
    paintTag(context, tag.words, toneInk(tag.tone, background), background, x, 0)
    x += tag.words.width + TAG_PAD * 2 + TAG_GAP
  }
  return true
}

/**
 * Draws the tile of a kind of work with its top left corner on (x, y), in the units the context is set to: a
 * rounded square `size` across in the kind's colour, the kind's drawing inside in the ink that reads on that
 * colour, a frame in the drawing's ink, and a little paper of the colour it stands on all round. By its frame
 * a tile reads on a canvas of its own colour and is told from a piece of work, which wears none.
 */
export function drawTile(context: CanvasRenderingContext2D, x: number, y: number, size: number, kind: Pick<KindSign, 'glyph' | 'color'>, background: Color): void {
  const corner = size * TILE_CORNER_SHARE
  const drawing = size * DRAWING_SHARE
  context.save()
  context.fillStyle = background
  context.beginPath()
  context.roundRect(x - RING_PAPER, y - RING_PAPER, size + RING_PAPER * 2, size + RING_PAPER * 2, corner + RING_PAPER)
  context.fill()
  context.fillStyle = kind.color
  context.beginPath()
  context.roundRect(x, y, size, size, corner)
  context.fill()
  // The frame lies inside the tile's edge: the tile is `size` across with it.
  context.strokeStyle = inkFor(background)
  context.lineWidth = TILE_FRAME
  context.beginPath()
  context.roundRect(x + TILE_FRAME / 2, y + TILE_FRAME / 2, size - TILE_FRAME, size - TILE_FRAME, corner - TILE_FRAME / 2)
  context.stroke()
  context.strokeStyle = inkFor(kind.color)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.translate(x + (size - drawing) / 2, y + (size - drawing) / 2)
  context.scale(drawing / GRID, drawing / GRID)
  context.lineWidth = DRAWING_STROKE
  strokeGlyph(context, kind.glyph)
  context.restore()
}

/**
 * The paintings of the signs in use. A sign's picture is painted once for its drawing, its tone, its size, the
 * canvas colour and the resolution (a kind's block: its words too), and every connector that wears it draws
 * that one texture: three hundred ticks are one painting. A sign that is left smaller (`SIGN_SMALL`) is a
 * painting of its own beside the one of the usual size.
 */
interface SignBook {
  /**
   * Shows the painting of this sign on a plate, painting it first when nobody wears it yet: the plate draws the
   * painting's texture at the painting's size. False when the browser has no context to paint on.
   */
  wear: (plate: Plate, sign: OutcomeSign, size: number, background: Color, resolution: number) => boolean
  /** Shows the plain dot of this colour on a plate likewise: what a sign is where it is too small to tell its drawing. */
  wearDot: (plate: Plate, colour: Color, size: number, background: Color, resolution: number) => boolean
  /**
   * Shows the block of this kind of work on a plate likewise: its words over its tile, or with `alone` the tile
   * by itself. Answers how the block is laid out; null when the browser has no context to paint on.
   */
  wearKind: (plate: Plate, sign: KindSign, alone: boolean, size: number, background: Color, resolution: number) => BlockLayout | null
  /** Lets every painting go: at the end, and when what a canvas holds may be gone with the graphics. They are painted again when next worn. */
  empty: () => void
}

/** Paints the block of a kind of work on a plate of its own, its top left corner on the plate's: answers how it is laid out; null with no context to paint on. */
function paintBlock(painting: Plate, sign: KindSign, alone: boolean, size: number, background: Color, resolution: number): BlockLayout | null {
  // Measured on the painting's own canvas, at the size the words are painted.
  const measure = alone ? null : painting.canvas.getContext('2d')
  if (!alone && !measure) return null
  measure?.setTransform(1, 0, 0, 1, 0, 0)
  const words = measure ? tagWords(measure, sign.words) : null
  const layout = blockLayout(size, words ? words.width : null)
  const context = beginPaint(painting, layout.width, layout.height, resolution)
  if (!context) return null
  // Plain words, in the diagram's ink, as a tag that names a kind has them; the wash is as wide as the layout has it.
  if (words && layout.words) paintTag(context, { words: words.words, width: layout.words.width - TAG_PAD * 2 }, inkFor(background), background, layout.words.x, layout.words.y)
  drawTile(context, layout.tile.x, layout.tile.y, size, sign, background)
  return layout
}

/** Lets what is painted on a plate be drawn smaller than it was painted and stay whole: the graphics card keeps it at every half size. Drawn as large as it was painted it is the painting itself. */
export function shrinksWell(plate: Plate): void {
  plate.texture.generateMipmaps = true
  plate.texture.minFilter = LinearMipmapLinearFilter
}

/** A painting of the book: a plate that is never shown (only its canvas and its texture are used), and for a kind's block how it is laid out. */
interface Painting {
  plate: Plate
  layout: BlockLayout | null
}

export function createSignBook(): SignBook {
  const paintings = new Map<string, Painting>()
  /** The usual size of a sign, the canvas colour and the resolution the paintings in the book were made for: another one empties it. */
  let madeFor = ''
  /** The size a sign has where it is not left smaller: the last one asked for. */
  let usual = 0
  const empty = (): void => {
    for (const { plate } of paintings.values()) plate.dispose()
    paintings.clear()
  }
  /**
   * Shows the painting kept under `key` on a plate, painting it first when nobody wears it yet (`paint` answers
   * false with no context to paint on, else true or how its block is laid out): the plate draws the painting's
   * texture at the painting's size. Null when it could not be painted.
   */
  const show = (plate: Plate, key: string, size: number, background: Color, resolution: number, paint: (painting: Plate) => BlockLayout | boolean): Painting | null => {
    if (size !== SIGN_SMALL) usual = size
    const asked = `${usual}|${background}|${resolution}`
    if (asked !== madeFor) {
      empty()
      madeFor = asked
    }
    let kept = paintings.get(`${size}|${key}`)
    if (!kept) {
      const painting = createPlate({ order: 0, depthTest: false })
      shrinksWell(painting)
      const painted = paint(painting)
      if (painted === false) {
        painting.dispose()
        return null
      }
      kept = { plate: painting, layout: painted === true ? null : painted }
      paintings.set(`${size}|${key}`, kept)
    }
    const { uniforms } = plate
    uniforms.map.value = kept.plate.texture
    uniforms.size.value.copy(kept.plate.uniforms.size.value)
    uniforms.uvScale.value.copy(kept.plate.uniforms.uvScale.value)
    return kept
  }
  /** Paints what stands alone in a sign's box, `size` across on its paper: `draw` is handed the box's middle. */
  const inItsBox =
    (size: number, resolution: number, draw: (context: CanvasRenderingContext2D, middle: number) => void) =>
    (painting: Plate): boolean => {
      const side = signBox(size)
      const context = beginPaint(painting, side, side, resolution)
      if (context) draw(context, side / 2)
      return context !== null
    }
  return {
    wear(plate, sign, size, background, resolution) {
      const paintRing = inItsBox(size, resolution, (context, middle) => drawRing(context, middle, middle, size, sign, background))
      return show(plate, `ring|${sign.glyph}|${sign.tone}`, size, background, resolution, paintRing) !== null
    },
    wearDot(plate, colour, size, background, resolution) {
      const paintDot = inItsBox(size, resolution, (context, middle) => drawDot(context, middle, middle, size, colour, background))
      return show(plate, `dot|${colour}`, size, background, resolution, paintDot) !== null
    },
    wearKind(plate, sign, alone, size, background, resolution) {
      const key = alone ? `tile|${sign.glyph}|${sign.color}` : `block|${sign.glyph}|${sign.color}|${sign.words}`
      const shown = show(plate, key, size, background, resolution, (painting) => paintBlock(painting, sign, alone, size, background, resolution) ?? false)
      return shown ? shown.layout : null
    },
    empty,
  }
}
