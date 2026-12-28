// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { press } from '../commands/defs/testkit'
import { atEveryPlace } from '../commands/letterPlacesTestkit'
import { splitDefs } from '../commands/meta'
import { MAX_RESULTS } from '../commands/palette/model'
import { nameTypedFor } from '../commands/palette/typedName'
import { chordTokens, installHotkeys, registerCommands, unregisterCommands } from '../commands/registry'
import { startShell } from '../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../store/typedLetters'
import { useUI } from '../store/uiStore'
import { CommandPalette } from './CommandPalette'

/**
 * The line under the list of commands as it is drawn, on a registry of three commands: what it says of the row
 * in hand, and whether that row is described by it. The rule is `aboutRow`'s and is tested with the model
 * (src/commands/palette/model.test.ts, aboutRegistry.test.ts); this is the component's wiring. How tall the
 * line is and where the keys under it stand is seen in the running app.
 *
 * And when the command of a chosen row runs: within the Enter that chose it, once the click that chose it is over.
 *
 * And the word a row was found by, beside a title that does not show why the row came.
 *
 * And the row a person lit: it stays lit while the list changes by itself, and gives way when they type.
 */

const run = () => {}

beforeAll(() => {
  // All three in the first group of the list, so that they are its first three rows.
  registerCommands(
    splitDefs([
      { id: 'test.wrap', title: 'Wrap the selection', group: 'Tools', run, enabled: () => false, meta: { hint: 'It becomes one new shape', unavailable: 'Select two shapes or more first' } },
      { id: 'test.fit', title: 'Zoom to fit', group: 'Tools', run, meta: { hint: 'The whole drawing in view' } },
      { id: 'test.paste', title: 'Paste style', group: 'Tools', run, enabled: () => false, meta: { unavailable: 'Copy a style first' } },
    ]),
  )
})

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<CommandPalette />))
  act(() => useUI.getState().openDialog('palette'))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

/** The Down key in the field, as many times as asked: the next row is in hand. */
function down(times: number): void {
  const field = document.querySelector<HTMLElement>('.palette [role="combobox"]')
  for (let i = 0; i < times; i++) act(() => void field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })))
}

/** The row in hand and the line under the list, as a person and a screen reader are given them. */
function inHand() {
  const row = document.querySelector<HTMLElement>('.palette [role="option"][aria-selected="true"]')
  const line = document.querySelector<HTMLElement>('.palette .palette__about')
  return {
    title: row?.querySelector('.palette__title')?.textContent,
    greyed: row?.getAttribute('aria-disabled') === 'true',
    secondLine: row?.querySelector('.palette__hint')?.textContent,
    line: line?.textContent,
    describedByTheLine: row?.getAttribute('aria-describedby') === line?.id && !!line?.id,
    described: row?.hasAttribute('aria-describedby'),
  }
}

describe('the line under the list of commands', () => {
  it('says of a greyed row in hand what its command does and then what it waits for, and the row is described by that line', () => {
    expect(inHand()).toEqual({
      title: 'Wrap the selection',
      greyed: true,
      secondLine: 'Select two shapes or more first',
      line: 'It becomes one new shape. Select two shapes or more first.',
      describedByTheLine: true,
      described: true,
    })
  })

  it('says of a row that can run what the row says, and that row is not described by it', () => {
    down(1)
    expect(inHand()).toEqual({ title: 'Zoom to fit', greyed: false, secondLine: 'The whole drawing in view', line: 'The whole drawing in view', describedByTheLine: false, described: false })
  })

  it('says of a greyed row with no second line its reason alone, and that row is not described by it', () => {
    down(2)
    expect(inHand()).toEqual({ title: 'Paste style', greyed: true, secondLine: 'Copy a style first', line: 'Copy a style first', describedByTheLine: false, described: false })
  })
})

