// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pasteText } from '../../commands/clipboard'
import { toast, untoast } from '../../commands/context'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { getCommand, runCommand, shortcutLabel } from '../../commands/registry'
import { takenWords } from '../../drop/words'
import { deletedSays } from '../../factory/words/deleted'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { toastsRunningOut, useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { readingTime } from '../chrome/toastTiming'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import { startHearer, useSaid } from './hearer'
import { LastSaid, SaidAloud } from './LastSaid'
import { NOTHING_SAID } from './lineSays'

/*
 * What was last said, at the right of the simple UI's (UI-v2's) place line, in a page without layout: the
 * picture of a deed done and of an error, none before a plain saying, the plate while it is new, "Undo", and the
 * line's two regions. The stores, the registry and the hearer are the app's own; where the work is kept is a
 * stand-in; the plate's clock is a made one.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
const kept = vi.hoisted(() => ({ tone: 'quiet' }))
vi.mock('../chrome/useKeeping', () => ({ useWhereKept: () => ({ tone: kept.tone }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
const saying = () => page.host.querySelector<HTMLElement>('[data-testid="lean-said"]')
const isNew = () => saying()?.hasAttribute('data-new') ?? null
const picture = () => saying()?.querySelector('svg')?.getAttribute('class') ?? null
const draw = () =>
  act(() =>
    page.root.render(
      <>
        <LastSaid />
        <SaidAloud />
      </>,
    ),
  )
const say = (words: string, tone?: 'info' | 'success' | 'error') => act(() => (tone ? useUI.getState().toast(words, tone) : toast(words)))
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
/** The line's two regions, and the wait for the page's next drawing, at which they are told. */
const regions = () => ({
  status: page.host.querySelector('[data-testid="lean-said-status"]')!,
  alert: page.host.querySelector('[data-testid="lean-said-alert"]')!,
  frame: () => act(() => new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))),
})

beforeEach(() => {
  kept.tone = 'quiet'
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  startShell('lean')
  startHearer()
  folderHasCome()
  page = placeInPage()
})

afterEach(() => {
  vi.useRealTimers()
  takeOutOfPage(page)
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  for (const one of useUI.getState().toasts) useUI.getState().dismissToast(one.id)
  useSaid.setState({ said: NOTHING_SAID, open: false, delivered: 0 })
})

