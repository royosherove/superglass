// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { editCommands } from '../../commands/defs/edit'
import { FIND_A_COMMAND, helpCommands } from '../../commands/defs/help'
import { flowCommands } from '../../commands/defs/flow'
import { layerCommands } from '../../commands/defs/layers'
import { toolCommands } from '../../commands/defs/tools'
import { PAN_STEP as PAN_OF_THE_APP, viewCommands, WAYS, ZOOM_STEP as STEP_OF_THE_APP } from '../../commands/defs/view'
import { chordsFromEvent, formatChord, isFunctionKey } from '../../commands/registry'
import { onScreen } from '../../commands/screen'
import { installScreenStandIn } from '../../commands/screenStandIn'
import { createDocument } from '../../model/defaults'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { BAR_ACTS, controlOfKey, controlOfTheScreen, isTheWayOut, keyOfTheScreen, keyShown, moveTheDrawing, OUT_KEY, outKeyShown, PAN_STEP, SCREEN_KEYS, screenKeyShown, turnScreen, typedIntoAField, ZOOM_STEP } from './readerBarActs'
import type { ScreenControl } from './readerBarActs'
import type { BarControl } from './readerBarWords'

const CONTROLS = Object.keys(BAR_ACTS) as BarControl[]

/** The command of the app that does what a control of the bar does. */
const IN_THE_APP: Record<BarControl, string> = { flat: 'view.2d', space: 'view.3d', fit: 'view.fit', zoomOut: 'view.zoomOut', zoomIn: 'view.zoomIn', play: 'flow.toggle' }

const key = (typed: string, code: string, held: KeyboardEventInit = {}): KeyboardEvent => new KeyboardEvent('keydown', { key: typed, code, ...held })