/** Types into the list's field, as a keyboard does. */
function type(text: string): void {
  const field = document.querySelector<HTMLInputElement>('.palette input')
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(field, text)
    field?.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('a row that another name found', () => {
  beforeAll(() => {
    registerCommands(splitDefs([{ id: 'test.store', title: 'Object store', group: 'Tools', run, meta: { names: ['S3'] } }]))
  })

  const row = () => document.querySelector<HTMLElement>('.palette [data-command="test.store"]')

  it('says the word beside its title, inside the row, so that it is read with the row', () => {
    type('s3')
    expect(row()?.querySelector('.palette__title')?.textContent).toBe('Object store')
    expect(row()?.querySelector('.palette__also')?.textContent).toBe('also: S3')
    expect(row()?.getAttribute('role')).toBe('option')
  })

  it('says nothing more where the title shows why the row came', () => {
    type('store')
    expect(row()?.querySelector('.palette__title mark')?.textContent).toBe('store')
    expect(row()?.querySelector('.palette__also')).toBeNull()
  })
})

describe('the command of a row that is chosen in the list of commands', () => {
  /** A field of the app's own, as a command that asks for a name opens one: it takes the keyboard. */
  const field = document.createElement('input')
  /** What had the keyboard before the list opened: the page, which is to say the stage, unless a test says otherwise. */
  let keyboardWasOn: Element = document.body
  /** What the asking command found when it ran; null until it has run. */
  let found: { listGone: boolean; keyboardBack: boolean } | null = null
  /** How often the letter of the stage's tool armed it. */
  let armed = 0
  let removeHotkeys = (): void => {}

  beforeAll(() => {
    registerCommands(
      splitDefs([
        {
          id: 'test.ask',
          title: 'Ask for a name',
          group: 'Tools',
          run: () => {
            found = { listGone: document.querySelector('.palette') === null, keyboardBack: document.activeElement === keyboardWasOn }
            document.body.append(field)
            field.focus()
          },
        },
        // A tool of the stage: its letter arms it wherever no field has the keyboard.
        { id: 'test.tool', title: 'Text', group: 'Tools', keys: ['T'], run: () => void (armed += 1) },
      ]),
    )
  })

  beforeEach(() => {
    keyboardWasOn = document.body
    found = null
    armed = 0
    removeHotkeys = installHotkeys()
  })

  /** Lets a timer's turn pass, as the end of a click does. */
  const aTimersTurn = (): Promise<void> =>
    act(async () => {
      await new Promise((done) => setTimeout(done, 0))
    })

  afterEach(async () => {
    // A command that was put off has run before the next test begins.
    await aTimersTurn()
    removeHotkeys()
    field.remove()
  })

  /** The arrows down to a command's row. */
  function light(id: string): void {
    const inHandNow = () => document.querySelector('.palette [role="option"][aria-selected="true"]')?.getAttribute('data-command')
    for (let presses = 0; presses < 12 && inHandNow() !== id; presses++) down(1)
  }

  /** Enter in the list's field, as the keyboard sends it or as an input method marks it. */
  const enterInTheField = (marked: KeyboardEventInit = {}): void => act(() => void press('Enter', document.querySelector('.palette [role="combobox"]') ?? document.body, marked))

  /** The arrows down to a command's row, then Enter in the list's field. */
  function chooseWithEnter(id: string): void {
    light(id)
    enterInTheField()
  }

  it('is not run by the Enter that ends a word of an input method, marked as composing or by key code 229; the Enter after it runs it', () => {
    light('test.ask')
    for (const ofInputMethod of [{ isComposing: true }, { keyCode: 229 }]) enterInTheField(ofInputMethod)
    expect({ ran: found !== null, listOpen: document.querySelector('.palette') !== null }).toEqual({ ran: false, listOpen: true })
    enterInTheField()
    expect(found).not.toBeNull()
  })

  it('runs within the Enter that chose it: a letter typed at once goes to the field the command opened and arms no tool of the stage', () => {
    chooseWithEnter('test.ask')
    act(() => void press('T', document.activeElement ?? document.body))
    expect({ keyboardInTheField: document.activeElement === field, armed }).toEqual({ keyboardInTheField: true, armed: 0 })
  })

  it('finds, when it runs, the list gone and the keyboard back where it was before the list opened', async () => {
    const button = document.createElement('button')
    document.body.append(button)
    act(() => useUI.getState().openDialog(null))
    button.focus()
    keyboardWasOn = button
    act(() => useUI.getState().openDialog('palette'))
    chooseWithEnter('test.ask')
    await aTimersTurn()
    button.remove()
    expect(found).toEqual({ listGone: true, keyboardBack: true })
  })

  // The kit lets go of what the pointer focused a timer's turn after a click (ui/kit/focus.ts, rule 1), and the
  // stage ends its press at the click: a command that ran within the click would lose the keyboard it put on a control.
  it('runs once the click that chose it is over, not within it', async () => {
    act(() => document.querySelector<HTMLElement>('.palette [data-command="test.ask"]')?.click())
    const withinTheClick = found !== null
    await aTimersTurn()
    expect({ withinTheClick, afterIt: found !== null }).toEqual({ withinTheClick: false, afterIt: true })
  })
})

describe('a name typed after the words of a row', () => {
  beforeAll(() => {
    // The command the pair of “arrow to” names (src/commands/palette/stepsAside.ts), as the app has it: it asks for a name in a dialog.
    registerCommands(splitDefs([{ id: 'insert.connectTo', title: 'Connect this shape to…', group: 'Tools', keywords: 'join link arrow line', run: () => useUI.getState().openDialog('connectTo') }]))
  })

  /** What was typed, then Enter in the list's field: the dialog that is open after it and the name it begins with. */
  function typedThenEnter(text: string) {
    act(() => useUI.getState().openDialog('palette'))
    type(text)
    act(() => void press('Enter', document.querySelector('.palette [role="combobox"]') ?? document.body))
    return { dialog: useUI.getState().dialog, begins: nameTypedFor('connectTo') }
  }

  it('goes with the command that Enter runs, to the dialog it opens; with no name after the words the dialog begins empty', () => {
    expect(typedThenEnter('arrow to the client')).toEqual({ dialog: 'connectTo', begins: 'client' })
    expect(typedThenEnter('arrow to')).toEqual({ dialog: 'connectTo', begins: '' })
  })
})

describe('the row a person lit in the list of commands', () => {
  /** The ids of the commands that ran, in the order they ran. */
  let ran: string[] = []
  const knit = (id: string, title: string) => ({ id, title, group: 'Tools' as const, run: () => void ran.push(id) })
  /** A command that registers while the list is open, as one does at a slow start: its title is the typed word alone, so it sorts first. */
  const registerLate = (): void => act(() => registerCommands(splitDefs([knit('test.knit', 'Knit')])))

  beforeEach(() => {
    ran = []
    act(() => {
      unregisterCommands(['test.knit', 'test.knitOne', 'test.knitTwo'])
      registerCommands(splitDefs([knit('test.knitOne', 'Knit one'), knit('test.knitTwo', 'Knit two')]))
    })
  })

  const titles = () => [...document.querySelectorAll('.palette [role="option"] .palette__title')].map((title) => title.textContent)
  const lit = () => document.querySelector('.palette [role="option"][aria-selected="true"] .palette__title')?.textContent
  const enter = (): void => act(() => void press('Enter', document.querySelector('.palette [role="combobox"]') ?? document.body))
  /** The pointer moved onto a row, as a mouse does. */
  const pointAt = (id: string): void => act(() => void document.querySelector(`.palette [data-command="${id}"]`)?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))

  it('stays lit when a command that registers late comes in above it, and Enter runs it', () => {
    type('knit')
    down(1)
    registerLate()
    expect({ rows: titles(), lit: lit() }).toEqual({ rows: ['Knit', 'Knit one', 'Knit two'], lit: 'Knit two' })
    enter()
    expect(ran).toEqual(['test.knitTwo'])
  })

  it('stays lit where the pointer lit it, and Enter runs it', () => {
    type('knit')
    pointAt('test.knitTwo')
    registerLate()
    expect(lit()).toBe('Knit two')
    enter()
    expect(ran).toEqual(['test.knitTwo'])
  })

  it('stays lit where the pointer rests on the first row: a command that registers late and sorts first does not take the highlight', () => {
    type('knit')
    pointAt('test.knitOne')
    registerLate()
    expect(lit()).toBe('Knit one')
  })

  it('gives way to the first command when the person types, also where they type the same words again', () => {
    type('knit')
    down(1)
    type('kni')
    const afterALetterLess = lit()
    type('knit')
    expect({ rows: titles(), afterALetterLess, afterTheSameWords: lit() }).toEqual({ rows: ['Knit one', 'Knit two'], afterALetterLess: 'Knit one', afterTheSameWords: 'Knit one' })
  })

  it('gives way to the first command when its row is gone from the list', () => {
    type('knit')
    down(1)
    act(() => unregisterCommands(['test.knitTwo']))
    expect({ rows: titles(), lit: lit() }).toEqual({ rows: ['Knit one'], lit: 'Knit one' })
  })

  it('is the first command of the list as it stands where the person lit none: a command that registers late and sorts first is lit, and Enter runs it', () => {
    type('knit')
    registerLate()
    expect(lit()).toBe('Knit')
    enter()
    expect(ran).toEqual(['test.knit'])
  })

  describe('in a list that shows a few rows at a time', () => {
    const ABOVE = ['a', 'b', 'c', 'd', 'e', 'f'].map((letter) => knit(`test.knitAbove.${letter}`, `Knit above ${letter}`))
    const list = () => document.querySelector<HTMLElement>('.palette .palette__list')
    const litRow = () => document.querySelector<HTMLElement>('.palette [role="option"][aria-selected="true"]')

    beforeEach(() => {
      // jsdom lays nothing out: the list is given the height of a few rows here.
      Object.defineProperty(list(), 'clientHeight', { configurable: true, value: 150 })
      // A command of a later group: the commands of the first group stand above it, and so does one that registers there late.
      act(() => registerCommands(splitDefs([{ ...knit('test.knitLast', 'Knit last'), group: 'Edit' as const }])))
    })

    afterEach(() => {
      act(() => unregisterCommands(['test.knitLast', ...ABOVE.map((command) => command.id)]))
    })

    /** The arrows down to the row of a title. */
    function downTo(title: string): void {
      for (let presses = 0; presses < 80 && lit() !== title; presses++) down(1)
    }

    /** What is lit once six commands have come in above the lit row, and whether that row stands whole inside the list's box. */
    function afterRowsComeInAbove() {
      act(() => registerCommands(splitDefs(ABOVE)))
      const top = parseFloat(litRow()?.style.top ?? '')
      const scrolled = list()?.scrollTop ?? 0
      return { lit: lit(), inSight: top >= scrolled && top + parseFloat(litRow()?.style.height ?? '') <= scrolled + 150 }
    }

    it('stays in sight when rows come in above it, lit with the keys', () => {
      downTo('Knit last')
      expect(afterRowsComeInAbove()).toEqual({ lit: 'Knit last', inSight: true })
    })

    it('stays in sight when rows come in above it, lit with the pointer', () => {
      // The keys bring the row into the list's box and go one row up; the pointer then lights it.
      downTo('Knit last')
      act(() => void document.querySelector('.palette [role="combobox"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })))
      pointAt('test.knitLast')
      expect(afterRowsComeInAbove()).toEqual({ lit: 'Knit last', inSight: true })
    })
  })
})

describe('a list of commands that holds the best of what was found and not all of it', () => {
  const MANY = Array.from({ length: MAX_RESULTS + 14 }, (_, at) => ({ id: `test.tatting.${at}`, title: `Tatting ${at}`, group: 'Tools' as const, run }))
  const atTheEnd = () => document.querySelector('.palette [role="listbox"]')?.lastElementChild

  beforeEach(() => act(() => registerCommands(splitDefs(MANY))))
  afterEach(() => act(() => unregisterCommands(MANY.map((one) => one.id))))

  it('says at its end how many more there are, in a line that is no row', () => {
    type('tatting')
    expect(atTheEnd()?.textContent).toBe('and 14 more: type more of the name')
    expect(atTheEnd()?.getAttribute('role')).toBe('presentation')
  })

  it('says nothing there where every one that was found is listed, and with nothing typed', () => {
    type('tatting 73')
    expect(document.querySelector('.palette__more')).toBeNull()
    type('')
    expect(document.querySelector('.palette__more')).toBeNull()
  })
})

describe('the key cap of a row where a typed letter starts the name of a shape', () => {
  const CHAT = 'test.chat'
  const SELECT = 'test.select'
  /** The caps of the key a row shows; none where it shows no key. */
  const caps = (id: string) => [...document.querySelectorAll(`.palette [data-command="${id}"] .palette__keys .k-kbd__key`)].map((cap) => cap.textContent)
  /** Both rows, found by the word that their titles share: the list draws only the rows in sight. */
  const shown = () => {
    type('purl')
    return [caps(CHAT), caps(SELECT)]
  }
  /** The list closed and opened again, as it is after a person went to another place. */
  const reopen = (): void => {
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('palette'))
  }
  const LETTERS = [chordTokens('J'), chordTokens('V')]
  const NO_LETTER = [chordTokens('Mod+J'), []]

  beforeEach(() => {
    act(() => {
      startShell('lean')
      registerCommands(splitDefs([{ id: CHAT, title: 'Purl the chat', group: 'Tools', keys: ['J', 'Mod+J'], run }, { id: SELECT, title: 'Purl tool', group: 'Tools', keys: ['V'], run }]))
    })
  })

  afterEach(() => {
    act(() => {
      unregisterCommands([CHAT, SELECT])
      resetTypedLetters()
      startShell('full')
      useUI.setState({ appMode: 'factory', factoryView: 'build' })
    })
  })

  it('is the other key of the command, or none; where a letter runs its command it is the letter', () => {
    const met = atEveryPlace((letterDoes, where) => {
      reopen()
      expect(shown(), where).toEqual(letterDoes === 'shortcut' ? LETTERS : NO_LETTER)
    })
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
  })

  it('is the letter again the moment a person gives the letters back to the shortcuts, with the list open; and in the advanced UI', () => {
    expect(shown()).toEqual(NO_LETTER)
    act(() => chooseTypedLetters('shortcuts'))
    expect(shown()).toEqual(LETTERS)
    act(() => chooseTypedLetters('shape'))
    expect(shown()).toEqual(NO_LETTER)
    act(() => startShell('full'))
    reopen()
    expect(shown()).toEqual(LETTERS)
  })
})
