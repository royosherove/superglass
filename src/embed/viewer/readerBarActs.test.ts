// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { viewCommands, ZOOM_STEP as STEP_OF_THE_APP } from '../../commands/defs/view'
import { formatChord, isFunctionKey } from '../../commands/registry'
import { onScreen } from '../../commands/screen'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { createDocument } from '../../model/defaults'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { BAR_ACTS, controlOfKey, isTheWayOut, keyShown, OUT_KEY, outKeyShown, turnScreen, ZOOM_STEP } from './readerBarActs'
import type { BarControl } from './readerBarWords'

const CONTROLS = Object.keys(BAR_ACTS) as BarControl[]

/** The command of the app that does what a control of the bar does. */
const IN_THE_APP: Record<BarControl, string> = { flat: 'view.2d', space: 'view.3d', fit: 'view.fit', zoomOut: 'view.zoomOut', zoomIn: 'view.zoomIn' }

const key = (typed: string, code: string, held: KeyboardEventInit = {}): KeyboardEvent => new KeyboardEvent('keydown', { key: typed, code, ...held })

describe('the keys of the bar of a reader', () => {
  it.each(CONTROLS)('%s has keys of the command of the app that does the same', (control) => {
    const command = viewCommands().find(({ id }) => id === IN_THE_APP[control])
    expect(command?.keys).toEqual(expect.arrayContaining([...BAR_ACTS[control].keys]))
  })

  it('zooms by the step of the app', () => {
    expect(ZOOM_STEP).toBe(STEP_OF_THE_APP)
  })

  it('are plain keys, with Shift at the most, and no function key: a browser leaves them to its page on a Mac and on Windows', () => {
    const keys = CONTROLS.flatMap((control) => BAR_ACTS[control].keys)
    expect(keys.filter((chord) => isFunctionKey(chord) || /Mod|Ctrl|Alt/.test(chord))).toEqual([])
    expect(CONTROLS.map(keyShown)).toEqual(['2', '3', '1', '-', '='])
  })

  it('each key finds its control: 2, 3, 1, the minus and the plus, typed with Shift or without', () => {
    const found = [key('2', 'Digit2'), key('3', 'Digit3'), key('1', 'Digit1'), key('-', 'Minus'), key('=', 'Equal'), key('+', 'Equal', { shiftKey: true })].map(controlOfKey)
    expect(found).toEqual(['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'zoomIn'])
  })

  it.each(['ctrlKey', 'metaKey', 'altKey'] as const)('a key held with %s is not the bar’s: the zoom of the browser stays the browser’s', (held) => {
    expect([key('=', 'Equal', { [held]: true }), key('-', 'Minus', { [held]: true }), key('1', 'Digit1', { [held]: true })].map(controlOfKey)).toEqual([undefined, undefined, undefined])
  })

  it('a key held down zooms again and again, and turns or fits once', () => {
    const heldDown = [key('2', 'Digit2', { repeat: true }), key('1', 'Digit1', { repeat: true }), key('-', 'Minus', { repeat: true }), key('=', 'Equal', { repeat: true })].map(controlOfKey)
    expect(heldDown).toEqual([undefined, undefined, 'zoomOut', 'zoomIn'])
  })

  /** The number pad: the place of each key, what it types with Num Lock on, and the name that it says with Num Lock off. */
  const PAD: [place: string, typed: string, named: string][] = [
    ['Numpad0', '0', 'Insert'],
    ['Numpad1', '1', 'End'],
    ['Numpad2', '2', 'ArrowDown'],
    ['Numpad3', '3', 'PageDown'],
    ['Numpad4', '4', 'ArrowLeft'],
    ['Numpad5', '5', 'Clear'],
    ['Numpad6', '6', 'ArrowRight'],
    ['Numpad7', '7', 'Home'],
    ['Numpad8', '8', 'ArrowUp'],
    ['Numpad9', '9', 'PageUp'],
    ['NumpadDecimal', '.', 'Delete'],
    ['NumpadEnter', 'Enter', 'Enter'],
    ['NumpadAdd', '+', '+'],
    ['NumpadSubtract', '-', '-'],
    ['NumpadMultiply', '*', '*'],
    ['NumpadDivide', '/', '/'],
  ]
  const found = (keys: KeyboardEvent[]): string => keys.map((pressed) => controlOfKey(pressed) ?? '.').join(' ')

  it('the number pad with Num Lock off moves and scrolls as the browser has it: only its minus and its plus are the bar’s', () => {
    expect(found(PAD.map(([place, , named]) => key(named, place)))).toBe('. . . . . . . . . . . . zoomIn zoomOut . .')
  })

  it('the number pad with Num Lock on types its digits and signs: 1, 2, 3, the minus and the plus are the bar’s, as on the row of digits', () => {
    expect(found(PAD.map(([place, typed]) => key(typed, place)))).toBe('. fit flat space . . . . . . . . zoomIn zoomOut . .')
  })

  it('a key that says a name and no letter is left to the browser, whatever its place: a dead key, a key of an input method, an arrow', () => {
    expect(found([key('Dead', 'Equal'), key('Process', 'Digit2'), key('Unidentified', 'Digit3'), key('ArrowDown', 'Digit2'), key('End', 'Minus')])).toBe('. . . . .')
  })

  it('an event that says no key at all finds nothing and throws nothing', () => {
    expect(controlOfKey(new Event('keydown') as KeyboardEvent)).toBeUndefined()
  })

  it('a key that is no key of the bar finds nothing', () => {
    expect([key('4', 'Digit4'), key('f', 'KeyF'), key('Tab', 'Tab'), key(' ', 'Space')].map(controlOfKey)).toEqual([undefined, undefined, undefined, undefined])
  })
})

describe('what the controls of the bar do', () => {
  const camera = { fit: vi.fn(), zoomBy: vi.fn() }
  beforeEach(() => {
    useDoc.getState().setDocument(createDocument('A drawing'))
    holdReadOnly(true)
    bridge.camera = camera as unknown as CameraApi
    useUI.getState().setViewMode('2d')
  })
  afterEach(() => {
    holdReadOnly(false)
    bridge.camera = null
    vi.clearAllMocks()
  })

  it('2D and 3D turn the view', () => {
    BAR_ACTS.space.run()
    const turned = useUI.getState().viewMode
    BAR_ACTS.flat.run()
    expect([turned, useUI.getState().viewMode]).toEqual(['3d', '2d'])
  })

  it('Fit frames the whole drawing, and the zooms bring it nearer and farther by one step', () => {
    BAR_ACTS.fit.run()
    BAR_ACTS.zoomIn.run()
    BAR_ACTS.zoomOut.run()
    expect([camera.fit.mock.calls, camera.zoomBy.mock.calls]).toEqual([[['all']], [[ZOOM_STEP], [1 / ZOOM_STEP]]])
  })

  it('before the stage has a camera a control does nothing and throws nothing', () => {
    bridge.camera = null
    expect(() => CONTROLS.forEach((control) => BAR_ACTS[control].run())).not.toThrow()
  })

  it.each(CONTROLS)('%s leaves the drawing as it is: its revision, its document and the mark of unsaved changes', (control) => {
    const { revision, doc, dirty } = useDoc.getState()
    BAR_ACTS[control].run()
    const after = useDoc.getState()
    expect([after.revision, after.doc === doc, after.dirty]).toEqual([revision, true, dirty])
  })
})

describe('the whole screen, turned by the last control of the bar', () => {
  const screen = installScreenStandIn()
  beforeEach(() => {
    screen.reset()
    useDoc.getState().setDocument(createDocument('A drawing'))
  })

  it('asks the browser before it returns, so that the ask stands inside the press, and answers that the screen was given', async () => {
    const turned = turnScreen()
    expect(screen.asked).toHaveBeenCalledTimes(1)
    expect([await turned, onScreen()]).toEqual([true, true])
  })

  it('leaves the screen that the frame has and asks for none then', async () => {
    await turnScreen()
    const left = await turnScreen()
    expect([left, onScreen(), screen.asked.mock.calls.length, screen.left.mock.calls.length]).toEqual([true, false, 1, 1])
  })

  it('answers no where the browser refuses; an ask that is refused while the frame has the screen from the ask before it is no refusal', async () => {
    screen.answer = 'refuse'
    const refused = await turnScreen()
    const second = turnScreen()
    screen.change(document.documentElement)
    expect([refused, await second]).toEqual([false, true])
  })

  it('leaves the drawing as it is on the way to the screen and back: its revision, its document and the mark of unsaved changes', async () => {
    const { revision, doc, dirty } = useDoc.getState()
    await turnScreen()
    await turnScreen()
    const after = useDoc.getState()
    expect([after.revision, after.doc === doc, after.dirty]).toEqual([revision, true, dirty])
  })

  it('has no key: a key of the bar finds one of its five controls or nothing', () => {
    expect(Object.keys(BAR_ACTS)).toEqual(['flat', 'space', 'fit', 'zoomOut', 'zoomIn'])
    expect(Object.values(BAR_ACTS).map((act) => act.run)).not.toContain(turnScreen)
  })

  describe('and the key that brings a reader out of a diagram inside', () => {
    it('is Escape, shown as the registry of the app writes it, and no function key', () => {
      expect([OUT_KEY, outKeyShown(), isFunctionKey(OUT_KEY)]).toEqual(['Escape', formatChord('Escape'), false])
    })

    it('is taken once a press: not at a repeat of a key held down, not with Shift, Ctrl, Cmd or Alt, and no other key is', () => {
      expect(isTheWayOut(key('Escape', 'Escape'))).toBe(true)
      const others = [key('Escape', 'Escape', { repeat: true }), key('Escape', 'Escape', { shiftKey: true }), key('Escape', 'Escape', { ctrlKey: true }), key('Escape', 'Escape', { metaKey: true }), key('Escape', 'Escape', { altKey: true }), key('Enter', 'Enter'), key('1', 'Digit1')]
      expect(others.map(isTheWayOut)).toEqual(others.map(() => false))
    })

    it('is the browser’s own way back to the page while the frame has the whole screen, and is not taken there', async () => {
      await turnScreen()
      expect([onScreen(), isTheWayOut(key('Escape', 'Escape'))]).toEqual([true, false])
      await turnScreen()
      expect([onScreen(), isTheWayOut(key('Escape', 'Escape'))]).toEqual([false, true])
    })
  })
})
