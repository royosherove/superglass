// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { closeLabel, RENAME_BY_DOUBLE_CLICK } from '../../docTabs/words'
import { NAME } from '../../name.mjs'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { noteWorkspaceLeft } from '../../persistence/opened'
import { diagram, edit } from '../../persistence/testing/app'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { disconnectFromWorkspace } from '../../remote/sync'
import { aMoment, diagramAt, link, thingsSettle, workspace } from '../../remote/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { handsIn } from '../../tutorials/waiting'
import { DocumentTitle } from '../chrome/DocumentTitle'
import { HOVER_DELAY } from '../kit/Tooltip'
import { docTabCommands, TABS } from './commands'
import { inNewTab } from './openTabs'
import { useDocTabs } from './store'
import { DocTabs } from './Strip'
import { freshPage, open, openChanged, settled, tabNames } from './testkit'

/**
 * A double click on a tab renames its diagram where the name stands: the strip of open diagrams and the title of
 * the top bar are drawn together, as the window has them.
 */

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const ids = docTabCommands().map((command) => command.id)

const fields = () => [...host.querySelectorAll<HTMLInputElement>('input[aria-label="Diagram name"]')]
const tabField = () => fields().find((field) => field.closest('.doc-tabs')) ?? null
const topField = () => fields().find((field) => field.closest('.chrome-title')) ?? null
const title = () => host.querySelector<HTMLButtonElement>('.chrome-title__name')
const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('button.doc-tabs__name')]
const tab = (name: string) => tabs().find((one) => one.textContent === name)!
const cross = (name: string) => host.querySelector<HTMLButtonElement>(`.doc-tabs__close[aria-label="${closeLabel(name)}"]`)!
const plus = () => host.querySelector<HTMLButtonElement>('.doc-tabs__new')!
/** A person's act and what it asks for, drawn. */
const doing = async (what: () => void) => {
  await act(async () => {
    what()
    await settled()
    await settled()
  })
}

beforeEach(() => {
  freshPage()
  registerCommands(splitDefs(docTabCommands()))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <DocumentTitle />
        <DocTabs />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unregisterCommands([...ids, 'file.rename'])
  useUI.setState({ renamingDocument: false, editing: null })
  shutdownPersistence()
})

/** One press of the pointer as the browser sends it; `count` is its place in a pair of fast presses. */
function press(target: Element, count = 1, button = 0): void {
  const init = { bubbles: true, cancelable: true, detail: count, button }
  target.dispatchEvent(new MouseEvent('mousedown', init))
  target.dispatchEvent(new MouseEvent('mouseup', init))
  target.dispatchEvent(new MouseEvent(button === 0 ? 'click' : 'auxclick', init))
}
/** A double click as the browser sends it: two presses, then the double click on what the second press met. */
async function doubleClick(first: () => Element, second: () => Element = first, button = 0): Promise<void> {
  await doing(() => press(first(), 1, button))
  await doing(() => {
    const met = second()
    press(met, 2, button)
    met.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2, button }))
  })
}
const key = (on: Element, name: string) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
function type(text: string, into = tabField()): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(into, text)
    into!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** Two diagrams, each in a tab: "Mine" behind with a change, "Example" in front. */
const two = async () => {
  await doing(() => {
    openChanged('Mine')
    open(diagram('Example'))
  })
  expect(tabNames()).toEqual(['Mine', 'Example*'])
}
const steps = () => useDoc.getState().past.length
const flag = () => useUI.getState().renamingDocument

describe('where the field of the diagram’s name stands', () => {
  it('is said once: asked for a tab, the top bar shows the name and no field, and the person’s hands are in the name as they are at the top of the window', async () => {
    await doing(() => void open(diagram('Plan')))
    act(() => useUI.getState().setRenamingDocument('tab'))
    expect([title()?.textContent, topField(), handsIn()]).toEqual(['Plan', null, ['document']])
    act(() => useUI.getState().setRenamingDocument(true))
    expect([title(), topField() !== null, tabField(), handsIn()]).toEqual([null, true, null, ['document']])
  })
})

