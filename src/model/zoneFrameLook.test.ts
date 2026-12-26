import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import type { NodeStyle, ShapeDash } from './types'
import { knownNodeStyle } from './validate'
import { BRACKETS, zoneFrame } from './zoneWords'

const zone = (words: { frame?: string; dash?: ShapeDash } = {}) => createNode({ layerId: 'base', kind: 'zone', style: words })

describe('the frame of a zone is of its look', () => {
  it('a copied look with brackets over a dashed zone: brackets and no dash', () => {
    const taken = knownNodeStyle(zone({ frame: BRACKETS }).style, zone({ dash: 'dashed' }).style)
    expect([taken.frame, 'dash' in taken, zoneFrame('zone', taken)]).toEqual([BRACKETS, false, BRACKETS])
  })

  it('a copied look with a dash over a zone with brackets: the dash and no frame', () => {
    const taken = knownNodeStyle(zone({ dash: 'dotted' }).style, zone({ frame: BRACKETS }).style)
    expect([taken.dash, 'frame' in taken, zoneFrame('zone', taken)]).toEqual(['dotted', false, 'dotted'])
  })

  it('a copied look that says neither takes both off', () => {
    for (const own of [zone({ frame: BRACKETS }), zone({ dash: 'dashed' }), zone({ frame: BRACKETS, dash: 'dashed' })]) {
      const taken = knownNodeStyle(zone().style, own.style)
      expect(['frame' in taken, 'dash' in taken]).toEqual([false, false])
    }
  })

  it('a copied look that says both lays both, and the zone draws brackets', () => {
    const taken = knownNodeStyle(zone({ frame: BRACKETS, dash: 'dashed' }).style, zone().style)
    expect([taken.frame, taken.dash, zoneFrame('zone', taken)]).toEqual([BRACKETS, 'dashed', BRACKETS])
  })

  it('a word under a name that no build knows does not travel with a look, where the frame does', () => {
    const twin = { ...zone().style, fence: BRACKETS } as NodeStyle
    expect('fence' in knownNodeStyle(twin)).toBe(false)
    expect('fence' in knownNodeStyle(twin, zone().style)).toBe(false)
    expect(knownNodeStyle({ ...twin, frame: BRACKETS }).frame).toBe(BRACKETS)
  })
})
