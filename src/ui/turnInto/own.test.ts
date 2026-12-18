import { describe, expect, it } from 'vitest'
import { conceptById, createNode, SHIPPED_PACKS } from '../../model/defaults'
import { offered } from '../wrap/chooser'
import { isBasic } from '../wrap/chooser'
import { offerFor, ownChoice, sharedChoice } from './own'

/** What a shape already is, as a choice of the list of every shape (./own.ts). */

const THEME = 'classic'
const entries = offered(THEME, false)
const made = (concept: string) => createNode({ concept, theme: THEME, layerId: 'layer' })
const outline = (kind: 'box' | 'diamond' | 'zone' | 'text' | 'note' | 'image') => createNode({ kind, layerId: 'layer' })

describe('what the list offers for the selected shapes', () => {
  const kinds = (nodes: Parameters<typeof offerFor>[0], basic = false) => offerFor(nodes, THEME, basic).entries.filter(isBasic).map((entry) => entry.kind)

  it('for a ready-made shape is every ready-made shape, then the basic outlines, which end with the note, the text and the zone', () => {
    const offer = offerFor([made('claude-code')], THEME, false)
    expect(offer.own).toEqual({ concept: 'claude-code' })
    expect(offer.outlinesOnly).toBe(false)
    expect(isBasic(offer.entries[0])).toBe(false)
    expect(kinds([made('claude-code')]).slice(-3)).toEqual(['note', 'text', 'zone'])
    expect(kinds([made('claude-code')])).not.toContain('image')
  })

  it('has the basic outlines first for a shape that is one, and in Basic', () => {
    expect(isBasic(offerFor([outline('diamond')], THEME, false).entries[0])).toBe(true)
    expect(isBasic(offerFor([made('claude-code')], THEME, true).entries[0])).toBe(true)
  })

  it('for a zone is every ready-made zone, the Trust boundary among them, then the basic outlines, its own chosen', () => {
    const offer = offerFor([outline('zone')], THEME, false)
    expect([offer.zones, offer.outlinesOnly, offer.own]).toEqual([true, false, { kind: 'zone' }])
    const zones = offer.entries.filter((entry) => !isBasic(entry)).map((entry) => entry.id)
    expect(zones.map((id) => conceptById(id)?.kind)).toEqual(zones.map(() => 'zone'))
    expect(zones).toEqual(expect.arrayContaining(['threat-trust-boundary', 'threat-legend', 'boundary', 'tenant']))
    expect(offer.entries.filter(isBasic).map((entry) => entry.kind)).toEqual(kinds([made('claude-code')]))
    expect(offerFor([made('threat-trust-boundary'), made('threat-trust-boundary')], THEME, false)).toMatchObject({ zones: true, own: { concept: 'threat-trust-boundary' } })
  })

  it('for a service and a database has every shape of the pack Threat modelling that is no zone, the Process and the Data store among them', () => {
    const ofThePack = SHIPPED_PACKS.find((pack) => pack.id === 'threat')!.shapes.filter((shape) => shape.kind !== 'zone').map((shape) => shape.id)
    expect(ofThePack).toEqual(expect.arrayContaining(['threat-process', 'threat-data-store']))
    for (const from of ['service', 'database']) {
      const offer = offerFor([made(from)], THEME, false)
      expect(offer.entries.map((entry) => entry.id), from).toEqual(expect.arrayContaining(ofThePack))
      expect([offer.zones, offer.outlinesOnly], from).toEqual([false, false])
    }
  })

  it.each(['text', 'note'] as const)('for a %s is the basic outlines alone, its own chosen', (kind) => {
    const offer = offerFor([outline(kind)], THEME, false)
    expect(offer.outlinesOnly).toBe(true)
    expect(offer.entries.every(isBasic)).toBe(true)
    expect(offer.entries.map((entry) => entry.kind)).toEqual(kinds([made('claude-code')]))
    expect(offer.own).toEqual({ kind })
  })

  it('for a picture, and for a zone beside a shape, is the basic outlines alone too', () => {
    expect(offerFor([outline('image')], THEME, false)).toMatchObject({ outlinesOnly: true, own: { kind: 'image' } })
    expect(offerFor([made('queue'), outline('zone')], THEME, false)).toMatchObject({ outlinesOnly: true, zones: false, own: null })
  })
})

describe('what a shape is, as the row the list opens on', () => {
  it('is the ready-made shape it was made as, a service of AWS behind its door among them', () => {
    expect(ownChoice(made('claude-code'), entries, THEME)).toEqual({ concept: 'claude-code' })
    expect(ownChoice(made('aws-lambda'), entries, THEME)).toEqual({ concept: 'aws-lambda' })
  })

  it('is its outline where it was made as none, or as one the list no longer has', () => {
    expect(ownChoice(outline('diamond'), entries, THEME)).toEqual({ kind: 'diamond' })
    expect(ownChoice({ ...outline('box'), concept: 'left-the-catalogue' }, entries, THEME)).toEqual({ kind: 'box' })
  })

  it('for several shapes is what they all are, and nothing where they differ', () => {
    expect(sharedChoice([made('queue'), made('queue')], entries, THEME)).toEqual({ concept: 'queue' })
    expect(sharedChoice([outline('box'), outline('box')], entries, THEME)).toEqual({ kind: 'box' })
    expect(sharedChoice([made('queue'), made('claude-code')], entries, THEME)).toBeNull()
    expect(sharedChoice([made('queue'), outline('box')], entries, THEME)).toBeNull()
    expect(sharedChoice([], entries, THEME)).toBeNull()
  })
})
