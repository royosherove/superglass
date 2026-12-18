// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { installHotkeys, runCommand } from '../../commands/registry'
import { besideOver, restBeside, showBesideSoon, viewStays } from '../../scene/stage/marked'
import { useUI } from '../../store/uiStore'
import ConnectToBody from './ConnectToBody'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../scene/stage/marked', () => ({ showBesideSoon: vi.fn(), restBeside: vi.fn(), besideOver: vi.fn(), viewStays: vi.fn() }))

/**
 * What the dialog of "Connect this shape to…" and "Select a shape by its name…" tells the stage
 * (scene/stage/marked.ts, which stands in here): which shape its highlighted row marks, that a shape was chosen,
 * and that it has gone. On the commands' small document: a, b and c on the base layer, m on the layer above.
 */

let uninstall = () => {}
let host: HTMLDivElement
let root: Root
/** What calls a mark's move off, one for each mark the stage was told of. */
let calledOff: Array<ReturnType<typeof vi.fn>>

function Mounted() {
  const ask = useUI((s) => (s.dialog === 'connectTo' || s.dialog === 'shapeByName' ? s.dialog : null))
  return ask ? <ConnectToBody key={ask} ask={ask} /> : null
}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = () => {}
  calledOff = []
  vi.mocked(showBesideSoon).mockImplementation(() => {
    const off = vi.fn()
    calledOff.push(off)
    return off
  })
  // The list counts as seen: an Enter that follows no typed name chooses the highlighted row.
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 1000))
  resetApp()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Mounted />))
  select(['a'])
  act(() => void runCommand('insert.connectTo'))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

const field = () => document.querySelector<HTMLInputElement>('[data-connect-to-search]')!
const press = (key: string) => act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))
const highlighted = () => document.getElementById(field().getAttribute('aria-activedescendant') ?? '')?.getAttribute('data-pick')
/** The shapes the stage was told are marked, in the order it was told. */
const marks = () => vi.mocked(showBesideSoon).mock.calls.map(([id]) => id)

describe('what the dialog of “Connect this shape to…” tells the stage', () => {
  it('names the highlighted row’s shape and the dialog it hangs in, and calls the last mark off when the highlight goes on', () => {
    const first = highlighted()
    expect(marks()).toEqual([first])
    expect(vi.mocked(showBesideSoon).mock.calls[0][1]()).toBe(document.querySelector('[role="dialog"]'))
    press('ArrowDown')
    expect(highlighted()).not.toBe(first)
    expect(marks()).toEqual([first, highlighted()])
    expect(calledOff[0]).toHaveBeenCalledTimes(1)
    expect(calledOff[1]).not.toHaveBeenCalled()
  })

  it('says which shape was chosen while the dialog still hangs, and that the dialog has gone', () => {
    const chosen = highlighted()
    let hung: Element | null = null
    vi.mocked(restBeside).mockImplementation((_id, dialog) => {
      hung = dialog && document.contains(dialog) && useUI.getState().dialog === 'connectTo' ? dialog : null
    })
    press('Enter')
    expect(vi.mocked(restBeside).mock.calls.map(([id]) => id)).toEqual([chosen])
    expect(hung).not.toBeNull()
    expect(useUI.getState().dialog).toBeNull()
    expect(calledOff.at(-1)).toHaveBeenCalledTimes(1)
    expect(besideOver).toHaveBeenCalledTimes(1)
  })

  it('says that the view stays before the chosen shape comes to rest and before the dialog has gone', () => {
    press('Enter')
    const said = (told: unknown): number => vi.mocked(told as typeof viewStays).mock.invocationCallOrder[0]
    expect(viewStays).toHaveBeenCalledTimes(1)
    expect(said(viewStays)).toBeLessThan(said(restBeside))
    expect(said(viewStays)).toBeLessThan(said(besideOver))
  })

  it('says that the dialog has gone when Escape closed it, and nothing was chosen', () => {
    act(() => useUI.getState().openDialog(null))
    expect(besideOver).toHaveBeenCalledTimes(1)
    expect(restBeside).not.toHaveBeenCalled()
    expect(viewStays).not.toHaveBeenCalled()
  })
})