describe('what was last said, at the right of the place line', () => {
  it('draws no picture before a plain saying, a tick before a deed done and a triangle before an error; a saying is a plate while it is new and quiet words after its reading time; an error keeps its plate, and settles when the kept words turn from at risk to safe; said again it is new again; every saying settles at once when another place is opened; at a rest it says the whole and its moment', () => {
    vi.useFakeTimers()
    draw()
    expect(saying()).toBeNull()
    say('Copied the selection to the clipboard.')
    const pictures = [picture()]
    expect([saying()?.getAttribute('data-tone'), saying()?.querySelector('.lean-said__words')?.textContent, isNew()]).toEqual(['info', 'Copied the selection to the clipboard.', true])
    pass(readingTime('Copied the selection to the clipboard.', 'info')! - 50)
    expect(isNew()).toBe(true)
    pass(100)
    expect(isNew()).toBe(false)
    // Said again once the store has let go of it: new again.
    pass(4000)
    say('Copied the selection to the clipboard.')
    expect(isNew()).toBe(true)
    say('Saved.', 'success')
    pictures.push(picture())
    // Another place is opened: what was said elsewhere settles at once.
    act(() => useUI.setState({ factoryView: 'observe' }))
    expect(isNew()).toBe(false)
    // An error keeps its plate, however long; it settles the moment the kept words turn from at risk to safe.
    kept.tone = 'risk'
    draw()
    say('This diagram could not be saved to the workspace.', 'error')
    pictures.push(picture())
    pass(60_000)
    expect([saying()?.getAttribute('data-tone'), isNew()]).toEqual(['error', true])
    kept.tone = 'safe'
    draw()
    expect(isNew()).toBe(false)
    const [plain, done, failed] = pictures.map((drawn) => drawn?.split(' ') ?? null)
    expect([plain, done?.includes('lucide-circle-check'), failed?.includes('lucide-triangle-alert')]).toEqual([null, true, true])
    // At a rest of the pointer: the whole sentence, and its moment.
    act(() => void saying()!.querySelector('.lean-said__words')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    pass(2000)
    expect(document.body.textContent).toContain('This diagram could not be saved to the workspace. (')
  })

  it('carries the saying’s claim for the sheet to measure: its first eighty letters and “…”, and the saying whole where it has no more than eighty; the claim is no text and no part of the page: the plate’s own text is the saying, once, and its one part is the words: a plain saying has no picture', () => {
    draw()
    const long = 'A saying of more than eighty letters, said to see what of it the plate carries for the sheet to measure, to the letter.'
    say(long)
    expect([long.length > 80, saying()?.getAttribute('data-claim')]).toEqual([true, `${long.slice(0, 80)}…`])
    expect([saying()?.textContent, [...(saying()?.children ?? [])].map((part) => (part.tagName === 'svg' ? 'svg' : part.className))]).toEqual([long, ['lean-said__words']])
    say(long.slice(0, 80))
    expect(saying()?.getAttribute('data-claim')).toBe(long.slice(0, 80))
    say('Saved.')
    expect(saying()?.getAttribute('data-claim')).toBe('Saved.')
  })

  it('claims room for what a dropped file is where that is why it was kept, under a name of 200 letters too', () => {
    draw()
    const what = 'This file is an old chart, which is not read, so it was kept as a file.'
    for (const file of ['plan.old', `${'n'.repeat(200)}.old`]) {
      say(takenWords([{ file, shape: 'Plan', as: 'file', kept: 'drawing', what }]))
      expect(saying()?.getAttribute('data-claim')?.startsWith(what)).toBe(true)
    }
  })

  it('carries “Undo” beside a sentence that names it and was said in the turn of its step: a press runs “Undo” once, the deed is taken back and the saying is gone with its button', () => {
    draw()
    select(['a'])
    act(() => void runCommand('edit.delete'))
    const undo = saying()?.querySelector<HTMLElement>('button')
    expect(saying()?.querySelector('.lean-said__words')?.textContent).toBe('Deleted Client and 1 connector.')
    expect([saying()?.getAttribute('data-tone'), undo?.textContent, undo?.getAttribute('data-command'), getCommand('edit.undo')?.title]).toEqual(['success', 'Undo', 'edit.undo', 'Undo'])
    press(undo!)
    expect([Object.keys(useDoc.getState().doc.nodes).includes('a'), saying(), useSaid.getState().said.rows.length]).toEqual([true, null, 1])
    // A sentence that was said in no turn of a step has no button; and the button goes when the history moves on.
    say('Copied.')
    expect(saying()?.querySelector('button')).toBeNull()
    select(['b'])
    act(() => void runCommand('edit.delete'))
    expect(saying()?.querySelector('button')).not.toBeNull()
    act(() => useDoc.getState().updateNode('c', { label: 'Changed' }))
    expect([saying()?.querySelector('button'), saying()?.querySelector('.lean-said__words')?.textContent?.startsWith('Deleted Route')]).toEqual([null, true])
  })

  it('carries the command that a saying offers as its one button while that command can run: a press runs it and the saying leaves; the button is gone when the command cannot run, and the saying stays', () => {
    const TABLE = ['Salary,Budget,80', 'Budget,Rent,30'].join('\n')
    const said = () => saying()?.querySelector('.lean-said__words')?.textContent ?? null
    const texts = () => Object.values(useDoc.getState().doc.nodes).filter((one) => one.kind === 'text')
    draw()
    act(() => void pasteText(TABLE))
    const offer = saying()?.querySelector<HTMLElement>('button')
    expect([said(), offer?.textContent, offer?.getAttribute('data-command'), getCommand('edit.pasteAsText')?.title]).toEqual(['Made a Sankey from 2 rows.', 'Paste as text instead', 'edit.pasteAsText', 'Paste as text instead'])
    press(offer!)
    expect([texts().map((one) => one.label), said()]).toEqual([[TABLE], null])
    act(() => void pasteText(TABLE))
    expect(saying()?.querySelector('button')?.textContent).toBe('Paste as text instead')
    act(() => useDoc.getState().updateNode('c', { label: 'Changed' }))
    expect([saying()?.querySelector('button'), said()]).toEqual([null, 'Made a Sankey from 2 rows.'])
  })

  describe('the button of a saying under a pointer', () => {
    const TABLE = ['Salary,Budget,80', 'Budget,Rent,30'].join('\n')
    const texts = () => Object.values(useDoc.getState().doc.nodes).filter((one) => one.kind === 'text')
    const offer = () => saying()?.querySelector<HTMLElement>('button')
    /** What a browser tells of a pointer at a place: where it is, and one press behind a press. */
    const told = (type: string, clientX: number) => new MouseEvent(type, { clientX, clientY: 60, detail: 1, bubbles: true, cancelable: true })
    const pointerAt = (x: number) => act(() => void window.dispatchEvent(told('pointermove', x)))
    const pressAt = (x: number) => act(() => void offer()?.dispatchEvent(told('click', x)))

    it('is the saying’s own child, as the line’s sheet places a button, and takes at once the press of a pointer that rested somewhere else when it came up', () => {
      draw()
      pointerAt(300)
      act(() => void pasteText(TABLE))
      expect(offer()?.parentElement).toBe(saying())
      pressAt(900)
      expect(texts().map((one) => one.label)).toEqual([TABLE])
    })

    it('takes no press of a pointer that rested where it came up, and waits anew with each saying; a pointer that has been somewhere else since is taken', () => {
      draw()
      pointerAt(900)
      act(() => void pasteText(TABLE))
      pressAt(900)
      expect([texts().length, offer()?.textContent]).toEqual([0, 'Paste as text instead'])
      // The pointer has been somewhere else by now, and a second saying brings the button anew under it.
      pointerAt(960)
      act(() => toast('The rows can be read as text too.', 'info', 'edit.pasteAsText'))
      pressAt(960)
      expect([texts().length, offer()?.textContent]).toEqual([0, 'Paste as text instead'])
      pointerAt(900)
      pressAt(900)
      expect(texts().map((one) => one.label)).toEqual([TABLE])
    })
  })

  it('leaves off, beside its own “Undo”, the last sentence that only names the way back: the button says it; the claim is of the words printed, the row and the rest of the pointer keep the saying whole, and where the button goes the saying says its way back again', () => {
    vi.useFakeTimers()
    draw()
    select(['a'])
    act(() => void runCommand('edit.delete'))
    const whole = deletedSays({ name: 'Client', shapes: 1, connectors: 1 }, shortcutLabel('edit.undo'))
    const words = () => saying()?.querySelector('.lean-said__words')
    expect([whole.endsWith(' brings them back.'), words()?.textContent, saying()?.getAttribute('data-claim'), saying()?.querySelector('button')?.textContent]).toEqual([true, 'Deleted Client and 1 connector.', 'Deleted Client and 1 connector.', 'Undo'])
    expect(useSaid.getState().said.rows.map((row) => row.shown)).toEqual([whole])
    act(() => void words()!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
    pass(2000)
    expect(document.body.textContent).toContain(`${whole} (`)
    // The history moves on: the button goes, and the saying says its way back itself again.
    act(() => useDoc.getState().updateNode('c', { label: 'Changed' }))
    expect([words()?.textContent, saying()?.getAttribute('data-claim'), saying()?.querySelector('button')]).toEqual([whole, whole, null])
  })

  it('lays the line’s two regions empty, tells each saying a drawing later, an error to the one that interrupts, and empties a region before it is told again; and no file of the folder writes the role of a log', async () => {
    draw()
    const { status, alert, frame } = regions()
    expect([status.getAttribute('role'), status.getAttribute('aria-live'), alert.getAttribute('role'), status.textContent, alert.textContent]).toEqual(['status', 'polite', 'alert', '', ''])
    say('Copied.')
    expect(status.textContent).toBe('')
    await frame()
    expect([status.textContent, alert.textContent]).toEqual(['Copied.', ''])
    say('The file could not be opened.', 'error')
    expect([status.textContent, alert.textContent]).toEqual(['', ''])
    await frame()
    expect([status.textContent, alert.textContent]).toEqual(['', 'The file could not be opened.'])
    // The same sentence again, once the store has let go of the first: emptied, then told again.
    for (const one of useUI.getState().toasts) act(() => useUI.getState().dismissToast(one.id))
    say('Text size: large.')
    await frame()
    act(() => useUI.getState().dismissToast(useUI.getState().toasts[0].id))
    say('Copied.')
    await frame()
    say('Text size: large.')
    expect(status.textContent).toBe('')
    await frame()
    expect([status.textContent, status.children.length]).toEqual(['Text size: large.', 1])
    // The folder as it stands on disk, from the repository's root, where the runner stands.
    const folder = 'src/ui/lean'
    const written = readdirSync(folder).filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file)).map((file) => readFileSync(`${folder}/${file}`, 'utf8'))
    expect(written.length).toBeGreaterThan(8)
    expect(written.filter((text) => /role=["']log["']/.test(text))).toEqual([])
  })

  it('empties a region of a saying that the app takes back, the polite one and the one that interrupts, and tells nothing in its place; of two sayings told together the one that was taken back leaves alone; the same sentence said again after it was taken back is told again', async () => {
    draw()
    const { status, alert, frame } = regions()
    const reading = 'Reading the picture of “Router”…'
    say(reading)
    await frame()
    expect([status.textContent, saying()?.querySelector('.lean-said__words')?.textContent]).toEqual([reading, reading])
    act(() => untoast(reading))
    expect([status.textContent, status.children.length, saying()]).toEqual(['', 0, null])
    await frame()
    expect([status.textContent, alert.textContent]).toEqual(['', ''])
    say('The file could not be opened.', 'error')
    await frame()
    expect(alert.textContent).toBe('The file could not be opened.')
    act(() => untoast('The file could not be opened.'))
    expect([status.textContent, alert.textContent, alert.children.length]).toEqual(['', '', 0])
    // Two in one drawing of the page: both are told, and the one that is taken back leaves alone.
    act(() => {
      toast(reading)
      toast('Copied.')
    })
    await frame()
    expect(status.textContent).toBe(`${reading}Copied.`)
    act(() => untoast(reading))
    expect([status.textContent, status.children.length]).toEqual(['Copied.', 1])
    say(reading)
    expect(status.textContent).toBe('')
    await frame()
    expect([status.textContent, status.children.length]).toEqual([reading, 1])
  })

  it('keeps in a region the saying that it was told last where the app did not take it back: one whose own time ran out stays for a person who walks to it, though the store has let go of it', async () => {
    draw()
    const { status, frame } = regions()
    say('Copied.')
    await frame()
    // As the store's own clock lets go of a message whose time is up.
    const [{ id }] = useUI.getState().toasts
    act(() => {
      toastsRunningOut.add(id)
      useUI.getState().dismissToast(id)
      toastsRunningOut.delete(id)
    })
    expect([useUI.getState().toasts, status.textContent, saying()?.querySelector('.lean-said__words')?.textContent]).toEqual([[], 'Copied.', 'Copied.'])
  })
})
