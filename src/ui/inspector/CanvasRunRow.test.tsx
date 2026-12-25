// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { canvasCommands } from '../../commands/defs/canvas'
import { ADD_CANVAS_GRADIENT, CANVAS_GRADIENT_COMMAND, canvasIsOfTheLook, REMOVE_CANVAS_GRADIENT } from '../../commands/defs/canvasGradientWords'
import { splitDefs } from '../../commands/meta'
import { getCommand, registerCommands } from '../../commands/registry'
import { lookGround } from '../../look/palette'
import { BACKGROUNDS, createDocument } from '../../model/defaults'
import { canvasRun, FILL_DIRECTIONS, withCanvasRun } from '../../model/fillRun'
import type { FillDirection } from '../../model/fillRun'
import type { DocSettings } from '../../model/types'
import { CANVAS_COLOUR } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { Inspector } from '../Inspector'
import { LOOK_NAMES } from '../look/words'
import { FIRST_COLOUR, GRADIENT_DIRECTION, SECOND_COLOUR } from './FillRunRow'

const SHORE = '#E8F1F2'
const DEEP = '#204060'
const FOAM = '#D0E8FF'
/** The row "Canvas colour" of a canvas of one colour as it stood before it showed a gradient: its markup to the letter. */
const TODAY = '<div class="k-field k-field--stack"><span class="k-field__label">Canvas colour</span><div class="k-field__control"><div class="k-row insp-swatches" style="--k-gap: var(--sp-2); align-items: center; justify-content: flex-start;"><button type="button" class="k-swatch" aria-label="Blueprint" aria-pressed="false" style="--k-swatch: #0f2440;" data-k-control=""></button><button type="button" class="k-swatch k-swatch--light" aria-label="Paper" aria-pressed="false" style="--k-swatch: #f3f5f9;" data-k-control=""></button><button type="button" class="k-swatch" aria-label="Graphite" aria-pressed="false" style="--k-swatch: #1b1e24;" data-k-control=""></button><button type="button" class="k-swatch k-swatch--light" aria-label="White" aria-pressed="false" style="--k-swatch: #ffffff;" data-k-control=""></button><button type="button" class="k-swatch" aria-label="Black" aria-pressed="false" style="--k-swatch: #000000;" data-k-control=""></button><button type="button" class="k-colorfield k-colorfield--value" aria-label="Canvas colour: #E8F1F2" data-k-control="" aria-haspopup="dialog" aria-expanded="false"><span class="k-chip k-chip--light" style="--k-swatch: #E8F1F2;" aria-hidden="true"></span><span class="k-colorfield__text">#E8F1F2</span></button></div></div></div>'

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const settings = () => useDoc.getState().doc.settings
const steps = () => useDoc.getState().past.length
const click = (element: Element | null | undefined) => act(() => element?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
const canvasRow = () => [...host.querySelectorAll('.k-field')].find((field) => field.querySelector('.k-field__label')?.textContent === CANVAS_COLOUR)
/** The markup of the row, with the ids that React makes for a label and a hint left out: they follow the place of the row in the panel. */
const markup = () => canvasRow()?.outerHTML.replace(/ (id|aria-labelledby|aria-describedby)="[^"]*"/g, '')
const buttons = () => [...(canvasRow()?.querySelectorAll('button') ?? [])]
const field = (label: string) => canvasRow()?.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`)
/** Chooses a ready colour of the canvas in a colour field of the row: the palette stays open after a choice. */
function choose(label: string, swatch: { name: string }): void {
  if (field(label)?.getAttribute('aria-expanded') !== 'true') click(field(label))
  click(document.querySelector(`[role="radiogroup"][aria-label="${label}"] [role="radio"][aria-label="${swatch.name}"]`))
}
const arrows = () => [...(canvasRow()?.querySelectorAll<HTMLButtonElement>(`[role="radiogroup"][aria-label="${GRADIENT_DIRECTION}"] [role="radio"]`) ?? [])]
const arrow = (direction: FillDirection) => arrows()[FILL_DIRECTIONS.indexOf(direction)]
const marked = () => FILL_DIRECTIONS.filter((_direction, at) => arrows()[at]?.getAttribute('aria-checked') === 'true')
const remove = () => canvasRow()?.querySelector<HTMLButtonElement>(`button[aria-label="${REMOVE_CANVAS_GRADIENT}"]`)
const said = (control: Element | null | undefined) => control?.getAttribute('aria-label') ?? ''
const hint = () => canvasRow()?.querySelector('.k-field__hint')?.textContent
const waiting = () => buttons().filter((button) => button.disabled).map(said)

/** A lagoon with no shape, its canvas saying these words, and the Design tab of the drawing mounted over it. */
function mount(words: (plain: DocSettings) => DocSettings = (plain) => plain, appMode: 'basic' | 'factory' = 'basic'): void {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  const drawing = createDocument('Lagoon')
  drawing.settings = words({ ...drawing.settings, background: SHORE })
  useDoc.getState().setDocument(drawing)
  registerCommands(splitDefs(canvasCommands()))
  useUI.setState({ appMode, selection: { nodeIds: [], edgeIds: [] }, activeLayerId: useDoc.getState().doc.layers[0].id, editing: null, diagramTransition: null })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Inspector />))
}
const running = (direction?: string) => (plain: DocSettings): DocSettings => ({ ...withCanvasRun(plain, { from: DEEP, to: FOAM }), ...(direction ? { backgroundDirection: direction } : {}) })

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('the row Canvas colour of the Design tab', () => {
  it.each(['basic', 'factory'] as const)('on a canvas of one colour is the row as it stood, to the letter: %s', (appMode) => {
    mount(undefined, appMode)
    expect(markup()).toBe(TODAY)
  })

  it.each(['basic', 'factory'] as const)('while the canvas runs shows its two colours as six digits, four arrows with one marked and Remove, and no ready colour: %s', (appMode) => {
    mount(running('right'), appMode)
    expect([said(field(FIRST_COLOUR)), said(field(SECOND_COLOUR))]).toEqual([`${FIRST_COLOUR}: ${DEEP}`, `${SECOND_COLOUR}: ${FOAM}`])
    expect([buttons().length, arrows().length, marked(), remove()?.textContent, hint()]).toEqual([7, 4, ['right'], 'Remove', undefined])
    // Seven controls, each with a name that a screen reader says, and no swatch outside the two fields.
    expect(buttons().map(said).filter((name) => name.length > 0)).toHaveLength(7)
    expect(new Set(buttons().map(said)).size).toBe(7)
    expect(canvasRow()?.querySelectorAll('.k-swatch').length).toBe(0)
  })

  it('marks the arrow down for a direction word that this build does not know', () => {
    mount(running('spiral'))
    expect(marked()).toEqual(['down'])
  })

  it('a change of the first colour writes that end and the background in one step and leaves the second end to the letter', () => {
    mount(running())
    const before = steps()
    choose(FIRST_COLOUR, BACKGROUNDS[0])
    expect([settings().backgroundFrom, settings().backgroundTo, steps() - before]).toEqual([BACKGROUNDS[0].color, FOAM, 1])
    expect(canvasRun(settings())).toMatchObject({ stops: [{ color: BACKGROUNDS[0].color.toLowerCase() }, { color: FOAM.toLowerCase() }] })
    choose(SECOND_COLOUR, BACKGROUNDS[1])
    expect([settings().backgroundFrom, settings().backgroundTo]).toEqual([BACKGROUNDS[0].color, BACKGROUNDS[1].color])
    expect(canvasRun(settings())).toBeDefined()
  })

  it('the arrow to the right writes the word right, and the arrow down leaves no key', () => {
    mount(running())
    click(arrow('right'))
    expect([settings().backgroundDirection, marked()]).toEqual(['right', ['right']])
    click(arrow('down'))
    expect(['backgroundDirection' in settings(), marked(), settings().backgroundFrom, settings().backgroundTo]).toEqual([false, ['down'], DEEP, FOAM])
  })

  it('Remove gives the first colour as it was written, and the row is the row of a canvas of one colour again', () => {
    mount(running('left'))
    click(remove())
    expect([settings().background, 'backgroundFrom' in settings(), 'backgroundTo' in settings(), 'backgroundDirection' in settings()]).toEqual([DEEP, false, false, false])
    expect([canvasRow()?.querySelectorAll('.k-swatch').length, buttons().length, said(field(CANVAS_COLOUR)), arrows().length]).toEqual([BACKGROUNDS.length, BACKGROUNDS.length + 1, `${CANVAS_COLOUR}: ${DEEP}`, 0])
  })

  it('where the canvas runs on the ground of a look, the two colours and Remove wait with the sentence of the command, and the arrows do not', () => {
    // A file whose two ends have the ground of the look as their middle: the canvas runs and the command waits.
    const ground = lookGround('dark')
    mount((plain) => ({ ...plain, palette: 'dark', background: ground, backgroundFrom: ground, backgroundTo: ground }))
    expect(canvasRun(settings())).toBeDefined()
    expect([getCommand(CANVAS_GRADIENT_COMMAND)?.title, hint()]).toEqual([REMOVE_CANVAS_GRADIENT, canvasIsOfTheLook(LOOK_NAMES.dark, LOOK_NAMES.none)])
    expect(waiting().map((name) => name.split(':')[0])).toEqual([FIRST_COLOUR, SECOND_COLOUR, REMOVE_CANVAS_GRADIENT])
    const before = useDoc.getState().doc
    click(remove())
    expect(useDoc.getState().doc).toBe(before)
    click(arrow('up'))
    expect([settings().backgroundDirection, settings().background]).toEqual(['up', ground])
  })

  it('a ready colour chosen on a canvas that runs shows one colour, the command reads that it adds, and Undo brings the run back', () => {
    mount(running())
    act(() => useDoc.getState().updateSettings({ background: BACKGROUNDS[2].color }))
    expect([canvasRun(settings()), buttons().length > 7, getCommand(CANVAS_GRADIENT_COMMAND)?.title, settings().backgroundFrom]).toEqual([undefined, false, ADD_CANVAS_GRADIENT, DEEP])
    expect(field(FIRST_COLOUR)).toBeNull()
    act(() => useDoc.getState().undo())
    expect([canvasRun(settings()) !== undefined, said(field(FIRST_COLOUR)), getCommand(CANVAS_GRADIENT_COMMAND)?.title]).toEqual([true, `${FIRST_COLOUR}: ${DEEP}`, REMOVE_CANVAS_GRADIENT])
  })
})
