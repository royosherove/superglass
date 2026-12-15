import { describe, expect, it } from 'vitest'
import {
  ARROW_CYCLE,
  DASH_CYCLE,
  nextArrows,
  nextInCycle,
  ROUTING_CYCLE,
  stepFontSize,
  steppedConnectorTextSize,
} from './styleOps'

describe('stepFontSize', () => {
  it('walks the ladder of sizes', () => {
    expect(stepFontSize(15, 1)).toBe(16)
    expect(stepFontSize(16, 1)).toBe(18)
    expect(stepFontSize(15, -1)).toBe(14)
    expect(stepFontSize(20, -1)).toBe(18)
  })

  it('steps onto the ladder from a size that is off it', () => {
    expect(stepFontSize(17, 1)).toBe(18)
    expect(stepFontSize(17, -1)).toBe(16)
  })

  it('stops at the ends', () => {
    expect(stepFontSize(8, -1)).toBe(8)
    expect(stepFontSize(128, 1)).toBe(128)
    expect(stepFontSize(300, 1)).toBe(300)
    expect(stepFontSize(4, -1)).toBe(4)
  })
})

describe('steppedConnectorTextSize', () => {
  const follows = { style: {} }

  it('steps from the size the connector says, else the one its drawing says, else the usual one', () => {
    expect(steppedConnectorTextSize(follows, {}, 1)).toBe(14)
    expect(steppedConnectorTextSize(follows, {}, -1)).toBe(12)
    expect(steppedConnectorTextSize(follows, { connectorFontSize: 20 }, 1)).toBe(24)
    expect(steppedConnectorTextSize({ style: { fontSize: 26 } }, { connectorFontSize: 20 }, 1)).toBe(28)
    expect(steppedConnectorTextSize({ style: { fontSize: 26 } }, { connectorFontSize: 20 }, -1)).toBe(24)
  })

  it('steps a size beyond the ladder back onto it', () => {
    expect(steppedConnectorTextSize(follows, { connectorFontSize: 150 }, -1)).toBe(128)
    expect(steppedConnectorTextSize(follows, { connectorFontSize: 5 }, 1)).toBe(8)
  })

  it('says that a step past an end of the ladder changes nothing', () => {
    expect(steppedConnectorTextSize({ style: { fontSize: 128 } }, {}, 1)).toBeNull()
    expect(steppedConnectorTextSize(follows, { connectorFontSize: 150 }, 1)).toBeNull()
    expect(steppedConnectorTextSize({ style: { fontSize: 8 } }, {}, -1)).toBeNull()
    expect(steppedConnectorTextSize(follows, { connectorFontSize: 5 }, -1)).toBeNull()
  })
})

describe('cycles', () => {
  it('steps dashes solid, dashed, dotted and round again', () => {
    expect(nextInCycle(DASH_CYCLE, 'solid')).toBe('dashed')
    expect(nextInCycle(DASH_CYCLE, 'dashed')).toBe('dotted')
    expect(nextInCycle(DASH_CYCLE, 'dotted')).toBe('solid')
  })

  it('steps routing orthogonal, straight, curved and round again', () => {
    expect(nextInCycle(ROUTING_CYCLE, 'orthogonal')).toBe('straight')
    expect(nextInCycle(ROUTING_CYCLE, 'straight')).toBe('curved')
    expect(nextInCycle(ROUTING_CYCLE, 'curved')).toBe('orthogonal')
  })

  it('steps arrowheads through one way, both ways, none and the other way', () => {
    expect(nextArrows({ arrowStart: 'none', arrowEnd: 'arrow' })).toEqual(['arrow', 'arrow'])
    expect(nextArrows({ arrowStart: 'arrow', arrowEnd: 'arrow' })).toEqual(['none', 'none'])
    expect(nextArrows({ arrowStart: 'none', arrowEnd: 'none' })).toEqual(['arrow', 'none'])
    expect(nextArrows({ arrowStart: 'arrow', arrowEnd: 'none' })).toEqual(['none', 'arrow'])
    // Heads the cycle does not know (a dot) start it from the beginning.
    expect(nextArrows({ arrowStart: 'dot', arrowEnd: 'dot' })).toEqual(ARROW_CYCLE[0])
  })
})
