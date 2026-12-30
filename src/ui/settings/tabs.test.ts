import { describe, expect, it } from 'vitest'
import { KEPT_IN_THE_DRAWING } from './part'
import { SETTINGS_PARTS } from './parts'
import { resetLeaves, resetReaches, SETTINGS_TABS, tabOf, THIS_DRAWING_HEADING } from './tabs'
import type { TabLine } from './tabs'
import { THIS_DRAWING } from './words'

const headingOf = (id: string) => SETTINGS_PARTS.find((part) => part.id === id)?.title
/** A line of a tab in words: the heading of a part, or a heading with the headings of the parts behind it. */
const said = (line: TabLine) => (typeof line === 'string' ? headingOf(line) : [line.heading, ...line.parts.map(headingOf)])

/** The parts of "Look", behind a heading or not, top to bottom. */
const TEN_OF_LOOK = ['marker', 'zoneWalls', 'startEnd', 'layerNames', 'sheetFit', 'loopArch', 'drawingLook', 'shapeTextSize', 'lineTextSize', 'layerTextSize']

/**
 * How many things a person can set in each part: a list, a switch, a number, a field or a row of choices is one;
 * a button that resets, a picture, a fold and a search that narrows a list are none. The mouse: three gestures
 * and the scrolling. The marker and the flags: the switch and five rows each. The walls: the switch and the size.
 * The card: how long and where. The connections: agent, model, effort. How the app hears: when a spoken message
 * is sent. The voice: the switch and which voice.
 */
const SETTINGS_OF: Record<string, number> = {
  textSize: 1,
  typedLetters: 1,
  pointer: 4,
  cardStay: 2,
  marker: 6,
  zoneWalls: 2,
  startEnd: 6,
  layerNames: 1,
  sheetFit: 1,
  loopArch: 1,
  lineTextSize: 1,
  layerTextSize: 1,
  shapeTextSize: 1,
  drawingLook: 1,
  connections: 3,
  appHears: 1,
  agentVoice: 2,
  agentStyle: 1,
}

