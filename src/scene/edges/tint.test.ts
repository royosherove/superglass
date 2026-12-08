import { Color as ThreeColor } from 'three'
import { describe, expect, it } from 'vitest'
import { hoverColor, INK_DARK, inkFor, mix, selectionColor } from '../../model/colors'
import { createEdge } from '../../model/defaults'
import { edgeLookForRole } from '../../model/factory'
import { resolveEdgeColor } from '../../model/colors'
import type { Color, EdgeItem } from '../../model/types'
import { glowPaint, paintGlow } from './glow'
import { dashPattern, edgeLook, strokeWidth } from './look'
import { DEEPEN, edgeColours, paintTint, spotColours, tintMemo, tintOn } from './tint'

/**
 * A connector in the colour of its group in the lens (docs/design/ai-factory-spec.md 2.7, 6.2): which colour
 * each part of it is drawn in, as the component works it out (EdgeMesh.tsx), and how a material takes the
 * colour and gives its own back.
 */

const DARK = '#0f2440'
const LIGHT = '#f3f5f9'
/** The two colours of connectors in the lens Memory and context (2.7). */
const READS = '#7fd6e8'
const WRITES = '#3d6dff'

/** The colours of a connector's parts exactly as EdgeMesh works them out: `plain` is a capture, or presenting. */
function colours(edge: EdgeItem, background: Color, tint: Color | null, state: { selected?: boolean; hovered?: boolean; plain?: boolean } = {}) {
  const plain = state.plain ?? false
  const selected = (state.selected ?? false) && !plain
  const hovered = (state.hovered ?? false) && !plain
  const look = edgeLook(edge, background, { selected, hovered })
  return edgeColours(look, resolveEdgeColor(edge, background), tint === null ? null : tintOn(tint, background), selected || hovered)
}

/** The colour a connector is drawn in for a lens's colour: the colour itself on the dark diagram, deepened on the light one. */
const drawn = (tint: Color, background: Color): Color => (background === LIGHT ? mix(tint, INK_DARK, 0.42) : tint)

describe('the colour a lens gives a connector, on the diagram it is drawn on', () => {
  it('is the colour itself on a dark diagram, to the value', () => {
    expect(tintOn(READS, DARK)).toBe(READS)
    expect(tintOn(WRITES, DARK)).toBe(WRITES)
    expect(tintOn(READS, '#000000')).toBe(READS)
  })

  it('is deepened 42% toward ink on a light diagram, as the tone of a tag on a connector is', () => {
    expect(DEEPEN).toBe(0.42)
    expect(tintOn(READS, LIGHT)).toBe(mix(READS, INK_DARK, 0.42))
    expect(tintOn(WRITES, LIGHT)).toBe(mix(WRITES, INK_DARK, 0.42))
    // Pale blue and blue, as they come out: darker than the lens's own, and still two colours.
    expect(tintOn(READS, LIGHT)).toBe('#538693')
    expect(tintOn(WRITES, LIGHT)).toBe('#2d49a0')
    expect(tintOn(READS, '#ffffff')).toBe('#538693')
    // A colour written short is the same colour (run.ts lets one through).
    expect(tintOn('#abc', LIGHT)).toBe(mix('#aabbcc', INK_DARK, 0.42))
    expect(tintOn('#abc', DARK)).toBe('#abc')
  })

  it('goes by the diagram alone: the same colour in, the same colour out, whatever the connector', () => {
    expect(tintOn(READS, LIGHT)).toBe(tintOn(READS, LIGHT))
    expect(tintOn(READS, LIGHT)).not.toBe(tintOn(READS, DARK))
  })
})

