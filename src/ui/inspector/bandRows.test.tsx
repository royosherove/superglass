// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { REVERSE_TITLE } from '../../commands/reverseConnectors'
import { BAND_STRAIGHT, BEND_ROW, SEVERAL_BARS, THICKNESS, THICKNESS_HINT } from '../../commands/defs/sankeyWords'
import { createEdge, createNode } from '../../model/defaults'
import { withSankey } from '../../model/sankey'
import { budget, sankeyRecord } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { Inspector } from '../Inspector'
import { ShapeOptionsDialog } from '../shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../shapeOptions/store'
import { CONNECTOR_PART } from './connectorParts'
import type { ConnectorPartId } from './connectorParts'
import { reverseEdges, setEdgeRouting, setEndSide } from './edits'
import { forgetFolds } from './folds'
import { NO_TEXT_BACKGROUND } from './lineTextColours'

/**
 * WHAT THE OPTIONS OF A BAND OF A SANKEY HOLD, in the right bar and in the dialog alike, on the real stores: the
 * budget of the model's tests in dollars, with one plain connector between two shapes beside it. A band shows
 * what a band reads; a plain connector, alone or picked with a band, shows every field it showed before.
 */

const BAND = 'e-Salary-Budget'
const OTHER = 'e-Other-Budget'
const OUT = 'e-Budget-Rent'
const FOOD = 'e-Budget-Food'
const PLAIN = 'plain'

function drawing(): ArchDocument {
  const doc = withSankey(budget(), { ...sankeyRecord(), unit: '$' })
  const layerId = doc.layers[0].id
  doc.nodes.left = createNode({ id: 'left', layerId, kind: 'box', x: 0, z: 900, label: 'Left' })
  doc.nodes.right = createNode({ id: 'right', layerId, kind: 'box', x: 400, z: 900, label: 'Right' })
  doc.edges[PLAIN] = createEdge({ id: PLAIN, source: 'left', target: 'right' })
  return doc
}

const VIEWS = ['the right bar', 'the dialog'] as const
type View = (typeof VIEWS)[number]

/** What a part shows: the names of its fields, of the controls that name themselves, and of its buttons, and all its text. */
interface Shown {
  fields: string[]
  controls: string[]
  buttons: string[]
  text: string
}

const edge = (id: ID) => useDoc.getState().doc.edges[id]

/** The part of the selected connectors as a view draws it; in the dialog under whichever tab holds it. */
function shown(view: View, part: ConnectorPartId, edgeIds: ID[]): Shown {
  const root = view === 'the right bar' ? mount(<Inspector />) : mount(<ShapeOptionsDialog />)
  act(() => useUI.getState().select({ nodeIds: [], edgeIds }))
  let at: Element | null
  if (view === 'the right bar') {
    at = root.querySelector(`[data-part~="${part}"]`)
  } else {
    act(() => openShapeOptions())
    const dialog = document.querySelector<HTMLElement>('[data-testid="shape-options"]')!
    at = dialog.querySelector(`[data-part~="${part}"]`)
    for (const tab of [...dialog.querySelectorAll<HTMLElement>('[role="tab"]')]) {
      if (at) break
      act(() => tab.click())
      at = dialog.querySelector(`[data-part~="${part}"]`)
    }
  }
  if (!at) throw new Error(`${view} draws no part ${part}.`)
  const texts = (selector: string): string[] => [...at.querySelectorAll(selector)].map((el) => el.textContent ?? '')
  return {
    fields: texts('.k-field__label'),
    controls: [...at.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label') ?? ''),
    buttons: texts('button').filter((words) => words !== ''),
    text: at.textContent ?? '',
  }
}

let stopSync: () => void

/** Writes a bend on these connectors, as a pull of their dots leaves it. */
const bend = (bows: Record<ID, number>): void => act(() => useDoc.getState().apply((draft) => void Object.entries(bows).forEach(([id, bow]) => (draft.edges[id].bow = bow))))

/** What the row "Bend" of Look says of these bands, shown anew: a row of words between its name and the next row, with no control and no button of its own. */
function bendRow(view: View, edgeIds: ID[]): string {
  unmountAll()
  const look = shown(view, CONNECTOR_PART.line, edgeIds)
  expect([look.fields, look.controls, look.buttons]).toEqual([[BEND_ROW, THICKNESS], [], [REVERSE_TITLE]])
  return look.text.slice(BEND_ROW.length).split(THICKNESS)[0]
}

beforeEach(() => {
  prepare()
  forgetFolds()
  forgetShapeOptions()
  useDoc.getState().setDocument(drawing())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, editing: null, dialog: null })
  stopSync = startStoreSync()
})
afterEach(() => {
  unmountAll()
  stopSync()
})

/** What a plain connector shows in each part, as before bands had options of their own: fields, named controls, buttons. */
const PLAIN_SHOWS: Record<'line' | 'ends' | 'flow', Omit<Shown, 'text'>> = {
  line: {
    fields: ['Path', 'Line', 'Dashes', 'Trusts', 'Start head', 'End head', 'Text size', 'Text colours', 'Opacity'],
    controls: ['Right-angled', 'Straight', 'Curved: one bow where the two ends face each other, rounded corners elsewhere', 'Line colour: Auto', 'Line width', 'Solid', 'Dashed', 'Dotted', 'Text size', 'Text colour: Auto', 'Text background: Auto', NO_TEXT_BACKGROUND],
    buttons: ['AAuto', 'None', 'Arrow', 'A', 'A', REVERSE_TITLE],
  },
  ends: {
    fields: ['Starts at', 'Side', 'Ends at', 'Side'],
    controls: ['Starts at Left', 'Side of the shape the connector starts at', 'Position of the start along that side', 'Ends at Right', 'Side of the shape the connector ends at', 'Position of the end along that side'],
    buttons: ['Automatic', 'Automatic', 'Attach ends automatically'],
  },
  flow: {
    fields: ['Carries data', 'Speed', 'Weight', 'Packet colour', 'Packet size'],
    controls: ['Carries data', 'Speed', 'Weight', 'Packet colour: Auto', 'Packet size'],
    buttons: ['AAuto'],
  },
}

