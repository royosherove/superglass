// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PLACE_SAYS } from '../../factory/words/leanLines'
import { chooseShell, startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { setClassicBars } from './leanPlace'
import { asWhereNoFolderCame, folderHasCome, footLineFailed, footLineStands, layDoors, lineSpeaks, lineStandsAgain, onVoiceChange, openSaidEarlier, openShapes, placeLineFailed, shapesDoorStands, placeLineStands, pressedOnLine, pressedWordsFailed, pressedWordsHaveFailed, railAway, startSpeaks, takeHeardEarly, toolLineFailed, toolLineHasFailed, toolLineStands, usePressedOnLine, useRailAway } from './leanStands'

/*
 * Who has the voice in the simple UI (UI-v2): its place line, or the pop-ups. Asked of the stores and the page
 * at the instant, never of what is mounted. Each case ends with the classic UI in use, no folder come and no
 * door laid.
 */

const SHOWN = { appMode: 'factory', showUI: true, buildOnly: false, dialog: null, presenting: false } as const
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => {
  localStorage.clear()
  useUI.setState({ ...SHOWN, toasts: [] })
})

afterEach(() => {
  startShell(null)
  asWhereNoFolderCame()
  useUI.setState({ ...SHOWN, toasts: [] })
  document.body.replaceChildren()
})