describe('the keys of the bar of a reader', () => {
  it.each(CONTROLS)('%s has keys of the command of the app that does the same', (control) => {
    const command = [...viewCommands(), ...flowCommands()].find(({ id }) => id === IN_THE_APP[control])
    expect(command?.keys).toEqual(expect.arrayContaining([...BAR_ACTS[control].keys]))
  })

  it('zooms by the step of the app', () => {
    expect(ZOOM_STEP).toBe(STEP_OF_THE_APP)
  })

  it('are plain keys, with Shift at the most, and no function key: a browser leaves them to its page on a Mac and on Windows', () => {
    const keys = CONTROLS.flatMap((control) => BAR_ACTS[control].keys)
    expect(keys.filter((chord) => isFunctionKey(chord) || /Mod|Ctrl|Alt/.test(chord))).toEqual([])
    expect(CONTROLS.map(keyShown)).toEqual(['2', '3', '1', '-', '=', 'Space'])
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

/** The whole screen of the browser, which jsdom has not. */
const screen = installScreenStandIn()

describe('the whole screen, turned by the last control of the bar', () => {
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

  it('has no key: a key of the bar finds one of its six other controls or nothing', () => {
    expect(Object.keys(BAR_ACTS)).toEqual(['flat', 'space', 'fit', 'zoomOut', 'zoomIn', 'play'])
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

describe('the keys of a drawing whose frame has the whole screen', () => {
  const camera = { panBy: vi.fn() }
  const asked = (typed: string, views: number, held: KeyboardEventInit = {}) => keyOfTheScreen(key(typed, typed, held), views)
  beforeEach(() => {
    screen.reset()
    screen.change(document.documentElement)
    bridge.camera = camera as unknown as CameraApi
  })
  afterEach(() => {
    screen.reset()
    bridge.camera = null
    vi.clearAllMocks()
  })

  it('the arrows move a drawing as the arrows of the app do: each the same way, by the same step', () => {
    WAYS.forEach((way) => {
      const move = asked(way.key, 0)
      if (move && 'move' in move) moveTheDrawing(move.move)
    })
    expect([PAN_STEP, camera.panBy.mock.calls]).toEqual([PAN_OF_THE_APP, WAYS.map(({ x, y }) => [x * PAN_OF_THE_APP, y * PAN_OF_THE_APP])])
  })

  it('with two saved views or more Right and Page Down walk one view on, Left and Page Up one back and Home to the first; Up, Down and End ask nothing', () => {
    expect(['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp', 'Home', 'ArrowUp', 'ArrowDown', 'End'].map((typed) => asked(typed, 2))).toEqual([{ walk: 1 }, { walk: 1 }, { walk: -1 }, { walk: -1 }, { walk: 'first' }, undefined, undefined, undefined])
  })

  it('with fewer than two only the four arrows ask something, and a letter, a digit or a word that an object knows by itself asks nothing with any count of views', () => {
    expect([['PageDown', 'PageUp', 'Home'].map((typed) => asked(typed, 1)), ['l', 'v', '1', 'Backspace', 'constructor', 'toString'].flatMap((typed) => [asked(typed, 0), asked(typed, 5)])]).toEqual([[undefined, undefined, undefined], Array.from({ length: 12 }, () => undefined)])
  })

  it('a key held down walks one view and moves the drawing again and again; with Shift, Ctrl, Cmd or Alt a key is the browser’s', () => {
    const held = ['shiftKey', 'ctrlKey', 'metaKey', 'altKey'].flatMap((with_) => [asked('ArrowRight', 3, { [with_]: true }), asked('ArrowRight', 0, { [with_]: true })])
    expect([asked('ArrowRight', 3, { repeat: true }), asked('ArrowRight', 0, { repeat: true }), held.every((none) => none === undefined)]).toEqual([undefined, { move: [1, 0] }, true])
  })

  it('in the small frame none of them asks anything: the keys are the page’s', () => {
    screen.reset()
    expect(['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageDown', 'PageUp', 'Home'].flatMap((typed) => [asked(typed, 0), asked(typed, 3)]).every((none) => none === undefined)).toBe(true)
  })

  it('no key of them is a function key, and before the stage has a camera a move does nothing and throws nothing', () => {
    bridge.camera = null
    expect([['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageDown', 'PageUp', 'Home'].some(isFunctionKey), () => moveTheDrawing([1, 0])]).toEqual([false, expect.any(Function)])
    expect(() => moveTheDrawing([1, 0])).not.toThrow()
  })
})

describe('the keys that are the viewer’s own while its frame has the whole screen', () => {
  const WORDS = ['layers', 'views', 'find', 'out'] as const satisfies readonly ScreenControl[]
  /** The command of the app that has the same key, and that a reader can never run: each read from the tables of the app. */
  const NEVER_A_READERS: Record<ScreenControl, { id: string; among: () => { id: string; keys?: readonly string[] }[] }> = {
    layers: { id: 'layer.addAbove', among: layerCommands },
    views: { id: 'tool.select', among: toolCommands },
    find: { id: FIND_A_COMMAND, among: helpCommands },
    out: { id: 'edit.delete', among: editCommands },
  }
  /** The three keys as a keyboard sends them: what is typed, and the place of the key. */
  const PRESSES: [typed: string, place: string][] = [
    ['l', 'KeyL'],
    ['v', 'KeyV'],
    ['Backspace', 'Backspace'],
  ]
  const four = (): KeyboardEvent[] => [key('l', 'KeyL'), key('L', 'KeyL', { modifierCapsLock: true }), key('v', 'KeyV'), key('Backspace', 'Backspace')]
  /** The slash as a US keyboard sends it: typed plain, at its own place. */
  const SLASH: [typed: string, place: string] = ['/', 'Slash']
  /** A letter typed alone, from which the registry learns what the keyboard at hand types: a Latin one, and one of another alphabet. */
  const typeALatinLetter = (): void => void chordsFromEvent(key('e', 'KeyE'))
  const typeAnotherAlphabet = (): void => void chordsFromEvent(key('\u05e9', 'KeyA'))
  beforeEach(() => {
    screen.reset()
    screen.change(document.documentElement)
  })
  afterEach(() => screen.reset())

  it('each key finds its word: l, L under Caps Lock, v and Backspace', () => {
    expect(four().map(controlOfTheScreen)).toEqual(['layers', 'layers', 'views', 'out'])
  })

  it('in the small frame the same four answer nothing: there the keys are the page’s', () => {
    screen.reset()
    expect(four().map(controlOfTheScreen)).toEqual([undefined, undefined, undefined, undefined])
  })

  it('with Shift, Ctrl, Cmd or Alt, and at a repeat of a key held down, a key answers nothing; an event that says no key throws nothing', () => {
    const held = PRESSES.flatMap(([typed, place]) => ['shiftKey', 'ctrlKey', 'metaKey', 'altKey', 'repeat'].map((with_) => controlOfTheScreen(key(typed, place, { [with_]: true }))))
    expect(held).toEqual(Array.from({ length: 15 }, () => undefined))
    expect(controlOfTheScreen(new Event('keydown') as KeyboardEvent)).toBeUndefined()
  })

  it('the slash finds Find on four keyboards: typed plain, with Shift at the place of 7, with Shift at the place of the period, and at its place where the layout types another alphabet', () => {
    typeALatinLetter()
    const latin = [key(...SLASH), key('/', 'Digit7', { shiftKey: true }), key('/', 'Period', { shiftKey: true })].map(controlOfTheScreen)
    typeAnotherAlphabet()
    const other = controlOfTheScreen(key('.', 'Slash'))
    // The rows after this one read a Latin keyboard again.
    typeALatinLetter()
    expect([...latin, other]).toEqual(['find', 'find', 'find', 'find'])
  })

  it('the slash of the number pad finds Find too: it types the slash', () => {
    typeALatinLetter()
    expect(controlOfTheScreen(key('/', 'NumpadDivide'))).toBe('find')
  })

  it('the question mark answers nothing, nor does the slash with Ctrl, Cmd or Alt, at a repeat, or in the small frame', () => {
    typeALatinLetter()
    const onTheScreen = [key('?', 'Slash', { shiftKey: true }), ...['ctrlKey', 'metaKey', 'altKey', 'repeat'].map((with_) => key(...SLASH, { [with_]: true }))].map(controlOfTheScreen)
    screen.reset()
    expect([...onTheScreen, controlOfTheScreen(key(...SLASH))]).toEqual(Array.from({ length: 6 }, () => undefined))
  })

  it('a key that says a name and types no letter at the place of L or V answers nothing: a dead key, a key of an input method', () => {
    expect([key('Dead', 'KeyL'), key('Process', 'KeyL'), key('Process', 'KeyV'), key('Unidentified', 'KeyV')].map(controlOfTheScreen)).toEqual([undefined, undefined, undefined, undefined])
  })

  it.each(WORDS)('the key of %s is a key of a command of the app that a reader can never run', (word) => {
    const { id, among } = NEVER_A_READERS[word]
    expect(among().find((command) => command.id === id)?.keys).toContain(SCREEN_KEYS[word])
  })

  it('are no keys of the bar, of the walks and the moves or of the way out; none is a function key and none holds Mod, Ctrl, Alt or Shift', () => {
    const keys = Object.values(SCREEN_KEYS)
    const ofTheBar = CONTROLS.flatMap((control) => BAR_ACTS[control].keys)
    expect([Object.keys(SCREEN_KEYS), keys.filter((chord) => ofTheBar.includes(chord) || chord === OUT_KEY || isFunctionKey(chord) || /Mod|Ctrl|Alt|Shift/.test(chord))]).toEqual([[...WORDS], []])
    const elsewhere = [...PRESSES, SLASH].flatMap(([typed, place]) => [controlOfKey(key(typed, place)), keyOfTheScreen(key(typed, place), 0), keyOfTheScreen(key(typed, place), 3)])
    expect(elsewhere).toEqual(Array.from({ length: 12 }, () => undefined))
    expect(WORDS.map(screenKeyShown)).toEqual(keys.map((chord) => formatChord(chord)))
  })

  it('the letter f answers nothing in any table, and the turn of the screen is the act of no key', () => {
    const f = key('f', 'KeyF')
    expect([controlOfKey(f), keyOfTheScreen(f, 0), keyOfTheScreen(f, 3), isTheWayOut(f), controlOfTheScreen(f)]).toEqual([undefined, undefined, undefined, false, undefined])
    expect(Object.keys(SCREEN_KEYS)).not.toContain('screen')
  })
})

describe('a key that is typed into a field', () => {
  /** The key as it comes down in `tag`, heard where the frame hears its keys: at the window. */
  function typedInto(tag: string, typed: string, held: KeyboardEventInit = {}): KeyboardEvent {
    const into = document.body.appendChild(document.createElement(tag))
    let heard: KeyboardEvent | undefined
    const hear = (pressed: KeyboardEvent): void => void (heard = pressed)
    window.addEventListener('keydown', hear)
    into.dispatchEvent(new KeyboardEvent('keydown', { key: typed, code: typed, bubbles: true, ...held }))
    window.removeEventListener('keydown', hear)
    into.remove()
    return heard!
  }
  /** Every key that a table of the viewer answers, and the keys of a field that no table answers yet. */
  const KEYS = [...Object.values(BAR_ACTS).flatMap((act) => act.keys.map((chord) => chord.replace('Shift+', ''))), 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageDown', 'PageUp', 'Home', OUT_KEY, 'Backspace', 'a', 'l', 'v', 'Z', ' ']
  /** What the four tables of keys answer to a key, for a drawing with `views` saved views. */
  const answered = (pressed: KeyboardEvent, views: number) => [controlOfKey(pressed), keyOfTheScreen(pressed, views), isTheWayOut(pressed), controlOfTheScreen(pressed)]
  const SOURCES = join(__dirname)

  afterEach(() => screen.reset())

  it('is the field’s alone: no table of keys answers it, in the small frame and on the whole screen, with saved views and without', () => {
    const nothing = [undefined, undefined, false, undefined]
    const inTheSmallFrame = KEYS.flatMap((typed) => [answered(typedInto('input', typed), 0), answered(typedInto('input', typed), 3)])
    screen.change(document.documentElement)
    const onTheScreen = KEYS.flatMap((typed) => [answered(typedInto('input', typed), 0), answered(typedInto('input', typed), 3), answered(typedInto('textarea', typed), 3)])
    expect([inTheSmallFrame, onTheScreen]).toEqual([inTheSmallFrame.map(() => nothing), onTheScreen.map(() => nothing)])
  })

  it('the slash is a letter of the field that it is typed into, an input or a textarea; on a control the whole screen answers it', () => {
    screen.change(document.documentElement)
    const slashInto = (tag: string) => answered(typedInto(tag, '/', { code: 'Slash' }), 3)
    expect([slashInto('input'), slashInto('textarea'), slashInto('button')]).toEqual([
      [undefined, undefined, false, undefined],
      [undefined, undefined, false, undefined],
      [undefined, undefined, false, 'find'],
    ])
  })

  it('the same keys are answered where they come down on a control or on the stage: a digit by the bar, an arrow and the viewer’s own keys by the whole screen, Escape by the way out', () => {
    expect([controlOfKey(typedInto('button', '2')), isTheWayOut(typedInto('div', OUT_KEY)), typedIntoAField(typedInto('button', '2')), typedIntoAField(key('2', 'Digit2'))]).toEqual(['flat', true, false, false])
    screen.change(document.documentElement)
    expect([keyOfTheScreen(typedInto('button', 'ArrowRight'), 2), keyOfTheScreen(typedInto('div', 'ArrowLeft'), 0)]).toEqual([{ walk: 1 }, { move: [-1, 0] }])
    expect([controlOfTheScreen(typedInto('button', 'l')), controlOfTheScreen(typedInto('button', 'v')), controlOfTheScreen(typedInto('div', 'Backspace'))]).toEqual(['layers', 'views', 'out'])
  })

  it('every table of keys asks the one rule: each function of the acts that reads a key, and the acts are the only file of the viewer that reads which key came down', () => {
    const acts = readFileSync(join(SOURCES, 'readerBarActs.ts'), 'utf8')
    const tables = [...acts.matchAll(/export function (\w+)\(pressed: KeyboardEvent.*\n([\s\S]*?)\n\}/g)].filter(([, name]) => name !== 'typedIntoAField')
    expect(tables.map(([, name]) => name)).toEqual(['controlOfKey', 'keyOfTheScreen', 'isTheWayOut', 'controlOfTheScreen'])
    expect(tables.filter(([, , body]) => !body.includes('typedIntoAField(pressed)')).map(([, name]) => name)).toEqual([])
    const sources = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    const readAKey = sources.filter((file) => /pressed\.key\b|chordsFromEvent\(/.test(readFileSync(join(SOURCES, file), 'utf8')))
    expect(readAKey.sort()).toEqual(['nameFinder.tsx', 'readerBarActs.ts'])
  })
})