const PARTS = [
  ['line', CONNECTOR_PART.line],
  ['ends', CONNECTOR_PART.ends],
  ['flow', CONNECTOR_PART.flow],
] as const

describe.each(VIEWS)('the options of a band of a Sankey in %s', (view) => {
  it('say under Look that it is straight and that its thickness is its amount, with the amount in its unit and how to change it, and offer its direction and nothing of a line', () => {
    const look = shown(view, CONNECTOR_PART.line, [BAND])
    expect(look.fields).toEqual([BEND_ROW, THICKNESS])
    expect(look.text).toBe(`${BEND_ROW}${BAND_STRAIGHT}${THICKNESS}Its amount, $80.${THICKNESS_HINT}${REVERSE_TITLE}`)
    expect(look.controls).toEqual([])
    expect(look.buttons).toEqual([REVERSE_TITLE])
  })

  it('say under Look the bend that its connector says, in a row that takes no typing and has no button, with whether the picture shows it', () => {
    bend({ [FOOD]: 30, [BAND]: -30 })
    expect(bendRow(view, [FOOD])).toBe('30')
    // The widest band is too wide for its run to bend: its connector says a bend that the picture does not show.
    expect(bendRow(view, [BAND])).toBe('-30, not drawn now')
  })

  it('name under Ends the bar at each end, with no side, no place along it and no automatic attaching to choose', () => {
    const ends = shown(view, CONNECTOR_PART.ends, [BAND])
    expect(ends.fields).toEqual(['Starts at', 'Ends at'])
    expect(ends.controls).toEqual(['Starts at Salary', 'Ends at Budget'])
    expect(ends.buttons).toEqual([])
    expect(ends.text).toBe('Starts atSalaryEnds atBudget')
  })

  it('keep under Data flow whether it carries data and the colour of what it carries, with no speed, weight or size', () => {
    const flow = shown(view, CONNECTOR_PART.flow, [BAND])
    expect(flow.fields).toEqual(['Carries data', 'Packet colour'])
    expect(flow.controls).toEqual(['Carries data', 'Packet colour: Auto'])
  })

  it.each(PARTS)('leave a plain connector of the same drawing every field, control and button of %s that it had', (name, part) => {
    const { text: _text, ...plain } = shown(view, part, [PLAIN])
    expect(plain).toEqual(PLAIN_SHOWS[name])
  })
})

describe('the options of several bands in the right bar', () => {
  const view = 'the right bar'

  it('say the bend that the bands share, and Mixed where they differ', () => {
    bend({ [FOOD]: 30 })
    expect(bendRow(view, [FOOD, OUT])).toBe('Mixed')
    bend({ [OUT]: 30 })
    expect(bendRow(view, [FOOD, OUT])).toBe('30')
  })

  it('say the amount that the bands share, and none where their amounts differ', () => {
    expect(shown(view, CONNECTOR_PART.line, ['e-Budget-Travel', 'e-Budget-Fun']).text).toContain('Its amount, $15.')
    unmountAll()
    expect(shown(view, CONNECTOR_PART.line, [BAND, OTHER]).text).toBe(`${BEND_ROW}${BAND_STRAIGHT}${THICKNESS}Its amount.${THICKNESS_HINT}${REVERSE_TITLE}`)
  })

  it('name the bar that the bands share at an end, and say where they are on several', () => {
    expect(shown(view, CONNECTOR_PART.ends, [BAND, OTHER]).text).toBe(`Starts at${SEVERAL_BARS}Ends atBudget`)
    unmountAll()
    expect(shown(view, CONNECTOR_PART.ends, [BAND, OUT]).text).toBe(`Starts at${SEVERAL_BARS}Ends at${SEVERAL_BARS}`)
  })

  it.each(PARTS)('are the fields of a plain connector in %s while a plain connector is picked with a band', (name, part) => {
    const { fields } = shown(view, part, [BAND, PLAIN])
    expect(fields).toEqual(name === 'ends' ? ['Starts at', 'Ends at'] : PLAIN_SHOWS[name].fields)
  })
})

describe('what a band reads of a connector', () => {
  it('is not its path and not the side of an end: its Sankey lays both again, and a step of Undo would stand for nothing', () => {
    const before = { routing: edge(BAND).routing, source: edge(BAND).source }
    act(() => setEdgeRouting([BAND], 'straight'))
    act(() => setEndSide([BAND], 'source', 'n'))
    expect({ routing: edge(BAND).routing, source: edge(BAND).source }).toEqual(before)
    expect(undoSteps()).toBe(2)
  })

  it('is its direction: turned round, it starts at the bar where it ended', () => {
    act(() => reverseEdges([BAND]))
    expect([edge(BAND).source.nodeId, edge(BAND).target.nodeId]).toEqual(['Budget', 'Salary'])
  })
})
