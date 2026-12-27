import { describe, expect, it } from 'vitest'
import { drawableConcepts } from '../art/grammar'
import { packArtIds, packArtwork, packPictureId, registerPackPictures, shapeThemes } from '../art/registry'
import { takePack } from '../packs/take'
import type { PackFound } from '../packs/take'
import { CONCEPT_GROUPS, conceptById, conceptLook, createDocument, createNode, KINDS, layCopiedConcepts, SHIPPED_PACKS } from './defaults'
import type { ConceptSpec } from './defaults'
import { outlineWord } from './packFacts'
import { applyShapeTheme, restyleNode } from './themes'
import { parseDocument } from './validate'
import type { ShapeKind } from './types'
import { wordsAreAll } from './wordsAreAll'

/**
 * A picture that a pack of the app brings beside a shape (builtin/<pack>/shapes/<id>.svg): the look of that
 * shape in every icon set and in Classic shapes. Held with a made-up pack and a made-up picture: the pack is
 * taken on the shipped road, and its picture is laid for a shape of the catalogue and taken back.
 */
const PICTURE = '<svg viewBox="0 0 120 80" data-height="12"><rect x="2" y="2" width="116" height="76" fill="#825cf6" data-role="body"/></svg>'
const PACK = 'made-up'
/** A shape of the catalogue that the made-up pack names as its own, and a zone of the catalogue. */
const SHAPE = 'service'
const ZONE = 'c4-boundary'
const ART = `${PACK}/${SHAPE}`
/** A set the app does not have. */
const AWAY = 'x-nowhere'
const LISTS = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph: () => false, plain: true }
const concept = (id: string): ConceptSpec => conceptById(id)!
const everywhere = (): string[] => [...shapeThemes().map((set) => set.id), AWAY]

const found = (picture: string): PackFound => ({
  id: PACK,
  manifest: JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Made-up pack', about: 'One shape with a picture.', release: '1.0.0', brings: { shapes: { contract: 1 } } }),
  shapes: [{ id: SHAPE, text: JSON.stringify({ name: 'Made-up service', hint: 'Does what is made up', group: CONCEPT_GROUPS[0], kind: 'box' }) }],
  pictures: [{ id: SHAPE, text: picture }],
})

/** Runs with the made-up pack's pictures laid, and takes them back. */
function withPack<T>(picture: string, run: (left: string[]) => T): T {
  const taken = takePack(found(picture), 'shipped', LISTS)
  const takeBack = registerPackPictures(taken.id, taken.pictures)
  try {
    return run(taken.left)
  } finally {
    takeBack()
  }
}

