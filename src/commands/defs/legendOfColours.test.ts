// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LEGEND_WORDS_MOST } from '../../api/colourLegendRows'
import { coloursStanding, legendsStanding } from '../../api/legendStanding'
import { applyOps, createFromOps } from '../../api/ops'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { commandHint, commandUnavailable } from '../meta'
import { getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { COLOUR_WORDS_MOST, coloursSaid, layLegend } from './legendOfLines'
import { COLOURS_COMMAND, COLOURS_HINT, COLOURS_TITLE, LEGEND_COMMAND, legendAdded, legendMadeAnew, NO_FILL_TO_LIST } from './legendOfLinesWords'
import { doc, resetApp, toasts, ui } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const SAID = [
  { colour: '#1fc8b8', words: 'We bake it' },
  { colour: '#dfe5ee', words: 'We buy it' },
]

/** A bakery of two shapes joined by one connector. */
const bakery = (): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addShape', kind: 'box', id: 'bread', label: 'Bread', style: { fill: 'teal' }, position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'box', id: 'milk', label: 'Milk', style: { fill: 'smoke' }, position: { x: 260, z: 0 } },
    { op: 'connect', from: 'milk', to: 'bread', id: 'pours' },
  ]).doc

const said = () => coloursStanding(doc(), doc().settings)
const linesListed = () => legendsStanding(doc()).shapes.filter((id) => id.includes('-sample-')).length

beforeAll(() => registerAllCommands())
beforeEach(() => void resetApp(bakery()))

describe('“Add a legend of the colours…”: the row', () => {
  it('opens its window, and lays nothing by itself', () => {
    expect(getCommand(COLOURS_COMMAND)).toMatchObject({ title: COLOURS_TITLE, group: 'Insert' })
    expect(runCommand(COLOURS_COMMAND)).toBe(true)
    expect([ui().dialog, useDoc.getState().past.length]).toEqual(['legendColours', 0])
  })

  it('is greyed in a diagram with no shape beside a text, and says why', () => {
    resetApp(createFromOps('Words', [{ op: 'addShape', kind: 'text', label: 'Later' }]).doc)
    expect([isEnabled(getCommand(COLOURS_COMMAND)!), commandUnavailable(COLOURS_COMMAND)]).toEqual([false, NO_FILL_TO_LIST])
  })

  it('says on its second line whether a legend says colours already', async () => {
    expect(commandHint(COLOURS_COMMAND)).toBe(COLOURS_HINT.first)
    await layLegend({ colours: SAID })
    expect(commandHint(COLOURS_COMMAND)).toBe(COLOURS_HINT.again)
  })
})

describe('a legend of the colours laid by hand', () => {
  it('is said in 120 letters at the most', () => {
    const most = { colours: 12, rows: 30, unlisted: 9999 }
    for (const saying of [legendAdded(most), legendMadeAnew(most, { stay: 60, connectorsGone: 9999, loopsGone: 999 })]) expect(saying.length, saying).toBeLessThanOrEqual(120)
  })

  it('is the drawing that the one operation answers, in one step of Undo', async () => {
    const before = doc()
    const answered = applyOps(before, [{ op: 'addLegend', layer: ui().activeLayerId, colours: { '#1fc8b8': 'We bake it', '#dfe5ee': 'We buy it' } }]).doc
    expect(await layLegend({ colours: SAID })).toBe(true)
    expect(JSON.stringify(flattenToRoot(doc()))).toBe(JSON.stringify(answered))
    expect(useDoc.getState().past).toHaveLength(1)
    expect(toasts()).toEqual([legendAdded({ colours: 2, rows: 0, unlisted: 0 })])
    expect(toasts()[0]).toBe('Legend added: 2 colours. Run the command again after you change colours.')
  })

  it('keeps its colours, with the words that a person typed over, where the legend of the lines is run after it', async () => {
    await layLegend({ colours: SAID })
    useDoc.getState().apply((draft) => void (draft.nodes['legend-1-text-1'].label = 'We bake it\nat night'))
    runCommand(LEGEND_COMMAND)
    await vi.waitFor(() => expect(linesListed()).toBe(1))
    expect(said().map(({ words }) => words)).toEqual(['We bake it at night', 'We buy it'])
    expect(toasts()).toContain(legendMadeAnew({ colours: 2, rows: 1, unlisted: 0 }, { stay: 0, connectorsGone: 0, loopsGone: 0 }))
    expect(toasts()).toContain('Legend made anew: 2 colours, 1 line style.')
  })

  it('lays nothing on a layer that is locked, and answers so', async () => {
    useDoc.getState().apply((draft) => void (draft.layers[0].locked = true))
    expect(await layLegend({ colours: SAID })).toBe(false)
    expect(legendsStanding(doc()).zones).toEqual([])
  })

  it('is handed on within the bound of the operation, whatever was typed', async () => {
    expect(COLOUR_WORDS_MOST).toBe(LEGEND_WORDS_MOST)
    await layLegend({ colours: SAID })
    useDoc.getState().apply((draft) => {
      draft.nodes['legend-1-text-1'].label = 'a'.repeat(200)
      draft.nodes['legend-1-text-2'].label = ' '
    })
    expect(coloursSaid(doc())).toEqual([{ colour: '#1fc8b8', words: 'a'.repeat(COLOUR_WORDS_MOST) }])
  })
})
