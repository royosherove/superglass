// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { press } from '../commands/defs/testkit'
import { splitDefs } from '../commands/meta'
import { nameTypedFor } from '../commands/palette/typedName'
import { installHotkeys, registerCommands } from '../commands/registry'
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

  /** The arrows down to a command's row, then Enter in the list's field. */
  function chooseWithEnter(id: string): void {
    const inHandNow = () => document.querySelector('.palette [role="option"][aria-selected="true"]')?.getAttribute('data-command')
    for (let presses = 0; presses < 12 && inHandNow() !== id; presses++) down(1)
    act(() => void press('Enter', document.querySelector('.palette [role="combobox"]') ?? document.body))
  }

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