describe('a double click on a tab', () => {
  it('lays the field of the diagram’s name in that tab, with the whole name selected and the keyboard in it; the top bar shows the name and no field, and the person’s hands are in the name', async () => {
    await two()
    await doubleClick(() => tab('Example'))
    expect([tabField()?.value, tabField()?.selectionStart, tabField()?.selectionEnd, document.activeElement === tabField()]).toEqual(['Example', 0, 7, true])
    expect(tabField()!.closest('.doc-tabs__tab')!.hasAttribute('data-front')).toBe(true)
    expect([title()?.textContent, topField(), handsIn(), tabNames(), flag()]).toEqual(['Example', null, ['document'], ['Mine', 'Example*'], 'tab'])
  })

  it('renames the diagram by a word and Enter: on the tab, in the top bar and in the title of the browser’s tab, in one step of Undo, and the field has gone', async () => {
    await two()
    await doubleClick(() => tab('Example'))
    const before = steps()
    type('Orders')
    key(tabField()!, 'Enter')
    expect([useDoc.getState().doc.name, tabs().map((one) => one.textContent), title()?.textContent, document.title]).toEqual(['Orders', ['Mine', 'Orders'], 'Orders', `Orders – ${NAME.display}`])
    expect([steps() - before, flag(), tabField()]).toEqual([1, false, null])
    act(() => useDoc.getState().undo())
    expect(tabNames()).toEqual(['Mine', 'Example*'])
  })

  it.each([
    ['a word and Esc', () => (type('Orders'), key(tabField()!, 'Escape'))],
    ['an emptied field and Enter', () => (type('  '), key(tabField()!, 'Enter'))],
    ['Enter with nothing typed', () => key(tabField()!, 'Enter')],
    ['the name as it was, typed again', () => (type(' Example '), key(tabField()!, 'Enter'))],
  ] as const)('leaves the name as it was, adds no step of Undo and marks no change: %s', async (_what, ends) => {
    await two()
    await doubleClick(() => tab('Example'))
    const before = [steps(), useDoc.getState().dirty]
    ends()
    expect([tabNames(), steps(), useDoc.getState().dirty, flag(), tabField()]).toEqual([['Mine', 'Example*'], ...before, false, null])
  })

  it('keeps the word when the keyboard leaves the field, as a click elsewhere takes it', async () => {
    await two()
    await doubleClick(() => tab('Example'))
    type('  Orders ')
    act(() => tabField()!.blur())
    expect([tabNames(), flag(), tabField()]).toEqual([['Mine', 'Orders*'], false, null])
  })

  it('holds the diagram’s own name in the field, without the number that the strip gives to tabs of one name', async () => {
    await doing(() => {
      open(diagram('Plan'))
      edit()
      open(diagram('Plan'))
    })
    expect(tabs().map((one) => one.textContent)).toEqual(['Plan', 'Plan 2'])
    await doubleClick(() => tab('Plan 2'))
    expect(tabField()?.value).toBe('Plan')
    type('Roadmap')
    key(tabField()!, 'Enter')
    expect(tabs().map((one) => one.textContent)).toEqual(['Plan', 'Roadmap'])
  })

  it('on a tab that is behind brings it to the front and lays the field in it', async () => {
    await two()
    await doubleClick(() => tab('Mine'))
    expect([tabNames(), tabField()?.value, tabField()!.closest('.doc-tabs__tab')!.hasAttribute('data-front')]).toEqual([['Mine*', 'Example'], 'Mine', true])
  })

  it('opens no field where the tab does not come to the front: a label is being typed on the stage', async () => {
    await two()
    act(() => useUI.setState({ editing: { type: 'node', id: 'n_api' } }))
    await doubleClick(() => tab('Mine'))
    expect([tabNames(), tabField(), flag()]).toEqual([['Mine', 'Example*'], null, false])
  })

  it.each([
    ['another tab', () => tab('Mine'), ['Mine*', 'Orders']],
    ['the cross of another tab', () => cross('Mine'), ['Orders*']],
    ['“+”', () => plus(), ['Mine', 'Orders', 'Untitled diagram*']],
  ] as const)('keeps a word that is typed on the diagram of the field before a press on %s does its work, and the field has gone', async (_what, pressed, after) => {
    await two()
    await doubleClick(() => tab('Example'))
    type('Orders')
    await doing(() => press(pressed()))
    expect([tabNames(), tabField(), flag()]).toEqual([after, null, false])
  })

  it('keeps a word typed in the field of the top bar on its own diagram too, before a press on another tab brings that one', async () => {
    await two()
    act(() => useUI.getState().setRenamingDocument(true))
    type('Orders', topField())
    await doing(() => press(tab('Mine')))
    expect([tabNames(), topField(), flag()]).toEqual([['Mine*', 'Orders'], null, false])
  })

  it.each([
    ['in its tab', () => doubleClick(() => tab('Example')), tabField],
    ['in the top bar', async () => act(() => useUI.getState().setRenamingDocument(true)), topField],
  ] as const)('takes the field away where another diagram comes to the stage by another road, and the word that was typed lands on no diagram: the field %s', async (_where, asked, field) => {
    await two()
    await asked()
    type('Orders', field())
    await doing(() => void open(diagram('Arrived')))
    expect([tabNames(), field(), flag()]).toEqual([['Mine', 'Arrived*'], null, false])
  })

  it('leaves the keys of the strip to the field while a name is typed: Delete, Backspace, Left, Right, Home and End close no tab and go to none', async () => {
    await two()
    await doubleClick(() => tab('Example'))
    for (const name of ['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) key(tabField()!, name)
    await doing(() => undefined)
    expect([tabNames(), tabField()?.value, document.activeElement === tabField()]).toEqual([['Mine', 'Example*'], 'Example', true])
  })

  it('leaves the field and what is typed in it at a double click inside the field: the pointer is the field’s there', async () => {
    await two()
    await doubleClick(() => tab('Example'))
    type('Two words')
    const field = tabField()
    await doubleClick(() => tabField()!)
    expect([tabField() === field, tabField()?.value, flag(), tabNames()]).toEqual([true, 'Two words', 'tab', ['Mine', 'Example*']])
  })

  it('opens no field at two fast clicks that began on a cross: the tab that came under the pointer is gone to, as two clicks go to it, and is not renamed', async () => {
    await two()
    await doing(() => {
      useDocTabs.setState({ next: 'tab' })
      openChanged('Third')
    })
    expect(tabNames()).toEqual(['Mine', 'Example', 'Third*'])
    await doubleClick(
      () => cross('Mine'),
      () => tab('Example'),
    )
    expect([tabNames(), tabField(), flag()]).toEqual([['Example*', 'Third'], null, false])
  })

  it('opens no field on “+”, on the empty room of the strip, or with the middle button, which closes the tab as it does', async () => {
    await two()
    await doubleClick(() => host.querySelector('.doc-tabs')!)
    await doubleClick(
      () => tab('Mine'),
      () => tab('Example'),
      1,
    )
    expect([tabNames(), tabField(), flag()]).toEqual([['Example*'], null, false])
    await doubleClick(() => plus())
    expect([tabNames().length, tabField(), flag()]).toEqual([3, null, false])
  })

  it('is said in the tooltip of every tab, once, in the one sentence of the strip’s words; a screen reader is told of the tab what it was told', async () => {
    await two()
    vi.useFakeTimers()
    for (const one of tabs()) {
      const pointer = (kind: string) => {
        const event = new MouseEvent(kind, { bubbles: true })
        Object.defineProperty(event, 'pointerType', { value: 'mouse' })
        act(() => void one.dispatchEvent(event))
      }
      pointer('pointerover')
      act(() => void vi.advanceTimersByTime(HOVER_DELAY))
      const said = document.querySelector('.k-tooltip')?.textContent ?? ''
      pointer('pointerout')
      act(() => void vi.advanceTimersByTime(HOVER_DELAY))
      expect([said.split(RENAME_BY_DOUBLE_CLICK).length - 1, one.getAttribute('aria-description')?.includes(RENAME_BY_DOUBLE_CLICK), one.title], said).toEqual([1, false, ''])
    }
    vi.useRealTimers()
    expect(RENAME_BY_DOUBLE_CLICK).toBe('Double-click to rename.')
  })

  it('opens no field where “Rename diagram” cannot run', async () => {
    registerCommands([{ id: 'file.rename', title: 'Rename diagram', group: 'File', run: () => undefined, enabled: () => false }])
    await two()
    await doubleClick(() => tab('Example'))
    expect([tabField(), flag()]).toEqual([null, false])
    unregisterCommands(['file.rename'])
    await doubleClick(() => tab('Example'))
    expect(flag()).toBe('tab')
  })

  it('lays the field in a pinned tab too, between its pin and its dot of changes and the tab’s end, and the tab is still pinned', async () => {
    await doing(() => {
      useDocTabs.setState({ next: 'tab' })
      openChanged('Plan')
    })
    await doing(() => void runCommand(TABS.pin))
    await doubleClick(() => tab('Plan'))
    const box = tabField()!.closest('.doc-tabs__tab')!
    expect([tabField()?.value, box.getAttribute('data-pinned'), box.querySelector('.doc-tabs__pin') !== null, box.querySelector('.doc-tabs__dot') !== null]).toEqual(['Plan', 'true', true, true])
    type('Roadmap')
    key(tabField()!, 'Enter')
    expect(tabNames()[0]).toBe('Roadmap*')
  })
})

describe('a diagram that is linked to a file of the workspace', () => {
  /** The workspace of the test holds "Plan" in its file `plan`, and the page has it open, linked. */
  async function linked() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    const server = workspace({ plan: diagram('Plan') })
    await act(async () => {
      await openDiagramOfWorkspace('plan')
      await aMoment()
    })
    expect(link()).toBe('plan saved')
    return server
  }

  afterEach(() => {
    disconnectFromWorkspace()
    noteWorkspaceLeft()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('is renamed by the field of its tab inside the same file: a name with a slash, two dots and a dot at its head is written into that file, no other file is made, and the page is linked to the same file', async () => {
    const server = await linked()
    await doubleClick(() => tab('Plan'))
    type('../.x/Plan 2')
    key(tabField()!, 'Enter')
    await act(async () => void (await thingsSettle()))
    expect([server.written, server.made, link(), server.holds('plan')?.name]).toEqual([['plan'], [], 'plan saved', '../.x/Plan 2'])
  })

  it('has the field once its tab has arrived, where the workspace had not answered yet when the second click came', async () => {
    const server = await linked()
    await act(async () => {
      await inNewTab(() => startNewDocument())
      await aMoment()
    })
    expect(tabNames().at(-1)).toBe('Untitled diagram*')
    server.heldBack(diagramAt('plan'))
    await doubleClick(() => tab('Plan'))
    expect([tabNames().at(-1), tabField()]).toEqual(['Untitled diagram*', null])
    await act(() => server.answers(diagramAt('plan')))
    expect([tabField()?.value, tabField()?.closest('.doc-tabs__tab')?.hasAttribute('data-front'), link()]).toEqual(['Plan', true, 'plan saved'])
  })
})
