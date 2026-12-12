import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { wearsPictureOf } from '../art/wears'
import { NAMED_SERVICES } from '../testing/namedServices'
import { contrast, resolveTextColor } from './colors'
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

describe('a named service that has a shape of its own', () => {
  it('Claude Platform is drawn in every icon set as Icon tiles draws Claude Code, the screen in its own colour: the two belong together and are told apart', () => {
    const screenOf = (id: string) => readFileSync(new URL(`../../builtin/tiles/iconSet/${id}.svg`, import.meta.url), 'utf8')
    expect(screenOf('claude-platform')).toBe(screenOf('claude-code').replace('fill="#0d1626"', `fill="${conceptById('claude-platform')?.style?.fill}"`))
    expect(conceptById('claude-platform')?.glyph).toBe(signs['claude-code'].glyph)
    for (const set of SETS) expect(packArtwork(`${set.id}/claude-platform`), set.id).toEqual(packArtwork('tiles/claude-platform'))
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
      expect(JSON.stringify(packArtwork(`${set.id}/${id}`)), set.id).toContain(fill)
      expect(packArtwork(`${set.id}/${id}`), set.id).not.toEqual(packArtwork(`${set.id}/${wearsPictureOf(id)}`))
    }

    expect(conceptLook(conceptById(id)!, CLASSIC_THEME)).toMatchObject({ kind: conceptById(id)?.kind, style: { fill } })
  })
})
