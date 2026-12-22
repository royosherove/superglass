import { afterEach, describe, expect, it } from 'vitest'
import { CLASSIC_THEME, shapeThemes } from '../art/registry'
import { AWS_CONCEPTS, CONCEPTS, createNode, KINDS, layCopiedConcepts, newShapeFill } from './defaults'
import { asDrawn, backgroundPatch, defaultFillPatch, isRepainted, wearsDefaultFill } from './shapeColours'
import type { NodeItem, ShapeKind } from './types'

const PLUM = '#7a2d6b'
const MOSS = '#5d7a2d'
const BRICK = '#a8432f'
const FIGURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect data-role="body" fill="#7a2d6b" width="10" height="10"/></svg>'
const COPIED = { id: 'x-harbour.crane', name: 'Crane', label: 'Crane', kind: 'box', group: CONCEPTS[0].group, hint: '', style: { fill: MOSS } } as const

const laid = (input: Partial<Parameters<typeof createNode>[0]>): NodeItem => createNode({ layerId: 'l', ...input })
const painted = (node: NodeItem, colour = BRICK): NodeItem => ({ ...node, style: { ...node.style, ...backgroundPatch(node, colour) } })
const byDefault = (node: NodeItem): NodeItem => ({ ...node, style: { ...node.style, ...defaultFillPatch(node) } })
const themes = (): string[] => [...new Set([CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id)])]

afterEach(() => layCopiedConcepts([]))

describe('the fill a shape comes in', () => {
  it('a made-up table: a box, a zone, a text, an image, a picture brought in, a shape of a copied pack with its own colour', () => {
    layCopiedConcepts([COPIED])
    const table: Array<[string, NodeItem, string]> = [
      ['a box', laid({ kind: 'roundedBox' }), KINDS.roundedBox.style.fill!],
      ['a zone', laid({ kind: 'zone' }), KINDS.zone.style.fill!],
      ['a text', laid({ kind: 'text' }), KINDS.text.style.fill!],
      ['an image', laid({ kind: 'image' }), KINDS.image.style.fill!],
      ['a picture brought in', laid({ artSvg: FIGURE }), PLUM],
      ['a shape of a copied pack', laid({ concept: COPIED.id, theme: CLASSIC_THEME }), MOSS],
    ]
    for (const [what, node, colour] of table) {
      expect(newShapeFill(node), what).toBe(colour)
      expect(newShapeFill(painted(node)), `${what}, painted`).toBe(colour)
    }
  })

  it('is the fill the maker gives a new shape of every outline', () => {
    for (const kind of Object.keys(KINDS) as ShapeKind[]) expect(newShapeFill(laid({ kind })), kind).toBe(laid({ kind }).style.fill)
  })

  it('is the fill the maker gives a new shape of every shipped shape, in every shape theme and as its outline', () => {
    const differing: string[] = []
    let walked = 0
    for (const concept of [...CONCEPTS, ...AWS_CONCEPTS]) {
      const made = [...themes().map((theme) => laid({ concept: concept.id, theme })), laid({ concept: concept.id, kind: concept.kind })]
      for (const node of made) {
        walked += 1
        if (newShapeFill(node) !== node.style.fill) differing.push(`${concept.id} as ${node.art ?? node.kind}`)
      }
    }
    expect(differing).toEqual([])
    expect(walked).toBeGreaterThan(CONCEPTS.length * 2)
  })

  it('a fill the maker is handed holds over it', () => {
    expect(laid({ kind: 'box', style: { fill: BRICK } }).style.fill).toBe(BRICK)
    expect(laid({ artSvg: FIGURE, style: { fill: BRICK } }).style.fill).toBe(BRICK)
  })
})

describe('the choice "Default" of a background', () => {
  it('writes the fill the shape comes in, and the mark left to the app where a chosen background writes it', () => {
    const box = painted(laid({ kind: 'box' }))
    expect(defaultFillPatch(box)).toEqual({ fill: KINDS.box.style.fill })
    const ofAConcept = laid({ concept: CONCEPTS[0].id, kind: CONCEPTS[0].kind })
    expect(defaultFillPatch({ ...ofAConcept, style: { ...ofAConcept.style, fill: BRICK } })).toEqual({ fill: ofAConcept.style.fill, markColor: 'auto' })
  })

  it('writes nothing into a text, which has no background', () => {
    expect(defaultFillPatch(laid({ kind: 'text' }))).toBeNull()
  })

  it('a picture: the one answer of "As drawn", its mark too', () => {
    const pictures = [...CONCEPTS, ...AWS_CONCEPTS].map((concept) => laid({ concept: concept.id, theme: 'tiles' })).filter((node) => asDrawn(node)?.fill !== undefined)
    expect(pictures.length).toBeGreaterThan(20)
    for (const picture of [...pictures, laid({ artSvg: FIGURE })]) {
      const worn = painted(picture)
      expect(defaultFillPatch(worn), picture.art).toEqual(asDrawn(worn))
      expect(isRepainted(byDefault(worn)), picture.art).toBe(false)
      expect(byDefault(worn).style, picture.art).toEqual(picture.style)
    }
  })

  it('is worn by every new shape, not by a painted one, and again after the choice', () => {
    layCopiedConcepts([COPIED])
    const shapes = [
      ...(Object.keys(KINDS) as ShapeKind[]).filter((kind) => kind !== 'text').map((kind) => laid({ kind })),
      ...themes().map((theme) => laid({ concept: CONCEPTS[0].id, theme })),
      laid({ artSvg: FIGURE }),
      laid({ concept: COPIED.id, theme: CLASSIC_THEME }),
    ]
    for (const shape of shapes) {
      const what = shape.art ?? shape.kind
      expect(wearsDefaultFill(shape), what).toBe(true)
      expect(wearsDefaultFill(painted(shape)), `${what}, painted`).toBe(false)
      expect(wearsDefaultFill(byDefault(painted(shape))), `${what}, after the choice`).toBe(true)
      expect(byDefault(painted(shape)).style.fill, what).toBe(shape.style.fill)
    }
  })
})
