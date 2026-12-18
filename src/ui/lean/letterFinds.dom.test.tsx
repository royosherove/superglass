// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, sampleDocument, toasts, ui } from '../../commands/defs/testkit'
import { installHotkeys, runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, layDoors } from '../chrome/leanStands'
import { BY_NAME } from '../connectTo/commands'
import { startLeanCommands } from './leanCommands'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * A letter typed on the drawing while letters find a shape, in the simple UI: the app's own key handler and
 * commands, the dialog “Go to” as the app mounts it with its body still on its way, and a stand-in for the door
 * of the list of shapes, which counts what it is handed.
 */

const react = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }

let host: HTMLDivElement
let root: Root
let uninstall = () => {}
/** What the door of the list of shapes was handed, press by press. */
let shapesAsked: Array<string | undefined> = []
let openings = 0

const search = () => document.querySelector<HTMLInputElement>('[data-connect-to-search]')
const names = () => [...document.querySelectorAll('[data-connect-to] .pick__name')].map((name) => name.textContent)

/**
 * A key pressed on the drawing as the browser tells it, outside React's `act`: only what the app itself draws at
 * once is drawn before the next key, as between two keys of a fast hand.
 */
function key(letter: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: letter, code: `Key${letter.toUpperCase()}`, bubbles: true, cancelable: true })
  react.IS_REACT_ACT_ENVIRONMENT = false
  document.body.dispatchEvent(event)
  react.IS_REACT_ACT_ENVIRONMENT = true
  return event
}

/** Lets the body of the dialog arrive. */
async function bodyComes(): Promise<void> {
  await act(async () => {
    await import('../connectTo/ConnectToBody')
    await new Promise((done) => setTimeout(done, 0))
  })
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
  registerAllCommands()
  startLeanCommands()
})

beforeEach(async () => {
  react.IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  startShell('lean')
  chooseTypedLetters('find')
  shapesAsked = []
  layDoors({ shapes: (text) => void shapesAsked.push(text) })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  // React keeps a fetched body for good: each row takes the mount's module afresh, so its body is on its way at the first key.
  const fresh = (await import(/* @vite-ignore */ `../connectTo/ConnectToDialog?finds=${++openings}`)) as typeof import('../connectTo/ConnectToDialog')
  act(() => root.render(<fresh.ConnectToDialog />))
  uninstall = installHotkeys(window)
})

afterEach(() => {
  uninstall()
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
  layDoors({ shapes: undefined })
  resetTypedLetters()
  startShell(null)
  asWhereNoFolderCame()
})

describe('a letter typed on the drawing where letters find a shape', () => {
  it('opens “Go to” with the letter in its field and runs no shortcut; the dialog is drawn before the key is over, so the second key of a fast hand is the field’s, and the shape that the two letters name is the one listed', async () => {
    const [drawing, tool] = [doc(), ui().tool]
    const [first, second] = [key('c'), key('l')]
    expect([ui().dialog, first.defaultPrevented, second.defaultPrevented]).toEqual(['shapeByName', true, true])
    await bodyComes()
    expect(search()?.value).toBe('cl')
    expect(names()).toEqual(['Client'])
    expect([doc() === drawing, ui().tool === tool, shapesAsked, toasts()]).toEqual([true, true, [], []])
  })

  it('keeps the letter for that one opening: the dialog opened next by its own command begins empty', async () => {
    key('c')
    await bodyComes()
    expect(search()?.value).toBe('c')
    act(() => useUI.getState().openDialog(null))
    act(() => void runCommand(BY_NAME))
    expect(search()?.value).toBe('')
  })

  it.each([
    ['the drawing has no shape', () => void resetApp({ ...sampleDocument(), nodes: {}, edges: {} })],
    ['every shape is on a hidden layer', () => doc().layers.forEach((layer) => useDoc.getState().updateLayer(layer.id, { visible: false }))],
  ])('where %s there is nothing to go to: each of five letters is handed to the door of the list of shapes, no dialog opens and nothing is said', (_where, lay) => {
    lay()
    const pressed = [...'store'].map((letter) => key(letter).defaultPrevented)
    expect([ui().dialog, shapesAsked, toasts(), pressed]).toEqual([null, ['s', 't', 'o', 'r', 'e'], [], Array(5).fill(true)])
  })

  it('where nothing can be gone to and the list of shapes has no door, the letter does nothing: no dialog, no message, and the press is left as it is', () => {
    doc().layers.forEach((layer) => useDoc.getState().updateLayer(layer.id, { visible: false }))
    layDoors({ shapes: undefined })
    expect([key('s').defaultPrevented, ui().dialog, toasts()]).toEqual([false, null, []])
  })
})