describe('the colour of each part of a connector', () => {
  const plainEdge = createEdge({ source: 'a', target: 'b', label: 'reads' })
  const red = createEdge({ source: 'a', target: 'b', style: { color: '#e5383b' } })
  const faint = createEdge({ source: 'a', target: 'b', style: { color: '#ffffff', opacity: 0.4 } })

  it('with no colour from the lens is what it always was: its own colour, and its own at full strength where it glows', () => {
    for (const background of [DARK, LIGHT]) {
      const ink = inkFor(background)
      expect(colours(plainEdge, background, null)).toEqual({ line: ink, lit: ink, halo: ink, label: ink })
      expect(colours(red, background, null)).toEqual({ line: '#e5383b', lit: '#e5383b', halo: '#e5383b', label: '#e5383b' })
      const mixed = mix(background, '#ffffff', 0.4)
      expect(colours(faint, background, null)).toEqual({ line: mixed, lit: '#ffffff', halo: '#ffffff', label: mixed })
      // A mark keeps its colour whatever travels, and its label and halo are the connector's.
      expect(colours(red, background, null, { selected: true })).toEqual({ line: selectionColor(background), lit: null, halo: '#e5383b', label: '#e5383b' })
      expect(colours(red, background, null, { hovered: true })).toEqual({ line: hoverColor(background), lit: null, halo: '#e5383b', label: '#e5383b' })
    }
  })

  it('with a colour from the lens is that colour: line, arrowheads, the text of the label and the halo of the glow', () => {
    for (const background of [DARK, LIGHT]) {
      for (const tint of [READS, WRITES]) {
        const as = drawn(tint, background)
        expect(colours(plainEdge, background, tint)).toEqual({ line: as, lit: null, halo: as, label: as })
      }
    }
    // On the dark diagram that is the lens's colour to the value; on the light one it is deepened.
    expect(colours(plainEdge, DARK, READS).line).toBe(READS)
    expect(colours(plainEdge, LIGHT, READS).line).toBe('#538693')
  })

  it('replaces the colour and mixes with nothing: not with a colour the connector was given, not with its opacity', () => {
    expect(colours(red, DARK, WRITES)).toEqual({ line: WRITES, lit: null, halo: WRITES, label: WRITES })
    expect(colours(faint, DARK, READS)).toEqual({ line: READS, lit: null, halo: READS, label: READS })
    // On a light diagram too: deepened as every connector's is, and nothing of the connector's own in it.
    const deep = drawn(READS, LIGHT)
    expect(colours(faint, LIGHT, READS)).toEqual({ line: deep, lit: null, halo: deep, label: deep })
    expect(colours(red, LIGHT, READS)).toEqual(colours(faint, LIGHT, READS))
  })

  it('on a selected connector, or one under the pointer, keeps the mark on the line and arrowheads and colours the label and the halo', () => {
    for (const background of [DARK, LIGHT]) {
      const reads = drawn(READS, background)
      const writes = drawn(WRITES, background)
      expect(colours(plainEdge, background, READS, { selected: true })).toEqual({ line: selectionColor(background), lit: null, halo: reads, label: reads })
      expect(colours(red, background, WRITES, { hovered: true })).toEqual({ line: hoverColor(background), lit: null, halo: writes, label: writes })
      expect(colours(red, background, WRITES, { selected: true, hovered: true }).line).toBe(selectionColor(background))
    }
  })

  it('in a capture, and while presenting, has no marks: a selected connector is in the colour of its lens', () => {
    for (const state of [{ selected: true }, { hovered: true }, { selected: true, hovered: true }]) {
      expect(colours(plainEdge, DARK, READS, { ...state, plain: true })).toEqual({ line: READS, lit: null, halo: READS, label: READS })
      // … and with no lens it is in its own, as a capture always drew it.
      expect(colours(red, DARK, null, { ...state, plain: true })).toEqual({ line: '#e5383b', lit: '#e5383b', halo: '#e5383b', label: '#e5383b' })
    }
  })

  it('on a dotted connector that glows colours the dots and the halo, and leaves what says "relation" alone', () => {
    const relation = createEdge({ source: 'a', target: 'b', style: edgeLookForRole('link') })
    expect(relation.style.dash).toBe('dotted')
    const look = edgeLook(relation, DARK, { selected: false, hovered: false })
    // The halo of the glow is in the lens's colour, and the dots have nothing to come up to: they are in it already.
    expect(colours(relation, DARK, WRITES)).toEqual({ line: WRITES, lit: null, halo: WRITES, label: WRITES })
    // The width and the dashes are worked out from the connector alone: no colour goes into them.
    expect(look.width).toBe(relation.style.width)
    expect(strokeWidth(relation.style.dash, look.width)).toBe(relation.style.width * 1.3)
    expect(dashPattern(relation.style.dash, strokeWidth(relation.style.dash, look.width), 300)?.round).toBe(true)
  })

  it('says the same for the other roles: a call, a use and a hand-off take the colour and keep their own look', () => {
    for (const role of ['flow', 'call', 'uses', 'link'] as const) {
      const edge = createEdge({ source: 'a', target: 'b', style: edgeLookForRole(role) })
      expect(colours(edge, DARK, READS)).toEqual({ line: READS, lit: null, halo: READS, label: READS })
      expect(edgeLook(edge, DARK, { selected: false, hovered: false }).width).toBe(edge.style.width)
    }
  })
})

