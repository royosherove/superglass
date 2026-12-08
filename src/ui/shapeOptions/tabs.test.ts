import { describe, expect, it } from 'vitest'
import { CONNECTOR_PART } from '../inspector/connectorParts'
import { PART } from '../inspector/partNames'
import { CONNECTOR_HEAD_PARTS, CONNECTOR_OPTION_TABS, HEAD_PARTS, OPTION_TABS, tabOf } from './tabs'

describe('the tabs of a shape\'s options', () => {
  it('hold every part of the list once: over the tabs or on one tab', () => {
    const held = [...HEAD_PARTS, ...OPTION_TABS.flatMap((row) => row.parts)]
    expect([...held].sort()).toEqual(Object.values(PART).sort())
  })

  it('hold every part of the list of what a connector has once, too', () => {
    const held = [...CONNECTOR_HEAD_PARTS, ...CONNECTOR_OPTION_TABS.flatMap((row) => row.parts)]
    expect([...held].sort()).toEqual(Object.values(CONNECTOR_PART).sort())
  })

  it('say which tab holds a part, and none for the part over them', () => {
    expect(tabOf(PART.about)).toBe('about')
    expect(tabOf(PART.placement)).toBe('place')
    expect(tabOf(PART.name)).toBeUndefined()
  })
})