describe("a picture of a pack's own beside a shape", () => {
  it('is the look of the shape in every icon set, in a set the app does not have and in Classic shapes: one picture under one id, with its own footprint', () => {
    withPack(PICTURE, (left) => {
      expect(left).toEqual([])
      expect(shapeThemes().map((set) => set.id)).toContain('classic')
      for (const theme of everywhere()) {
        expect(conceptLook(concept(SHAPE), theme), theme).toMatchObject({ kind: 'art', art: ART, size: { width: 120, depth: 80, height: 12 } })
        expect(conceptLook(concept(SHAPE), theme), theme).toEqual(conceptLook(concept(SHAPE), 'classic'))
      }
      expect(packArtwork(ART)).toMatchObject({ width: 120, depth: 80, bodyFill: '#825cf6' })
    })
  })

  it("takes the colour of the picture's body, and the colour that the shape's file says where it says one", () => {
    withPack(PICTURE, () => {
      const { style: _style, ...bare } = concept(SHAPE)
      expect(conceptLook(bare, 'classic').style.fill).toBe('#825cf6')
      expect(conceptLook({ ...bare, style: { fill: '#22aa66' } }, 'classic').style.fill).toBe('#22aa66')
    })
  })

  it('is what a new shape is made with in any set, and the id finds the picture', () => {
    withPack(PICTURE, () => {
      for (const theme of everywhere()) expect(createNode({ id: 'n', layerId: 'l', concept: SHAPE, theme }), theme).toMatchObject({ kind: 'art', art: ART, size: { width: 120, depth: 80 } })
      expect(packPictureId(SHAPE)).toBe(ART)
    })
  })

  it('a file that names the picture opens with it and says nothing, in a drawing of Classic shapes too', () => {
    withPack(PICTURE, () => {
      for (const theme of ['classic', shapeThemes()[0].id]) {
        const drawing = applyShapeTheme(createDocument(), theme)
        const node = createNode({ id: 'n', layerId: drawing.layers[0].id, concept: SHAPE, theme })
        const opened = parseDocument(JSON.parse(JSON.stringify({ ...drawing, nodes: { n: node } })))
        expect(opened.warnings, theme).toEqual([])
        expect(opened.doc.nodes.n, theme).toEqual(node)
      }
    })
  })

  it('a switch of icon set leaves the shape as it is, to Classic shapes and back too', () => {
    withPack(PICTURE, () => {
      for (const from of everywhere()) {
        const node = createNode({ id: 'n', layerId: 'l', concept: SHAPE, theme: from })
        for (const to of everywhere()) expect(restyleNode(node, from, to), `${from} to ${to}`).toBe(node)
      }
      const drawing = createDocument()
      const node = createNode({ id: 'n', layerId: drawing.layers[0].id, concept: SHAPE, theme: drawing.settings.shapeTheme })
      const there = { ...drawing, nodes: { n: node } }
      expect(applyShapeTheme(applyShapeTheme(there, 'classic'), shapeThemes()[0].id).nodes.n).toBe(node)
    })
  })

  it('with a fault gives the plain outline, as if no picture stood there, and one sentence', () => {
    const plain = everywhere().map((theme) => conceptLook(concept(SHAPE), theme))
    withPack('<svg viewBox="0 0 120 80"><text>Service</text></svg>', (left) => {
      expect(left).toHaveLength(1)
      expect(left[0]).toMatch(/^shapes\/service\.svg was left and its shape is drawn as its outline: /)
      expect(packPictureId(SHAPE)).toBeNull()
      expect(everywhere().map((theme) => conceptLook(concept(SHAPE), theme))).toEqual(plain)
    })
  })

  it('leaves a zone a region, were one laid for it', () => {
    const takeBack = registerPackPictures(PACK, new Map([[ZONE, PICTURE]]))
    try {
      for (const theme of everywhere()) expect(conceptLook(concept(ZONE), theme).kind, theme).toBe('zone')
    } finally {
      takeBack()
    }
  })

  it('is none of the pictures of an icon set, and is gone when its pack is taken back', () => {
    const before = everywhere().map((theme) => conceptLook(concept(SHAPE), theme))
    const sets = packArtIds()
    withPack(PICTURE, () => expect(packArtIds()).toEqual(sets))
    expect(packPictureId(SHAPE)).toBeNull()
    expect(packArtwork(ART)).toBeNull()
    expect(everywhere().map((theme) => conceptLook(concept(SHAPE), theme))).toEqual(before)
  })

  it('is asked of no icon set: the shape is none of the concepts that a set can draw while its pack draws it', () => {
    const drawable = (): boolean => drawableConcepts().some((spec) => spec.id === SHAPE)
    expect(drawable()).toBe(true)
    withPack(PICTURE, () => expect(drawable()).toBe(false))
    expect(drawable()).toBe(true)
  })

  it("is said on its pack's page in place of the outline's name", () => {
    expect(outlineWord(concept(SHAPE))).toBe(KINDS[concept(SHAPE).kind].name.toLowerCase())
    withPack(PICTURE, () => expect(outlineWord(concept(SHAPE))).toBe('its own picture'))
  })

  it('no pack that comes with the app leaves a picture: each stands beside a shape and is read whole', () => {
    expect(SHIPPED_PACKS.flatMap((pack) => pack.left).filter((sentence) => sentence.includes('.svg was left'))).toEqual([])
    for (const pack of SHIPPED_PACKS) for (const id of pack.pictures.keys()) expect(packPictureId(id), id).toBe(`${pack.id}/${id}`)
  })
})

describe('the font in the style of a concept whose own outline is a text', () => {
  const TALLY: ConceptSpec = { id: 'x-inkwell.tally-sheet', name: 'Tally sheet', group: CONCEPT_GROUPS[0], kind: 'text', label: 'Tally sheet', hint: 'Figures in columns, one under the other', style: { font: 'mono', bold: true } }
  const LAYER = 'ground'

  /** Runs with the made-up concept laid as a copied pack's, and takes it back. */
  function withTally<T>(run: () => T): T {
    layCopiedConcepts([TALLY])
    try {
      return run()
    } finally {
      layCopiedConcepts([])
    }
  }

  it('comes with a new shape of the concept, which is a text', () => {
    withTally(() => expect(createNode({ layerId: LAYER, concept: TALLY.id })).toMatchObject({ kind: 'text', style: { font: 'mono', bold: true } }))
  })

  it('stays behind where another outline is asked beside the concept: the rest of the style comes, and a font that the caller hands stays', () => {
    withTally(() => {
      const box = createNode({ layerId: LAYER, concept: TALLY.id, kind: 'box' })
      expect(box).toMatchObject({ kind: 'box', style: { bold: true } })
      expect(box.style).not.toHaveProperty('font')
      expect(createNode({ layerId: LAYER, concept: TALLY.id, kind: 'box', style: { font: 'mono' } }).style.font).toBe('mono')
    })
  })

  it('comes with every outline on which an operation leaves a font, and with no other', () => {
    withTally(() => {
      for (const kind of LISTS.kinds) expect(createNode({ layerId: LAYER, concept: TALLY.id, kind }).style.font, kind).toBe(wordsAreAll({ kind }) ? 'mono' : undefined)
    })
  })

  it('stays behind where the pack draws the shape with a picture of its own: the rest of the style comes', () => {
    withTally(() => {
      const takeBack = registerPackPictures('inkwell', new Map([[TALLY.id, PICTURE]]))
      try {
        const drawn = createNode({ layerId: LAYER, concept: TALLY.id })
        expect(drawn).toMatchObject({ kind: 'art', art: `inkwell/${TALLY.id}`, style: { bold: true } })
        expect(drawn.style).not.toHaveProperty('font')
      } finally {
        takeBack()
      }
    })
  })
})
