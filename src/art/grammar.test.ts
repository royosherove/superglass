import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../model/defaults'
import { checkIconSet, SET_RULES } from './check'
import { drawableConcepts, frameOf, ICON_FRAMES, makeSet, signNodes, signOf } from './grammar'
import type { IconFrame, IconGrammar } from './grammar'
import { parseArtwork, serializeArtwork } from './parse'

/**
 * A set made from a grammar: a picture for every concept,
 * no two alike, each within the rules a picture of a set is held to.
 */

const BLUEPRINT: IconGrammar = {
  paper: '#0b3d91',
  ink: '#ffffff',
  pen: 2,
  dash: true,
  corner: 4,
  frames: { Agents: 'hexagon', People: 'person', Context: 'cylinder', 'Access and safety': 'shield', 'Work and code': 'tab', else: 'square' },
  sign: 'glyph',
}

/** Every picture a grammar makes, held to the rules; answers them as the app writes them out. */
function held(grammar: IconGrammar): string[] {
  const make = makeSet(grammar)
  const out: string[] = []
  for (const concept of drawableConcepts()) {
    const text = make(concept.id)
    expect(typeof text, concept.id).toBe('string')
    const parsed = parseArtwork(text as string)
    expect(parsed.problems, concept.id).toEqual([])
    const artwork = parsed.artwork!
    expect(artwork.elements[0].role, concept.id).toBe('body')
    expect(artwork.bodyFill, concept.id).toBe(grammar.paper)
    expect(artwork.elements.length, concept.id).toBeLessThanOrEqual(SET_RULES.maxElements)
    for (const side of [artwork.width, artwork.depth]) {
      expect(side, concept.id).toBeGreaterThanOrEqual(SET_RULES.minSide)
      expect(side, concept.id).toBeLessThanOrEqual(SET_RULES.maxSide)
    }
    const written = serializeArtwork(artwork)
    expect(written.length, concept.id).toBeLessThanOrEqual(SET_RULES.picture)
    // The same text for the same concept, every time.
    expect(make(concept.id)).toBe(text)
    out.push(written)
  }
  return out
}

describe('a set made from a grammar', () => {
  it('draws every concept a set can draw: 229, each clean artwork within the rules, no two alike', () => {
    expect(drawableConcepts()).toHaveLength(229)
    const pictures = held(BLUEPRINT)
    expect(pictures).toHaveLength(229)
    expect(new Set(pictures).size).toBe(229)
    expect(checkIconSet({ grammar: BLUEPRINT })).toEqual([])
  })

  it('draws no two alike with ONE frame for every family: a concept that shares its sign carries a bar under it', () => {
    for (const frame of ICON_FRAMES) {
      const pictures = held({ ...BLUEPRINT, frames: { else: frame } })
      expect(new Set(pictures).size, frame).toBe(229)
    }
  })

  it('holds in every pen, dashed and not, and with the paper and the ink the other way round', () => {
    for (const pen of [1, 2.5, 4]) {
      for (const dash of [true, false]) expect(new Set(held({ ...BLUEPRINT, pen, dash })).size, `pen ${pen}`).toBe(229)
    }
    expect(new Set(held({ ...BLUEPRINT, paper: '#ffffff', ink: '#0b3d91', corner: 0 })).size).toBe(229)
    expect(new Set(held({ ...BLUEPRINT, corner: 16 })).size).toBe(229)
  })

  it('gives a family its frame, whatever the case of its name, and the rest the grammar\'s "else"', () => {
    const byId = (id: string) => CONCEPTS.find((concept) => concept.id === id)!
    expect(frameOf(BLUEPRINT, byId('ephemeral-agent'))).toBe('hexagon')
    expect(frameOf(BLUEPRINT, byId('reviewer'))).toBe('person')
    expect(frameOf(BLUEPRINT, byId('ci-pipeline'))).toBe('square')
    expect(frameOf({ ...BLUEPRINT, frames: { 'ci/cd': 'diamond' } }, byId('ci-pipeline'))).toBe('diamond')
    expect(frameOf({ ...BLUEPRINT, frames: {} }, byId('ci-pipeline'))).toBe('rounded')
    const frames = new Set<IconFrame>(drawableConcepts().map((concept) => frameOf(BLUEPRINT, concept)))
    expect([...frames].sort()).toEqual(['cylinder', 'hexagon', 'person', 'shield', 'square', 'tab'])
  })

  it('follows its paper: every picture changes when the paper does', () => {
    const blue = makeSet(BLUEPRINT)
    const green = makeSet({ ...BLUEPRINT, paper: '#0b5d3a' })
    for (const concept of drawableConcepts()) {
      expect(green(concept.id), concept.id).not.toBe(blue(concept.id))
      expect(parseArtwork(green(concept.id) as string).artwork?.bodyFill, concept.id).toBe('#0b5d3a')
    }
  })

  it('has a sign with a drawing for every concept it draws, and no picture for a zone or for what is no concept', () => {
    for (const concept of drawableConcepts()) {
      expect(signOf(concept), concept.id).toBeTypeOf('string')
      expect(signNodes(signOf(concept)), `${concept.id}: ${signOf(concept)}`).not.toBeNull()
    }
    const make = makeSet(BLUEPRINT)
    for (const zone of CONCEPTS.filter((concept) => concept.kind === 'zone')) expect(make(zone.id), zone.id).toBeNull()
    // Nor for a shape that stays plain: it is its outline in every set.
    expect(make('c4-container')).toBeNull()
    for (const no of ['no-such-concept', 'constructor', '']) expect(make(no), no).toBeNull()
    // Nor for a resource type of CloudFormation, with a service's picture to wear or with none.
    for (const type of ['AWS::S3::Bucket', 'AWS::AccountAccess::Application']) expect(make(type), type).toBeNull()
  })

  it('is under 2,000 characters as a file', () => {
    expect(JSON.stringify(BLUEPRINT).length).toBeLessThan(2000)
  })
})