describe('the colours of a connector that is lit while someone presents (2.8)', () => {
  const red = createEdge({ source: 'a', target: 'b', style: { color: '#e5383b' } })

  it('has its line, its arrowheads and its halo in the colour of the ring, as it is on a light diagram too; the words keep theirs', () => {
    for (const background of [DARK, LIGHT]) {
      const ring = selectionColor(background)
      expect(spotColours(colours(red, background, null), ring, 1, false)).toEqual({ line: ring, lit: null, halo: ring, label: '#e5383b' })
    }
    // Where a lens's colour would be deepened, this one is not: the ring and the line are one colour.
    expect(spotColours(colours(red, LIGHT, null), selectionColor(LIGHT), 1, false).line).not.toBe(tintOn(selectionColor(LIGHT), LIGHT))
  })

  it('goes from its own colour to the ring’s by as much as it is lit', () => {
    const ring = selectionColor(DARK)
    const rest = colours(red, DARK, null)
    expect(spotColours(rest, ring, 0.5, false).line).toBe(mix('#e5383b', ring, 0.5))
    expect(spotColours(rest, ring, 0.25, false).line).toBe(mix('#e5383b', ring, 0.25))
    // The halo is the ring's colour from the first: how much of it shows is the glow's to say.
    expect(spotColours(rest, ring, 0.25, false).halo).toBe(ring)
  })

  it('leaves the line of a mark alone: a connector that is selected or pointed at keeps the mark', () => {
    const ring = selectionColor(DARK)
    const pointed = colours(red, DARK, null, { hovered: true })
    expect(spotColours(pointed, ring, 1, true)).toEqual({ line: hoverColor(DARK), lit: null, halo: ring, label: '#e5383b' })
  })
})

describe('a material in the colour of a lens', () => {
  const material = () => ({ color: new ThreeColor('#e5383b'), userData: {} as Record<string, unknown> })
  const own = new ThreeColor('#e5383b')

  it('is left alone, colour and all, while the lens has no colour for it and had none', () => {
    const part = material()
    const colour = part.color
    const before = colour.clone()
    expect(paintTint(part, own, null)).toBe(false)
    expect(part.color).toBe(colour)
    expect(part.color.equals(before)).toBe(true)
    expect(part.userData).toEqual({})
  })

  it('takes the colour to the bit, at once, and gives its own back to the bit on the frame the lens lets go', () => {
    const part = material()
    expect(paintTint(part, own, WRITES)).toBe(true)
    expect(part.color.equals(new ThreeColor(WRITES))).toBe(true)
    // The next lens: its colour, with nothing of the last one in it.
    expect(paintTint(part, own, READS)).toBe(true)
    expect(part.color.equals(new ThreeColor(READS))).toBe(true)
    expect(paintTint(part, own, null)).toBe(false)
    expect(part.color.equals(own)).toBe(true)
    // And it is left alone again from then on.
    part.color.set('#123456')
    expect(paintTint(part, own, null)).toBe(false)
    expect(part.color.equals(new ThreeColor('#123456'))).toBe(true)
  })

  it('comes out on top when React paints the material again under the lens', () => {
    const part = material()
    paintTint(part, own, READS)
    // The person gives the connector another colour while the lens is on: React writes it to the material.
    part.color.set('#2fc55e')
    expect(paintTint(part, new ThreeColor('#2fc55e'), READS)).toBe(true)
    expect(part.color.equals(new ThreeColor(READS))).toBe(true)
    // When the lens lets go the part is in the colour it has now, not the one it had when the lens came on.
    expect(paintTint(part, new ThreeColor('#2fc55e'), null)).toBe(false)
    expect(part.color.equals(new ThreeColor('#2fc55e'))).toBe(true)
  })

  it('makes its colour when the lens changes and not every frame', () => {
    const part = material()
    paintTint(part, own, READS)
    const held = part.userData.arch3dEdgeTinted
    for (let frame = 0; frame < 5; frame++) paintTint(part, own, READS)
    expect(part.userData.arch3dEdgeTinted).toBe(held)
    paintTint(part, own, WRITES)
    expect(part.userData.arch3dEdgeTinted).not.toBe(held)
  })

  it('hands a faint connector back to its glow: up to full strength again when the lens goes while work travels', () => {
    const part = { color: new ThreeColor('#6b788b'), userData: {} as Record<string, unknown> }
    const paint = glowPaint('#6b788b', '#f5f7fb')
    // As the line paints itself on a frame: the lens first, the glow when the lens has nothing to say.
    const frame = (tint: Color | null, glow: number) => {
      if (!paintTint(part, paint.base, tint)) paintGlow(part, paint, glow)
    }
    frame(null, 1)
    expect(part.color.equals(new ThreeColor('#f5f7fb'))).toBe(true)
    frame(READS, 1)
    expect(part.color.equals(new ThreeColor(READS))).toBe(true)
    frame(null, 1)
    expect(part.color.equals(new ThreeColor('#f5f7fb'))).toBe(true)
    frame(READS, 0)
    frame(null, 0)
    expect(part.color.equals(new ThreeColor('#6b788b'))).toBe(true)
  })
})

describe('what is made of a lens\'s colour', () => {
  it('is made once for a colour and again when the colour changes', () => {
    const made: Color[] = []
    const of = tintMemo((tint) => {
      made.push(tint)
      return { tint }
    })
    const first = of(READS)
    expect(of(READS)).toBe(first)
    expect(of(WRITES)).toEqual({ tint: WRITES })
    expect(of(READS)).not.toBe(first)
    expect(made).toEqual([READS, WRITES, READS])
  })
})