describe('the tabs of Settings', () => {
  it('hold every part of the list on exactly one tab', () => {
    expect(SETTINGS_TABS.flatMap((tab) => tab.parts).sort()).toEqual(SETTINGS_PARTS.map((part) => part.id).sort())
  })

  it('every part says how a person sees or hears what it does while they choose, but the typed letters, the connections, how the app hears and the style guide of the agent, which change nothing to see or hear; of the choices of "Look" that change the drawing, the drawing look shows on the stage beside the window and the other five in a picture in their rows', () => {
    const says = Object.fromEntries(SETTINGS_PARTS.map((part) => [part.id, part.preview]))
    expect(SETTINGS_PARTS.filter((part) => !part.preview).map((part) => part.id).sort()).toEqual(['agentStyle', 'appHears', 'connections', 'typedLetters'])
    expect([says.agentVoice, says.textSize, says.drawingLook]).toEqual(['sound', 'stage', 'stage'])
    expect(['lineTextSize', 'shapeTextSize', 'layerNames', 'sheetFit', 'loopArch'].map((id) => says[id])).toEqual(Array(5).fill('picture'))
  })

  it('are "General" with the interface text size first, then the typing on the drawing, the mouse and the card of a shape; "Look" with the marker first, then the zone walls, the flags, the heading "3D view" with the names of the layers, what a layer sheet fits and the arch of a loop behind it, and the heading "This drawing" with the drawing look and the text size on shapes and on lines behind it; "Agent" with the connections, how the app hears, read the agent’s answers aloud and the style guide; "Packs" with no part of the list', () => {
    expect(SETTINGS_TABS.map((tab) => [tab.title, ...tab.lines.map(said)])).toEqual([
      ['General', 'Interface text size', 'Typing on the drawing', 'Mouse and track pad', 'Card of a shape'],
      [
        'Look',
        'Marker on what is selected',
        'Zone walls',
        'Start and end flags',
        ['3D view', 'Layer names', 'A layer sheet fits', 'The arch of a loop is'],
        ['This drawing', 'Drawing look', 'Text size on shapes', 'Text size on lines', 'Text size on layer names'],
      ],
      ['Agent', 'Connections', 'How the app hears', 'Read the agent’s answers aloud', 'Agent’s style guide'],
      ['Packs'],
    ])
  })

  it('“Look” is five lines, and of its two headings “This drawing” alone says a sentence first behind it: that its three are saved with the drawing and that Undo takes a change back', () => {
    const look = SETTINGS_TABS[1].lines
    expect(look).toHaveLength(5)
    expect(look.flatMap((line) => (typeof line === 'string' ? [] : [[line.heading, line.says]]))).toEqual([
      ['3D view', undefined],
      ['This drawing', 'Saved with the drawing. Undo takes a change back.'],
    ])
  })

  it('name what the reset of a tab leaves: on “Look” the three behind “This drawing”, the heading whose line says so, and nothing on another tab; they are the parts of the list whose reset writes nothing', () => {
    expect(SETTINGS_TABS.map((tab) => resetLeaves(tab.id))).toEqual([[], ['drawingLook', 'shapeTextSize', 'lineTextSize', 'layerTextSize'], [], []])
    expect(SETTINGS_PARTS.filter((part) => part.reset === KEPT_IN_THE_DRAWING.reset).map((part) => part.id).sort()).toEqual([...resetLeaves('look')].sort())
  })

  it('say which tab holds a part, and none for a word that is no part', () => {
    expect([tabOf('textSize'), tabOf('pointer'), tabOf('zoneWalls'), tabOf('agentStyle')]).toEqual(['general', 'general', 'look', 'agent'])
    expect(tabOf('packs')).toBeUndefined()
  })

  it('say which tab holds a heading that is asked for by its id: "This drawing" stands on "Look"', () => {
    expect(tabOf(THIS_DRAWING_HEADING)).toBe('look')
    expect(SETTINGS_TABS.flatMap((tab) => tab.lines.flatMap((line) => (typeof line !== 'string' && line.id === THIS_DRAWING_HEADING ? [line.heading] : [])))).toEqual([THIS_DRAWING])
  })

  it('count a part behind a heading as a part of its tab: "Look" holds all ten, in the order they are drawn', () => {
    expect(SETTINGS_TABS[1].parts).toEqual(TEN_OF_LOOK)
    expect(TEN_OF_LOOK.map(tabOf)).toEqual(TEN_OF_LOOK.map(() => 'look'))
  })

  it('the reset of a foot reaches the parts of its own tab: on "General" the interface text size, the typing, the mouse and the card of a shape; on "Look" its ten; on "Agent" and "Packs", which have no reset, none', () => {
    expect(SETTINGS_TABS.map((tab) => [tab.title, resetReaches(tab.id)])).toEqual([
      ['General', ['textSize', 'typedLetters', 'pointer', 'cardStay']],
      ['Look', TEN_OF_LOOK],
      ['Agent', []],
      ['Packs', []],
    ])
  })

  it('hold the 18 parts of the list with their 36 settings, each on one tab: 4 parts with 8 settings on "General", 10 with 21 on "Look", 4 with 7 on "Agent", none on "Packs"', () => {
    expect(Object.keys(SETTINGS_OF).sort()).toEqual(SETTINGS_PARTS.map((part) => part.id).sort())
    const settingsOn = (parts: readonly string[]) => parts.reduce((sum, id) => sum + SETTINGS_OF[id], 0)
    expect(SETTINGS_TABS.map((tab) => [tab.parts.length, settingsOn(tab.parts)])).toEqual([[4, 8], [10, 21], [4, 7], [0, 0]])
    expect([SETTINGS_PARTS.length, settingsOn(SETTINGS_PARTS.map((part) => part.id))]).toEqual([18, 36])
  })
})
