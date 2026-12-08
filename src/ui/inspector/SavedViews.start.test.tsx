// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canvasCommands } from '../../commands/defs/canvas'
import { splitDefs } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import type { CameraPose } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { SavedViews } from './SavedViews'

/**
 * The start view in the list of saved views: a sentence under the list names it, and every row has the button
 * "Open the drawing with this view", pressed on the start view.
 */

const POSE: CameraPose = { position: [0, 800, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }
const LABEL = 'Open the drawing with this view'

let host: HTMLDivElement
let root: Root

/** What the list says in words about the start view; null when it says nothing. */
const said = () => host.querySelector('.insp-note')?.textContent ?? null
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>(`button[aria-label^="${LABEL}"]`)]
const pressed = () => buttons().map((button) => button.getAttribute('aria-pressed') === 'true')
const marks = () => useDoc.getState().doc.views.map((view) => view.start === true)
const click = (button: HTMLButtonElement) => act(() => button.click())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  registerCommands(splitDefs(canvasCommands()))
  const doc = createDocument('Views')
  doc.nodes.n_a = createNode({ id: 'n_a', layerId: doc.layers[0].id })
  doc.views = [
    { id: 'v1', name: 'Overview', pose: POSE, start: true },
    { id: 'v2', name: 'Along the line', pose: POSE },
  ]
  useDoc.getState().setDocument(doc)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<SavedViews />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the start view in the list of saved views', () => {
  it('says in words which view is the start view', () => {
    expect(said()).toBe('“Overview” is the start view: the drawing opens with it.')
  })

  it('has the button in every row, pressed on the start view alone', () => {
    expect(pressed()).toEqual([true, false])
  })

  it('moves the mark to the row whose button is pressed: one mark only', () => {
    click(buttons()[1])
    expect(marks()).toEqual([false, true])
    expect(pressed()).toEqual([false, true])
    expect(said()).toBe('“Along the line” is the start view: the drawing opens with it.')
  })

  it('takes the mark off when the pressed button is pressed again', () => {
    click(buttons()[0])
    expect(marks()).toEqual([false, false])
    expect(pressed()).toEqual([false, false])
    expect(said()).toBeNull()
  })

  it('is one undo step each way', () => {
    click(buttons()[1])
    act(() => useDoc.getState().undo())
    expect(marks()).toEqual([true, false])
    act(() => useDoc.getState().redo())
    expect(marks()).toEqual([false, true])
  })

  it('marks a view of the diagram inside a shape, and says “this diagram” on the button and under the list', () => {
    act(() => {
      useDoc.getState().createSubDiagram('n_a')
      useDoc.getState().enterDiagram('n_a')
      useDoc.getState().saveView('Close up', POSE)
    })
    const inside = () => host.querySelector<HTMLButtonElement>('button[aria-label="Open this diagram with this view"]')
    expect(inside()?.disabled).toBe(false)
    click(inside()!)
    expect(marks()).toEqual([true])
    expect(said()).toBe('“Close up” is the start view: this diagram opens with it.')
  })
})
