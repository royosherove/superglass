import { describe, expect, it } from 'vitest'
import { KEPT_IN_THE_DRAWING } from './part'
import { SETTINGS_PARTS } from './parts'
import { resetLeaves, resetReaches, SETTINGS_TABS, tabOf, THIS_DRAWING_HEADING } from './tabs'
import type { TabLine } from './tabs'
import { THIS_DRAWING } from './words'

const headingOf = (id: string) => SETTINGS_PARTS.find((part) => part.id === id)?.title
/** A line of a tab in words: the heading of a part, or a heading with the headings of the parts behind it. */
const said = (line: TabLine) => (typeof line === 'string' ? headingOf(line) : [line.heading, ...line.parts.map(headingOf)])

/**
 * THE LAYOUT OF SETTINGS, TYPED HERE AND NOWHERE ELSE: the word of each tab, then its lines top to bottom, each the
 * heading of a part, or a heading with the headings of the parts behind it. A new part is one line of it.
 */
const LAYOUT: [tab: string, ...lines: (string | string[])[]][] = [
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
]
/** The headings of a tab's parts as the layout has them, behind a heading or not, top to bottom. */
const partsLaidOn = (tab: string): string[] => {
  const [, ...lines] = LAYOUT.find(([word]) => word === tab)!
  return lines.flatMap((line) => (typeof line === 'string' ? [line] : line.slice(1)))
}
/** The headings of the parts that the layout has behind a heading of "Look". */
const laidBehind = (heading: string): string[] => LAYOUT[1].flatMap((line) => (Array.isArray(line) && line[0] === heading ? line.slice(1) : []))

describe('the tabs of Settings', () => {
  it('hold every part of the list on exactly one tab', () => {
    expect(SETTINGS_TABS.flatMap((tab) => tab.parts).sort()).toEqual(SETTINGS_PARTS.map((part) => part.id).sort())
  })

  it('every part says how a person sees or hears what it does while they choose, but the typed letters, the connections, how the app hears and the style guide of the agent, which change nothing to see or hear; of the choices of "Look" that stand behind a heading, the drawing look shows on the stage beside the window and every other in a picture in its rows', () => {
    const says = Object.fromEntries(SETTINGS_PARTS.map((part) => [part.id, part.preview]))
    expect(SETTINGS_PARTS.filter((part) => !part.preview).map((part) => part.id).sort()).toEqual(['agentStyle', 'appHears', 'connections', 'typedLetters'])
    expect([says.agentVoice, says.textSize, says.drawingLook]).toEqual(['sound', 'stage', 'stage'])
    const behind = SETTINGS_TABS[1].lines.flatMap((line) => (typeof line === 'string' ? [] : line.parts))
    expect(behind.filter((id) => says[id] !== 'picture')).toEqual(['drawingLook'])
  })

  it('stand in the order of the layout, each with its lines, and each heading with the parts behind it', () => {
    expect(SETTINGS_TABS.map((tab) => [tab.title, ...tab.lines.map(said)])).toEqual(LAYOUT)
  })

  it('of the headings of “Look” that hold parts, “This drawing” alone says a sentence first behind it: that they are saved with the drawing and that Undo takes a change back', () => {
    expect(SETTINGS_TABS[1].lines.flatMap((line) => (typeof line === 'string' ? [] : [[line.heading, line.says]]))).toEqual([
      ['3D view', undefined],
      ['This drawing', 'Saved with the drawing. Undo takes a change back.'],
    ])
  })

  it('name what the reset of a tab leaves: on “Look” those behind “This drawing”, the heading whose line says so, and nothing on another tab; they are the parts of the list whose reset writes nothing', () => {
    expect(SETTINGS_TABS.map((tab) => resetLeaves(tab.id).map(headingOf))).toEqual([[], laidBehind('This drawing'), [], []])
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

  it('count a part behind a heading as a part of its tab, in the order they are drawn, and every part is found on its tab', () => {
    expect(SETTINGS_TABS.map((tab) => tab.parts.map(headingOf))).toEqual(LAYOUT.map(([tab]) => partsLaidOn(tab)))
    for (const tab of SETTINGS_TABS) expect(tab.parts.filter((id) => tabOf(id) !== tab.id), tab.id).toEqual([])
  })

  it('the reset of a foot reaches the parts of its own tab: all of them on "General" and on "Look"; on "Agent" and "Packs", which have no reset, none', () => {
    expect(SETTINGS_TABS.map((tab) => [tab.title, resetReaches(tab.id).map(headingOf)])).toEqual([
      ['General', partsLaidOn('General')],
      ['Look', partsLaidOn('Look')],
      ['Agent', []],
      ['Packs', []],
    ])
  })
})
