import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { difference } from '../../scripts/themes/slate-measure.mjs'
import { FREEHAND_ART } from '../art/freehandArt'
import { parseArtwork } from '../art/parse'
import { CLASSIC_THEME, packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { wearsPictureOf } from '../art/wears'
import { CLAUDE_PLATFORM_DRAWN, NAMED_SERVICES } from '../testing/namedServices'
import { contrast, mix, resolveTextColor } from './colors'
import { conceptById, conceptLook, createDocument, createNode, SHIPPED_PACKS } from './defaults'
import { resolveNodeFactory } from './factory'

/**
 * The named services that have a shape of their own (../testing/namedServices.ts): each stands in the pack of the
 * general shape that it is most like, right behind it, and does in a run what that shape does. Each is our own
 * drawing: its outline in a colour of its own with a sign of what the service does.
 */
const DRAWING = createDocument()
const aNew = (id: string) => createNode({ concept: id, layerId: DRAWING.layers[0].id })
const runOf = (id: string) => resolveNodeFactory(DRAWING, aNew(id))
const packOf = (id: string) => SHIPPED_PACKS.find((pack) => pack.shapes.some((shape) => shape.id === id))
const SETS = shapeThemes().filter((theme) => theme.id !== CLASSIC_THEME)
/** The sets whose pictures are the Pictograms drawn again by the pen, each fill made pale: such a set has no line in the table, its files are held in src/art/handDrawn.test.ts. */
const DRAWN_AGAIN: readonly string[] = ['hand-drawn']
/** Words of a picture's file with their colour turned to the own colour of a shape. */
const inColourOf = (id: string, words: string) => words.replace(/#[0-9a-f]{6}/, `${conceptById(id)?.style?.fill}`)
/** The file of Claude Code as the table turns it: its words to the own colour of Claude Platform, the frame's words to the own colour of Claude Code. */
const turned = (code: string, { turns, frame }: (typeof CLAUDE_PLATFORM_DRAWN)[number]) => {
  const own = code.replaceAll(turns, inColourOf('claude-platform', turns))
  if (!frame) return own
  return own.split('\n').map((line) => (line.includes(frame.part) ? line.replace(frame.turns, inColourOf('claude-code', frame.turns)) : line)).join('\n')
}

describe('a named service that has a shape of its own', () => {
  it('Claude Platform is, in each icon set, that set\'s own picture of Claude Code in other colours: the two belong together and are told apart', () => {
    const fileOf = (set: string, id: string) => readFileSync(new URL(`../../builtin/${set}/iconSet/${id}.svg`, import.meta.url), 'utf8')
    for (const drawn of CLAUDE_PLATFORM_DRAWN) {
      const { set } = drawn
      const file = fileOf(set, 'claude-platform')
      expect(file, set).toBe(turned(fileOf(set, 'claude-code'), drawn))
      expect(file, set).not.toBe(fileOf(set, 'claude-code'))
      expect(packArtwork(`${set}/claude-platform`), set).toEqual(parseArtwork(file).artwork)
    }
    expect(conceptById('claude-platform')?.glyph).toBe(signs['claude-code'].glyph)
    expect([...CLAUDE_PLATFORM_DRAWN.map(({ set }) => set), ...DRAWN_AGAIN].sort()).toEqual(SETS.map((set) => set.id).sort())
  })

  it('a part that turns never takes the colour of the body: in the picture of Claude Platform every turned part but the body itself stands 1.3 to 1 or more apart from the body, or is another colour to the eye', () => {
    for (const { set } of CLAUDE_PLATFORM_DRAWN) {
      const [code, platform] = ['claude-code', 'claude-platform'].map((id) => packArtwork(`${set}/${id}`)!)
      const parts = platform.elements.filter((part, at) => part.role !== 'body' && part.fill !== code.elements[at].fill)
      for (const part of parts) expect(Math.max(contrast(part.fill!, platform.bodyFill) / 1.3, difference(part.fill!, platform.bodyFill) / 20), set).toBeGreaterThanOrEqual(1)
    }
  })

  it.each(NAMED_SERVICES)('$name is found under its own name in the pack of $like, right behind the shape that it is most like, and is not the first shape of the pack', ({ id, name, like, after = like }) => {
    expect(conceptById(id)?.name).toBe(name)
    const shapes = packOf(id)?.shapes.map((shape) => shape.id) ?? []
    expect(packOf(id)).toBe(packOf(like))
    expect(shapes[shapes.indexOf(after) + 1]).toBe(id)
    expect(shapes[0]).not.toBe(id)
  })

  it.each(NAMED_SERVICES)('a new $name does in a run exactly what a new shape of $like does', ({ id, like }) => {
    expect(runOf(id)).toEqual(runOf(like))
  })

  it.each(NAMED_SERVICES)('in Classic shapes the name on a new $name stands out from its colour by 4.5 to 1 or more', ({ id }) => {
    const shape = createNode({ concept: id, kind: conceptById(id)?.kind, layerId: DRAWING.layers[0].id })
    expect(contrast(resolveTextColor(shape, DRAWING.settings.background), shape.style.fill)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(NAMED_SERVICES)('$name is drawn in every icon set as a tile of its own that holds its own colour, and never as the picture of another shape; in Classic shapes it is its outline', ({ id }) => {
    const fill = conceptById(id)?.style?.fill
    for (const set of SETS) {
      expect(conceptLook(conceptById(id)!, set.id), set.id).toMatchObject({ kind: 'art', art: `${set.id}/${id}` })
      // A set that is drawn again by the pen holds the colour pale where it has a file of its own for the shape.
      const colours = DRAWN_AGAIN.includes(set.id) ? [fill, mix(fill!, '#ffffff', FREEHAND_ART.pale)] : [fill]
      const picture = JSON.stringify(packArtwork(`${set.id}/${id}`))
      expect(colours.filter((colour) => picture.includes(colour!)), set.id).toHaveLength(1)
      expect(packArtwork(`${set.id}/${id}`), set.id).not.toEqual(packArtwork(`${set.id}/${wearsPictureOf(id)}`))
    }

    expect(conceptLook(conceptById(id)!, CLASSIC_THEME)).toMatchObject({ kind: conceptById(id)?.kind, style: { fill } })
  })
})
