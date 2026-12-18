import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { freehandRing, freehandStroke } from '../freehand/outline'
import { artworkParts } from '../geometry/shapes3d'
import { READS } from '../look/palette'
import { contrast } from '../model/colors'
import { BACKGROUNDS, createDocument, createNode } from '../model/defaults'
import { applyShapeTheme } from '../model/themes'
import { SET_RULES } from './check'
import { FREEHAND_ART, freehandArtwork } from './freehandArt'
import type { ArtPen } from './freehandArt'
import { paintedArtwork } from './painted'
import { parseArtwork, serializeArtwork } from './parse'
import type { Artwork } from './parse'
import { CLASSIC_THEME, shapeThemes } from './registry'

/*
 * The icon set Hand-drawn is what scripts/themes/hand-drawn.mjs makes of the Pictograms with the app's pen:
 * no file of builtin/hand-drawn/iconSet is typed or turned by hand.
 */

const BUILTIN = fileURLToPath(new URL('../../builtin', import.meta.url))
const SET = 'hand-drawn'
const PEN: ArtPen = { ring: freehandRing, stroke: freehandStroke }

const idsOf = (set: string): string[] => readdirSync(resolve(BUILTIN, set, 'iconSet')).filter((file) => file.endsWith('.svg')).map((file) => file.slice(0, -4)).sort()
const textOf = (set: string, id: string): string => readFileSync(resolve(BUILTIN, set, 'iconSet', `${id}.svg`), 'utf8')
const pictureOf = (set: string, id: string): Artwork => {
  const read = parseArtwork(textOf(set, id))
  expect(read.problems, `${set}/${id}`).toEqual([])
  return read.artwork!
}

/** A Pictogram by hand as a file holds it, with the second pass over its body or without. */
function byHand(id: string, second: boolean): string {
  const picture = freehandArtwork(pictureOf('pictograms', id), id, PEN, second)
  expect(picture, id).not.toBeNull()
  const text = serializeArtwork(picture!)
  return text.endsWith('\n') ? text : `${text}\n`
}

/** The triangles that a picture stands on the stage with. */
function triangles(art: Artwork): number {
  const parts = artworkParts(art, { width: art.width, depth: art.depth, height: art.height ?? 10 })
  return [parts.solid, parts.ink, parts.glass].reduce((all, geometry) => all + (geometry ? (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3 : 0), 0)
}

describe('the icon set Hand-drawn', () => {
  const ids = idsOf(SET)

  it('holds a picture for every Pictogram and no other', () => {
    expect(ids).toEqual(idsOf('pictograms'))
    expect(ids.length).toBeGreaterThanOrEqual(196)
  })

  it('holds what the pen makes of a Pictogram, seeded by the id of its concept: five files, to the letter', () => {
    for (const id of ['always-on-agent', 'database', 'queue', 'developer', 'event-stream']) {
      const file = textOf(SET, id)
      // The script gives up the second pass where a picture or the set would grow too long: a file is one of the two.
      expect([byHand(id, true), byHand(id, false)], id).toContain(file)
    }
    // The longest: with two passes it would be longer than a picture of a set may be.
    expect(byHand('agent-session', true).length).toBeGreaterThan(SET_RULES.picture)
    expect(textOf(SET, 'agent-session')).toBe(byHand('agent-session', false))
  })

  it('draws a shape that wears another\'s picture in other colours from its own Pictogram: the two are told apart by their fills', () => {
    for (const id of ['claude-code', 'claude-platform']) expect([byHand(id, true), byHand(id, false)], id).toContain(textOf(SET, id))
    const fills = (id: string): string[] => pictureOf(SET, id).elements.flatMap((element) => (element.fill ? [element.fill] : []))
    expect(fills('claude-platform')).not.toEqual(fills('claude-code'))
    expect(fills('claude-platform')).toHaveLength(fills('claude-code').length)
  })

  it('draws every line in the one ink, which stands 4.5 to 1 or more on every pale fill', () => {
    const fills = new Set<string>()
    for (const id of ids) {
      for (const element of pictureOf(SET, id).elements) {
        if (element.stroke) expect(element.stroke, id).toBe(FREEHAND_ART.ink)
        if (element.fill) fills.add(element.fill)
      }
    }
    expect(fills.size).toBeGreaterThan(20)
    const weakest = [...fills].map((fill) => ({ fill, stands: contrast(FREEHAND_ART.ink, fill) })).sort((a, b) => a.stands - b.stands)[0]!
    expect(weakest.stands, weakest.fill).toBeGreaterThanOrEqual(4.5)
  })

  it('draws on each of the app\'s canvases an outline that reads there, and leaves the lines on its fills in the one ink', () => {
    let outer = 0
    for (const { color } of BACKGROUNDS) {
      for (const id of ids) {
        const asWritten = pictureOf(SET, id)
        const painted = paintedArtwork(createNode({ kind: 'art', artSvg: textOf(SET, id), layerId: 'l' }), color)!
        if (asWritten.elements.some((e) => e.role === 'body' && e.stroke)) expect(painted.elements.some((e) => e.line === 'canvas'), id).toBe(true)
        painted.elements.forEach((element, at) => {
          if (!element.stroke) return
          if (element.line !== 'canvas') return expect(element.stroke, `${id} on ${color}`).toBe(asWritten.elements[at].stroke)
          outer++
          expect(contrast(element.stroke, color), `${id} on ${color}`).toBeGreaterThanOrEqual(READS.line)
        })
      }
    }
    expect(outer).toBeGreaterThan(BACKGROUNDS.length * ids.length)
  })

  it('stands in 3D with at most four times the triangles of the Pictograms', () => {
    let drawn = 0
    let source = 0
    for (const id of ids) {
      drawn += triangles(pictureOf(SET, id))
      source += triangles(pictureOf('pictograms', id))
    }
    expect(source).toBeGreaterThan(0)
    expect(drawn / source, `${drawn} triangles against ${source}`).toBeLessThanOrEqual(4)
    expect(drawn / source).toBeGreaterThan(1)
  })

  it('gives back the shapes of before after a switch to it and back, from every set of the app', () => {
    const sets = shapeThemes().map((theme) => theme.id)
    expect(sets).toContain(SET)
    expect(sets).toContain(CLASSIC_THEME)
    for (const from of sets) {
      const doc = createDocument('Sets')
      doc.settings.shapeTheme = from
      const layer = doc.layers[0]!.id
      for (const [at, concept] of ['always-on-agent', 'database', 'queue', 'developer', 'slack', 'agent-session'].entries()) {
        doc.nodes[concept] = createNode({ id: concept, layerId: layer, theme: from, concept, x: at * 200, z: 40 })
      }
      doc.nodes.box = createNode({ id: 'box', layerId: layer, theme: from, kind: 'roundedBox', label: 'Plain' })
      const there = applyShapeTheme(doc, SET)
      if (from !== SET) expect(there.nodes['always-on-agent'], from).toMatchObject({ kind: 'art', art: `${SET}/always-on-agent` })
      expect(there.nodes.box, from).toBe(doc.nodes.box)
      const back = applyShapeTheme(there, from)
      expect(back.nodes, from).toEqual(doc.nodes)
      expect(back.settings, from).toEqual(doc.settings)
    }
  })
})
