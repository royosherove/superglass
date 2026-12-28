// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { canvasCommands } from '../../commands/defs/canvas'
import { viewCommands } from '../../commands/defs/view'
import { splitDefs } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { backgroundOf } from '../../model/backgroundOf'
import { createDocument, createNode } from '../../model/defaults'
import { withCanvasRun } from '../../model/fillRun'
import type { DocSettings } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { Inspector } from '../Inspector'
import { CANVAS_PICTURE } from './CanvasPictureRow'
import { SECOND_COLOUR } from './FillRunRow'

const LINEN = '#f4f1e8'
const COAL = '#14202e'
const PAPER = '#f3f5f9'

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const store = () => useDoc.getState()
const inner = () => Object.values(store().doc.diagrams!)[0].background
const field = (label: string) => [...host.querySelectorAll('.k-field')].find((one) => one.querySelector('.k-field__label')?.textContent === label)
const tick = () => field('Only this diagram')?.querySelector<HTMLInputElement>('input[role="switch"]')
const hint = () => field('Only this diagram')?.querySelector('.k-field__hint')?.textContent
const colourSaid = () => field('Canvas colour')?.querySelector('.k-colorfield')?.getAttribute('aria-label')?.toLowerCase().match(/#[0-9a-f]{6}$/)?.[0]
const note = () => host.querySelector('[data-testid="whole-document-note"]')?.textContent
const click = (element: Element | null | undefined) => act(() => element!.dispatchEvent(new MouseEvent('click', { bubbles: true })))

/** The Design tab over a linen drawing whose shed has a diagram inside, open or not, with a colour of its own or none. */
function mount(own: string | undefined, inside: boolean, words: (plain: DocSettings) => DocSettings = (plain) => plain): void {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const doc = createDocument('Works')
  const shed = createNode({ layerId: doc.layers[0].id, label: 'Shed' })
  store().setDocument({ ...doc, settings: words({ ...doc.settings, background: LINEN }), nodes: { [shed.id]: shed } })
  const id = store().createSubDiagram(shed.id, 'Inside the shed')!
  const { doc: made } = store()
  store().setDocument({ ...made, diagrams: { [id]: { ...made.diagrams![id], ...(own && { background: own }) } } })
  if (inside) store().enterDiagram(shed.id)
  registerCommands(splitDefs([...viewCommands(), ...canvasCommands()]))
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: store().doc.layers[0].id, editing: null, diagramTransition: null, toasts: [] })
  stopSync = startStoreSync()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<Inspector />))
}

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('the row "Only this diagram" of the Design tab', () => {
  it('is not there on the main diagram', () => {
    mount(COAL, false)
    expect([field('Only this diagram'), colourSaid()]).toEqual([undefined, LINEN])
  })

  it('turns on with the colour that is seen; the swatches then change this diagram alone, and off it shows the drawing again', () => {
    mount(undefined, true)
    expect([tick()!.checked, hint(), note()]).toEqual([false, undefined, 'These settings are for the whole document, “Works”: every diagram in it uses them. Saved views belong to this diagram.'])
    click(tick())
    expect([tick()!.checked, inner(), backgroundOf(store().doc), store().past.length]).toEqual([true, LINEN, LINEN, 1])
    expect(note()).toBe('Canvas colour is for this diagram alone. The other settings are for the whole document, “Works”: every diagram in it uses them. Saved views belong to this diagram.')
    click(field('Canvas colour')!.querySelector('[aria-label="Paper"]'))
    expect([inner(), store().doc.settings.background, colourSaid()]).toEqual([PAPER, LINEN, PAPER])
    click(tick())
    expect([tick()!.checked, inner(), colourSaid()]).toEqual([false, undefined, LINEN])
    expect(useUI.getState().toasts).toEqual([])
  })

  it('waits under a look and says what to choose first', () => {
    mount(COAL, true, (plain) => ({ ...plain, palette: 'dark' }))
    expect([tick()!.checked, tick()!.disabled, hint()]).toEqual([true, true, 'The look Dark colours every diagram: choose As drawn first'])
  })

  it('has the rows of the gradient and of the picture away while the diagram is drawn on its own colour', () => {
    const both = (plain: DocSettings): DocSettings => ({ ...withCanvasRun(plain, { from: '#204060', to: '#d0e8ff' }), backgroundPicture: 'f1' })
    mount(undefined, true, both)
    const rows = () => [field('Canvas colour')!.querySelector(`[aria-label^="${SECOND_COLOUR}"]`) !== null, field(CANVAS_PICTURE) !== undefined]
    expect(rows()).toEqual([true, true])
    click(tick())
    expect([rows(), colourSaid()]).toEqual([[false, false], backgroundOf(store().doc)])
    click(tick())
    expect(rows()).toEqual([true, true])
  })
})
