import { describe, expect, it } from 'vitest'
import { SETTINGS_PARTS } from './parts'
import { SETTINGS_TABS, tabOf } from './tabs'

const headingOf = (id: string) => SETTINGS_PARTS.find((part) => part.id === id)?.title

describe('the tabs of Settings', () => {
  it('hold every part of the list on exactly one tab', () => {
    expect(SETTINGS_TABS.flatMap((tab) => tab.parts).sort()).toEqual(SETTINGS_PARTS.map((part) => part.id).sort())
  })

  it('are "Mouse" with the mouse and the card of a shape; "Look" with the text size first, then the text size on lines and on shapes, the marker, the zone walls, the flags, the names of the layers, what a layer sheet fits and the arch of a loop; "Agent" with the connections and the style guide; "Icon packs" with no part of the list', () => {
    expect(SETTINGS_TABS.map((tab) => [tab.title, ...tab.parts.map(headingOf)])).toEqual([
      ['Mouse', 'Mouse and track pad', 'Card of a shape'],
      ['Look', 'Interface text size', 'Text size on lines in this drawing', 'Text size on shapes in this drawing', 'Marker on what is selected', 'Zone walls', 'Start and end flags', 'Layer names when sheets are hidden', 'In 3D, a layer sheet fits', 'In 3D, the arch of a loop is'],
      ['Agent', 'Connections', 'Agent’s style guide'],
      ['Icon packs'],
    ])
  })

  it('say which tab holds a part, and none for a word that is no part', () => {
    expect([tabOf('pointer'), tabOf('zoneWalls'), tabOf('agentStyle')]).toEqual(['mouse', 'look', 'agent'])
    expect(tabOf('packs')).toBeUndefined()
  })
})
