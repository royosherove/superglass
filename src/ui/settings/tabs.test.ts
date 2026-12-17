import { describe, expect, it } from 'vitest'
import { SETTINGS_PARTS } from './parts'
import { resetReaches, SETTINGS_TABS, tabOf } from './tabs'
import type { TabLine } from './tabs'

const headingOf = (id: string) => SETTINGS_PARTS.find((part) => part.id === id)?.title
/** A line of a tab in words: the heading of a part, or a heading with the headings of the parts behind it. */
const said = (line: TabLine) => (typeof line === 'string' ? headingOf(line) : [line.heading, ...line.parts.map(headingOf)])

describe('the tabs of Settings', () => {
  it('hold every part of the list on exactly one tab', () => {
    expect(SETTINGS_TABS.flatMap((tab) => tab.parts).sort()).toEqual(SETTINGS_PARTS.map((part) => part.id).sort())
  })

  it('are "Mouse" with the mouse, the typed letters and the card of a shape; "Look" with the text size first, then the heading "Text sizes in this drawing" with the text size on lines and on shapes behind it, the drawing look, the marker, the zone walls, the flags, and the heading "In the 3D view" with the names of the layers, what a layer sheet fits and the arch of a loop behind it; "Agent" with the connections, the agent’s voice and the style guide; "Icon packs" with no part of the list', () => {
    expect(SETTINGS_TABS.map((tab) => [tab.title, ...tab.lines.map(said)])).toEqual([
      ['Mouse', 'Mouse and track pad', 'Typed letters', 'Card of a shape'],
      [
        'Look',
        'Interface text size',
        ['Text sizes in this drawing', 'Text size on lines in this drawing', 'Text size on shapes in this drawing'],
        'Drawing look',
        'Marker on what is selected',
        'Zone walls',
        'Start and end flags',
        ['In the 3D view', 'Layer names when sheets are hidden', 'In 3D, a layer sheet fits', 'In 3D, the arch of a loop is'],
      ],
      ['Agent', 'Connections', 'The agent’s voice', 'Agent’s style guide'],
      ['Icon packs'],
    ])
  })

  it('say which tab holds a part, and none for a word that is no part', () => {
    expect([tabOf('pointer'), tabOf('zoneWalls'), tabOf('agentStyle')]).toEqual(['mouse', 'look', 'agent'])
    expect(tabOf('packs')).toBeUndefined()
  })

  it('count a part behind a heading as a part of its tab: "Look" holds all ten, in the order they are drawn, and its reset reaches all ten', () => {
    const ten = ['textSize', 'lineTextSize', 'shapeTextSize', 'drawingLook', 'marker', 'zoneWalls', 'startEnd', 'layerNames', 'sheetFit', 'loopArch']
    expect(ten.map(tabOf)).toEqual(ten.map(() => 'look'))
    expect(resetReaches('look')).toEqual(ten)
  })
})