describe('who has the voice in the simple UI', () => {
  it('says that the place line does not speak where no page stands: a message whose time runs out after the page is gone throws nothing', () => {
    startShell('lean')
    folderHasCome()
    expect([lineSpeaks(), placeLineStands()]).toEqual([true, true])
    const page = globalThis.document
    // The stores outlive a page that is gone (the time of a message can run out after it): then nothing speaks.
    Reflect.deleteProperty(globalThis, 'document')
    try {
      expect(typeof document).toBe('undefined')
      expect([lineSpeaks(), placeLineStands()]).toEqual([false, true])
    } finally {
      Object.defineProperty(globalThis, 'document', { value: page, configurable: true, writable: true })
    }
    expect(lineSpeaks()).toBe(true)
  })

  it('lets the place line speak only while the simple UI is in use, its folder has come, the strip’s part is shown, no dialog is open and the line has not failed: not with the interface hidden, in the distraction-free build, while presenting, with a dialog of the store open or with a dialog of the kit in the page', () => {
    expect(lineSpeaks()).toBe(false)
    startShell('lean')
    expect(lineSpeaks()).toBe(false)
    folderHasCome()
    expect([lineSpeaks(), placeLineStands()]).toEqual([true, true])
    useUI.setState({ showUI: false })
    expect([lineSpeaks(), placeLineStands()]).toEqual([false, false])
    useUI.setState({ showUI: true, buildOnly: true })
    expect([lineSpeaks(), placeLineStands()]).toEqual([false, false])
    // Presenting hides the interface before it says its keys.
    useUI.setState({ buildOnly: false, showUI: false, presenting: true })
    expect(lineSpeaks()).toBe(false)
    useUI.setState({ ...SHOWN, dialog: 'export' })
    expect([lineSpeaks(), placeLineStands()]).toEqual([false, true])
    useUI.setState(SHOWN)
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    document.body.append(dialog)
    expect([lineSpeaks(), placeLineStands()]).toEqual([false, true])
    dialog.remove()
    expect(lineSpeaks()).toBe(true)
    startShell(null)
    expect([lineSpeaks(), placeLineStands()]).toEqual([false, false])
  })

  it('answers at the instant, before anything is drawn: no directly after the choice of the classic UI, yes directly after the choice of the simple one with its folder come, and yes inside the listener that hears the distraction-free build end', () => {
    folderHasCome()
    chooseShell('lean')
    expect(lineSpeaks()).toBe(true)
    chooseShell('full')
    expect(lineSpeaks()).toBe(false)
    chooseShell('lean')
    useUI.setState({ buildOnly: true })
    const inside: boolean[] = []
    const stop = useUI.subscribe((state, before) => {
      if (before.buildOnly && !state.buildOnly) inside.push(lineSpeaks())
    })
    useUI.setState({ buildOnly: false })
    stop()
    expect(inside).toEqual([true])
    // A dialog of the store closes: its node is still in the page until the page is drawn again, and the line speaks at once; a dialog of the kit that comes later is another.
    useUI.setState({ dialog: 'export' })
    const node = document.createElement('div')
    node.setAttribute('role', 'dialog')
    node.setAttribute('aria-modal', 'true')
    document.body.append(node)
    expect(lineSpeaks()).toBe(false)
    useUI.setState({ dialog: null })
    expect(lineSpeaks()).toBe(true)
    document.body.append(node.cloneNode())
    expect(lineSpeaks()).toBe(false)
  })

  it('takes the voice from a line that is said to have failed, and gives it back once the line says that it stands again; said twice is said once; the foot line’s answer goes the same way, by itself', () => {
    startShell('lean')
    folderHasCome()
    let told = 0
    const stop = onVoiceChange(() => void (told += 1))
    placeLineFailed()
    placeLineFailed()
    expect([lineSpeaks(), placeLineStands(), footLineStands(), told]).toEqual([false, false, true, 1])
    lineStandsAgain('place')
    lineStandsAgain('place')
    expect([lineSpeaks(), placeLineStands(), told]).toEqual([true, true, 2])
    footLineFailed()
    expect([footLineStands(), lineSpeaks(), told]).toEqual([false, true, 3])
    lineStandsAgain('foot')
    expect([footLineStands(), told]).toEqual([true, 4])
    stop()
  })

  it('answers no to everything in a page where the folder never came; the ear keeps nothing while the classic UI is in use, and “Said earlier” has no door (a guard)', () => {
    useUI.getState().toast('Said in the classic UI.')
    expect([lineSpeaks(), placeLineStands(), footLineStands(), takeHeardEarly(), openSaidEarlier()]).toEqual([false, false, false, [], false])
    startShell('lean')
    expect([lineSpeaks(), placeLineStands(), footLineStands()]).toEqual([false, false, false])
    let opened = 0
    layDoors({ saidEarlier: () => void (opened += 1) })
    expect([openSaidEarlier(), opened]).toEqual([true, 1])
  })

  it('keeps in its ear what is said while the simple UI is in use and its folder has not come, each with its moment, twenty at the most, and hands it over once', () => {
    startShell('lean')
    for (let n = 1; n <= 23; n++) useUI.getState().toast(`Saying ${n}.`, n === 23 ? 'error' : 'info')
    const kept = takeHeardEarly()
    expect([kept.length, kept[0].message, kept[19].message, kept[19].tone, kept[19].logged]).toEqual([20, 'Saying 4.', 'Saying 23.', 'error', false])
    expect(kept.every((one) => Math.abs(one.at - Date.now()) < 5000)).toBe(true)
    expect(takeHeardEarly()).toEqual([])
    // Once the folder has come nothing more is kept: the folder's hearer hears for itself.
    folderHasCome()
    useUI.getState().toast('Said to the hearer.')
    expect(takeHeardEarly()).toEqual([])
  })

  it('keeps what the page’s start says before it has read which interface is in use: for the simple UI it stays in the ear, with what is said after it, each once; for the classic UI it is let go as the interface is read, and nothing is kept from then on', () => {
    const heard = () => takeHeardEarly().map((one) => one.message)
    let interfaceIsRead = startSpeaks()
    useUI.getState().toast('Said by the start.', 'error')
    useUI.getState().toast('Said by the start too.')
    startShell('lean')
    interfaceIsRead()
    useUI.getState().toast('Said while the folder is on its way.')
    expect(heard()).toEqual(['Said by the start.', 'Said by the start too.', 'Said while the folder is on its way.'])

    startShell('full')
    interfaceIsRead = startSpeaks()
    useUI.getState().toast('Said by the start of a classic page.', 'error')
    startShell('full')
    interfaceIsRead()
    useUI.getState().toast('Said in the classic UI.')
    expect(heard()).toEqual([])
    expect(useUI.getState().toasts.map((one) => one.message)).toContain('Said by the start of a classic page.')
  })

  it('gives the tool line its place from the instant the simple UI is in use, before the folder has come, and only with the interface shown and no fault of the foot line: not in the classic UI, not with the interface hidden, not while the foot line has failed; in the distraction-free build it has it, where the place line does not stand', () => {
    expect(toolLineStands()).toBe(false)
    startShell('lean')
    expect([toolLineStands(), footLineStands()]).toEqual([true, false])
    folderHasCome()
    expect(toolLineStands()).toBe(true)
    useUI.setState({ showUI: false })
    expect([toolLineStands(), footLineStands()]).toEqual([false, true])
    useUI.setState({ showUI: true, buildOnly: true })
    expect([toolLineStands(), placeLineStands()]).toEqual([true, false])
    useUI.setState(SHOWN)
    footLineFailed()
    expect(toolLineStands()).toBe(false)
    lineStandsAgain('foot')
    expect(toolLineStands()).toBe(true)
    startShell(null)
    expect(toolLineStands()).toBe(false)
  })

  it('takes the rail away in each of the seven places and in Basic from the instant the simple UI is in use, before its folder has come, with the interface shown or hidden and in the distraction-free build; not where the open place has its classic bars, and away again in the next place; and not while the tool line or the foot line has failed', () => {
    expect(railAway()).toBe(false)
    startShell('lean')
    for (const view of Object.keys(PLACE_SAYS) as (keyof typeof PLACE_SAYS)[]) {
      useUI.setState({ ...SHOWN, factoryView: view })
      expect([view, railAway()]).toEqual([view, true])
    }
    useUI.setState({ appMode: 'basic' })
    expect(railAway()).toBe(true)
    useUI.setState({ ...SHOWN, factoryView: 'build', showUI: false })
    expect(railAway()).toBe(true)
    useUI.setState({ showUI: true, buildOnly: true })
    expect(railAway()).toBe(true)
    useUI.setState(SHOWN)
    setClassicBars('build', true)
    expect(railAway()).toBe(false)
    useUI.setState({ factoryView: 'story' })
    expect(railAway()).toBe(true)
    useUI.setState({ factoryView: 'build' })
    setClassicBars('build', false)
    folderHasCome()
    toolLineFailed()
    expect(railAway()).toBe(false)
    lineStandsAgain('tool')
    footLineFailed()
    expect(railAway()).toBe(false)
    lineStandsAgain('foot')
    expect(railAway()).toBe(true)
  })

  it('never takes the rail away in the classic UI: not with the interface hidden, not in Basic, and not where the browser keeps classic bars for the open place (a guard)', () => {
    localStorage.setItem('superglass.lean.bars', '{"build":true}')
    useUI.setState({ ...SHOWN, factoryView: 'build' })
    expect(railAway()).toBe(false)
    useUI.setState({ showUI: false })
    expect(railAway()).toBe(false)
    useUI.setState({ ...SHOWN, appMode: 'basic' })
    expect(railAway()).toBe(false)
  })

  it('draws a mounted asker again at the switch, at the tool line’s fault, at “Advanced bars here” and at a change of place', () => {
    let drawn: boolean | null = null
    function Asker(): null {
      drawn = useRailAway()
      return null
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    useUI.setState({ ...SHOWN, factoryView: 'build' })
    act(() => root.render(createElement(Asker)))
    expect(drawn).toBe(false)
    act(() => chooseShell('lean'))
    expect(drawn).toBe(true)
    act(() => toolLineFailed())
    expect(drawn).toBe(false)
    act(() => lineStandsAgain('tool'))
    expect(drawn).toBe(true)
    act(() => setClassicBars('build', true))
    expect(drawn).toBe(false)
    act(() => useUI.setState({ factoryView: 'story' }))
    expect(drawn).toBe(true)
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(drawn).toBe(false)
    act(() => setClassicBars('build', false))
    expect(drawn).toBe(true)
    act(() => chooseShell('full'))
    expect(drawn).toBe(false)
    act(() => root.unmount())
  })

  it('takes a tool line that is said to have failed out of the window and leaves the foot line and the voice as they were: said twice, it is told once; the veto ends when the interface is chosen anew, by the switch to the classic UI and back', () => {
    folderHasCome()
    chooseShell('lean')
    let told = 0
    const stop = onVoiceChange(() => void (told += 1))
    toolLineFailed()
    toolLineFailed()
    expect([toolLineStands(), toolLineHasFailed(), footLineStands(), lineSpeaks(), told]).toEqual([false, true, true, true, 1])
    chooseShell('full')
    expect([toolLineStands(), toolLineHasFailed()]).toEqual([false, false])
    chooseShell('lean')
    expect([toolLineStands(), toolLineHasFailed()]).toEqual([true, false])
    stop()
  })

  it('opens what “Shape…” opens through the door that the tool line lays, and answers no where none is laid, or where it was taken away again', () => {
    expect(openShapes()).toBe(false)
    let opened = 0
    layDoors({ shapes: () => void (opened += 1) })
    expect([openShapes(), opened]).toEqual([true, 1])
    layDoors({ shapes: undefined })
    expect([openShapes(), opened]).toEqual([false, 1])
  })

  it('says whether the door of the list of shapes stands without opening it, and tells its hearers when the door is laid or taken away', () => {
    let told = 0
    let opened = 0
    const stop = onVoiceChange(() => void (told += 1))
    expect(shapesDoorStands()).toBe(false)
    layDoors({ shapes: () => void (opened += 1) })
    expect([shapesDoorStands(), told, opened]).toEqual([true, 1, 0])
    layDoors({ shapes: undefined })
    expect([shapesDoorStands(), told, opened]).toEqual([false, 2, 0])
    stop()
  })

  it('hands the door of the list of shapes the first text that the asker gives, and none where it gives none', () => {
    const texts: (string | undefined)[] = []
    layDoors({ shapes: (text) => void texts.push(text) })
    expect([openShapes('ag'), openShapes(), texts]).toEqual([true, true, ['ag', undefined]])
  })

  it('the line holds the tools of whatever is pressed in the simple UI, one shape, several, connectors, shapes with connectors: not in the classic UI, not with classic bars here, not where the tool line or the words failed, and not for nothing', () => {
    const ONE = { nodeIds: ['a'], edgeIds: [] }
    const CONNECTORS = [{ nodeIds: [], edgeIds: ['ab'] }, { nodeIds: [], edgeIds: ['ab', 'bc'] }]
    const SEVERAL = [{ nodeIds: ['a', 'b'], edgeIds: [] }, { nodeIds: ['a'], edgeIds: ['ab'] }, { nodeIds: ['a', 'b'], edgeIds: ['ab'] }]
    const NOTHING = { nodeIds: [], edgeIds: [] }
    const forEach = (selections: typeof SEVERAL) => selections.map((selection) => pressedOnLine(selection))
    useUI.setState({ ...SHOWN, factoryView: 'build', selection: NOTHING })
    expect([pressedOnLine(ONE), forEach(CONNECTORS), forEach(SEVERAL)]).toEqual([false, [false, false], [false, false, false]])
    // From the instant the simple UI is chosen, before its folder has come, as the tool line has its place.
    startShell('lean')
    expect([pressedOnLine(ONE), forEach(CONNECTORS), forEach(SEVERAL), pressedOnLine(NOTHING)]).toEqual([true, [true, true], [true, true, true], false])
    // Asked of nothing, it answers for what is pressed now.
    expect(pressedOnLine()).toBe(false)
    useUI.setState({ selection: ONE })
    expect(pressedOnLine()).toBe(true)
    // Not where the open place has its classic bars, and again in the next place.
    setClassicBars('build', true)
    expect(pressedOnLine()).toBe(false)
    useUI.setState({ factoryView: 'observe' })
    expect(pressedOnLine()).toBe(true)
    useUI.setState({ factoryView: 'build' })
    setClassicBars('build', false)
    // Not while the foot line or the tool line has failed: the line that would hold the words is not there.
    footLineFailed()
    expect(pressedOnLine()).toBe(false)
    lineStandsAgain('foot')
    toolLineFailed()
    expect(pressedOnLine()).toBe(false)
    lineStandsAgain('tool')
    expect(pressedOnLine()).toBe(true)
    // The words' own veto: said twice it is told once, the tool line stands on and the rail stays away, and it ends where the interface is chosen anew.
    let told = 0
    const stop = onVoiceChange(() => void (told += 1))
    pressedWordsFailed()
    pressedWordsFailed()
    expect([pressedOnLine(), pressedWordsHaveFailed(), toolLineStands(), railAway(), told]).toEqual([false, true, true, true, 1])
    chooseShell('full')
    expect([pressedOnLine(), pressedWordsHaveFailed()]).toEqual([false, false])
    chooseShell('lean')
    expect([pressedOnLine(), pressedWordsHaveFailed()]).toEqual([true, false])
    stop()
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
  })

  it('draws a mounted asker of the tools of what is pressed again at a change of what is pressed, at “Advanced bars here”, at a change of place, at a fault of the words and at the switch', () => {
    let drawn: boolean | null = null
    function Asker(): null {
      drawn = usePressedOnLine()
      return null
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    useUI.setState({ ...SHOWN, factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
    act(() => root.render(createElement(Asker)))
    expect(drawn).toBe(false)
    act(() => chooseShell('lean'))
    expect(drawn).toBe(false)
    act(() => useUI.setState({ selection: { nodeIds: ['a'], edgeIds: [] } }))
    expect(drawn).toBe(true)
    // Whatever is pressed after nothing: two shapes, a shape with a connector, a connector alone.
    for (const selection of [{ nodeIds: ['a', 'b'], edgeIds: [] }, { nodeIds: ['b'], edgeIds: ['ab'] }, { nodeIds: [], edgeIds: ['ab'] }]) {
      act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
      expect(drawn).toBe(false)
      act(() => useUI.setState({ selection }))
      expect(drawn, JSON.stringify(selection)).toBe(true)
    }
    act(() => setClassicBars('build', true))
    expect(drawn).toBe(false)
    act(() => useUI.setState({ factoryView: 'story' }))
    expect(drawn).toBe(true)
    act(() => pressedWordsFailed())
    expect(drawn).toBe(false)
    act(() => chooseShell('full'))
    expect(drawn).toBe(false)
    act(() => chooseShell('lean'))
    expect(drawn).toBe(true)
    act(() => chooseShell('full'))
    expect(drawn).toBe(false)
    act(() => root.unmount())
    useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
  })
})
