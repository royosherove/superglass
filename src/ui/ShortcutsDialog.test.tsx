// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { atEveryPlace } from '../commands/letterPlacesTestkit'
import { splitDefs } from '../commands/meta'
import { registerCommands, setSingleKeysEnabled, unregisterCommands } from '../commands/registry'
import { LETTERS_RUN_SHORTCUTS } from '../factory/words/leanLines'
import { startShell } from '../store/shellChoice'
import { chooseTypedLetters, typedLetters } from '../store/typedLetters'
import { useUI } from '../store/uiStore'
import { FROM_PATH_TITLE } from './factory/shellWords'
import { ShortcutsDialog } from './ShortcutsDialog'

/**
 * The cheat sheet as it is drawn, on a registry of a dozen commands: where the eight chords of the grammar and
 * the open view's commands stand in the DOM (docs/design/ai-factory-spec.md, 2.6 and check 30). What the sheet
 * holds over the app's real commands is src/commands/cheatsheet/sheet.test.ts; how it looks and scrolls is seen
 * in the running app.
 */

const run = () => {}
const own = (view: 'build' | 'observe') => ({ only: 'factory' as const, view })

beforeAll(() => {
  registerCommands(
    splitDefs([
      { id: 'tool.select', title: 'Select tool', group: 'Tools', keys: ['V'], run },
      { id: 'flow.toggle', title: 'Play data flow', group: 'Flow', keys: ['P'], run, meta: { only: 'basic' } },
      { id: 'factory.view.build', title: 'Go to Build', group: 'Factory', keys: ['Shift+1'], run },
      { id: 'factory.present', title: 'Present', group: 'Factory', keys: ['Shift+5'], run, meta: { only: 'factory' } },
      { id: 'run.stepForward', title: 'Next step', group: 'Factory', keys: ["'"], run, meta: { only: 'factory' } },
      { id: 'run.stepForward.page', title: 'Next step', group: 'Factory', keys: ['PageDown'], hidden: true, run, meta: { only: 'factory' } },
      { id: 'scenario.fromHere', title: FROM_PATH_TITLE, group: 'Factory', keys: ['Shift+7'], run, meta: { only: 'factory' } },
      { id: 'build.edit', title: 'Edit what it does in a run', group: 'Factory', keys: ['Shift+Q'], run, meta: own('build') },
      { id: 'build.finding.next', title: 'Go to the next thing to fix', group: 'Factory', keys: ['Shift+Y', 'Shift+9'], run, meta: own('build') },
      { id: 'build.copy', title: 'Copy the factory as text', group: 'Factory', run, meta: own('build') },
      { id: 'observe.trace', title: 'Go to the list', group: 'Factory', keys: ['Shift+Q'], run, meta: own('observe') },
      { id: 'help.shortcuts', title: 'Keyboard shortcuts', group: 'Help', keys: ['Shift+/'], run },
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
  act(() => root.render(<ShortcutsDialog />))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
  act(() => setSingleKeysEnabled(true))
})

function open(appMode: 'factory' | 'basic', factoryView: 'build' | 'story' | 'simulate' | 'observe' = 'build'): void {
  act(() => useUI.setState({ appMode, factoryView }))
  act(() => useUI.getState().openDialog('shortcuts'))
}

const sections = () => [...document.querySelectorAll<HTMLElement>('.cheatsheet section.cheatsheet__section')]
const headings = () => sections().map((section) => section.querySelector('h3')?.textContent)
const section = (title: string) => sections().find((one) => one.getAttribute('aria-label') === title)
const rows = (within: Element | undefined) => [...(within?.querySelectorAll<HTMLElement>('.cheatsheet__row:not(.cheatsheet__row--pointer)') ?? [])]
/** A row as it reads: its key in the model, its words, and each chord as its caps. */
const read = (row: HTMLElement) => [
  row.getAttribute('data-row'),
  row.querySelector('.cheatsheet__title')?.textContent,
  [...row.querySelectorAll('.cheatsheet__keys .k-kbd')].map((chord) => [...chord.querySelectorAll('.k-kbd__key')].map((cap) => cap.textContent).join(' ')),
]
/** The runs of columns the sheet is drawn in, each as the sections it holds; `band` for the one at the top. */
const runs = () =>
  [...document.querySelectorAll<HTMLElement>('.cheatsheet .cheatsheet__columns')].map((run) => ({
    band: run.classList.contains('cheatsheet__band'),
    sections: [...run.children].map((one) => one.getAttribute('aria-label')),
  }))

function type(text: string): void {
  const field = document.querySelector<HTMLInputElement>('.cheatsheet input[aria-label="Filter shortcuts"]')!
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('the cheat sheet in AI factory', () => {
  it('draws Factory first, the eight chords of the grammar as its last rows in one block, then the open view’s section', () => {
    open('factory', 'build')
    expect(headings()).toEqual(['Factory', 'Build', 'Tools', 'Help', 'Mouse'])
    const factory = section('Factory')!
    const blocks = [...factory.querySelectorAll<HTMLElement>('.cheatsheet__block')]
    expect(blocks).toHaveLength(1)
    // One group, named for a screen reader; the caption is the same words, for the eye.
    expect(blocks[0].getAttribute('role')).toBe('group')
    expect(blocks[0].getAttribute('aria-label')).toBe('In every view')
    expect(blocks[0].querySelector('.cheatsheet__caption')?.textContent).toBe('In every view')
    expect(blocks[0].querySelector('.cheatsheet__caption')?.getAttribute('aria-hidden')).toBe('true')
    // The table of 2.6: its order, its words, one chord a row.
    const shift = rows(blocks[0]).map(read)
    expect(shift.map(([key]) => key)).toEqual(['factory.present', 'grammar:Shift+6', 'scenario.fromHere', 'grammar:Shift+8', 'grammar:Shift+9', 'grammar:Shift+Y', 'grammar:Shift+Z', 'grammar:Shift+Q'])
    expect(shift.map(([, title]) => title)).toEqual([
      'Present',
      'Add one of what this view makes',
      FROM_PATH_TITLE,
      'Previous in this view’s list',
      'Next in this view’s list',
      'Go to the next thing that needs a look',
      'Do what is offered here',
      'Edit what is here',
    ])
    expect(shift.map(([, , chords]) => chords)).toEqual([['Shift 5'], ['Shift 6'], ['Shift 7'], ['Shift 8'], ['Shift 9'], ['Shift Y'], ['Shift Z'], ['Shift Q']])
    // They are the section's last rows: the shared commands come before, outside the block.
    expect(rows(factory).map(read).map(([key]) => key)).toEqual(['factory.view.build', 'run.stepForward', ...shift.map(([key]) => key)])
    expect(rows(factory).slice(0, 2).every((row) => row.closest('.cheatsheet__block') === null)).toBe(true)
    // Once on the whole sheet.
    expect(document.querySelectorAll('.cheatsheet .cheatsheet__block')).toHaveLength(1)
    // Under the view's name: its commands that have a chord, with their own titles, and no caption.
    expect(rows(section('Build')).map(read)).toEqual([
      ['build.edit', 'Edit what it does in a run', ['Shift Q']],
      ['build.finding.next', 'Go to the next thing to fix', ['Shift Y', 'Shift 9']],
    ])
    expect(section('Build')!.querySelector('.cheatsheet__block')).toBeNull()
  })

  it('draws the open view’s section and no other: Observe’s in Observe, none for a view with no command on a chord', () => {
    open('factory', 'observe')
    expect(headings()).toEqual(['Factory', 'Observe', 'Tools', 'Help', 'Mouse'])
    expect(rows(section('Observe')).map(read)).toEqual([['observe.trace', 'Go to the list', ['Shift Q']]])
    act(() => useUI.getState().openDialog(null))
    open('factory', 'story')
    expect(headings()).toEqual(['Factory', 'Tools', 'Help', 'Mouse'])
    // The grammar is the same in every view.
    expect(rows(section('Factory')!.querySelector('.cheatsheet__block') ?? undefined)).toHaveLength(8)
  })

  it('draws Factory and the open view’s section as a band of their own, above the other groups (check 30 at 1280 x 720)', () => {
    open('factory', 'build')
    // Two runs of columns: the band is balanced by itself, so all of it is in view when the sheet opens.
    expect(runs()).toEqual([
      { band: true, sections: ['Factory', 'Build'] },
      { band: false, sections: ['Tools', 'Help', 'Mouse'] },
    ])
    // The band comes first in the sheet, and the grammar stands in it, inside Factory.
    const band = document.querySelector('.cheatsheet .cheatsheet__band')!
    expect(band.parentElement?.firstElementChild).toBe(band)
    expect(band.querySelector('section[aria-label="Factory"] .cheatsheet__block')).not.toBeNull()
    act(() => useUI.getState().openDialog(null))
    // A view with no command on a chord: Factory alone is the band.
    open('factory', 'story')
    expect(runs()).toEqual([
      { band: true, sections: ['Factory'] },
      { band: false, sections: ['Tools', 'Help', 'Mouse'] },
    ])
  })

  it('draws what the filter finds as one run of columns, and the band again when the filter is emptied', () => {
    open('factory', 'build')
    type('go to')
    expect(runs()).toHaveLength(1)
    expect(runs()[0].band).toBe(false)
    // Rows of Factory and of Build are found, and stand in that one run.
    expect(runs()[0].sections).toEqual(expect.arrayContaining(['Factory', 'Build']))
    expect(document.querySelector('.cheatsheet .cheatsheet__band')).toBeNull()
    type('')
    expect(runs().map((run) => run.band)).toEqual([true, false])
    expect(runs()[0].sections).toEqual(['Factory', 'Build'])
  })

  it('keeps the caption over the rows of the grammar that the filter finds, and drops it with them', () => {
    open('factory', 'build')
    // "Previous in this view’s list", "Next in this view’s list". "list" alone also finds a row of the pointer map
    // (a plate at the rim of a diagram inside a shape: "A click on the plate opens the list").
    type('view’s list')
    expect(headings()).toEqual(['Factory'])
    const block = section('Factory')!.querySelector('.cheatsheet__block')!
    expect(block.querySelector('.cheatsheet__caption')?.textContent).toBe('In every view')
    expect(rows(block).map(read).map(([key]) => key)).toEqual(['grammar:Shift+8', 'grammar:Shift+9'])
    type('go to build')
    expect(rows(section('Factory')).map(read).map(([key]) => key)).toEqual(['factory.view.build'])
    expect(document.querySelector('.cheatsheet .cheatsheet__block')).toBeNull()
  })

  it('has neither while single-key shortcuts are off: the Page key stays, and the note says why', () => {
    act(() => setSingleKeysEnabled(false))
    open('factory', 'build')
    expect(headings()).toEqual(['Factory', 'Mouse'])
    expect(rows(section('Factory')).map(read)).toEqual([['run.stepForward', 'Next step', ['PgDn']]])
    expect(document.querySelector('.cheatsheet .cheatsheet__block')).toBeNull()
    // With no grammar to show there is no band either: one run of columns, as before.
    expect(runs()).toEqual([{ band: false, sections: ['Factory', 'Mouse'] }])
    expect(document.querySelector('.cheatsheet__note')?.textContent).toContain('Single-key shortcuts are off')
  })
})

describe('the note under the filter', () => {
  /** The note's sentence, and the caps of the key that follows it. */
  const note = () => {
    const said = document.querySelector('.cheatsheet__note')
    return [said?.firstChild?.textContent, [...(said?.querySelectorAll('.k-kbd__key') ?? [])].map((cap) => cap.textContent).at(-1)]
  }

  it('names the list of commands, with the key that opens it, whether single-key shortcuts are on or off', () => {
    open('basic')
    expect(note()).toEqual(['Every command, with or without a shortcut, is in the list of commands: ', 'K'])
    act(() => setSingleKeysEnabled(false))
    expect(note()).toEqual(['Single-key shortcuts are off, so they are left out here. “Use single-key shortcuts” in the list of commands turns them back on: ', 'K'])
  })

  describe('where a typed letter starts the name of a shape', () => {
    const EVERY_COMMAND = 'Every command, with or without a shortcut, is in the list of commands: '
    const LETTERS = 'view.shell.letters'
    const reopen = (): void => {
      act(() => useUI.getState().openDialog(null))
      act(() => useUI.getState().openDialog('shortcuts'))
    }

    afterEach(() => {
      act(() => {
        unregisterCommands([LETTERS])
        startShell('full')
      })
    })

    it('says what a letter does there and names the command that turns the letters back, by its title as it is registered, with the key of the list of commands after it; elsewhere, and with single-key shortcuts off, its words of always', () => {
      act(() => {
        startShell('lean')
        registerCommands(splitDefs([{ id: LETTERS, title: LETTERS_RUN_SHORTCUTS, group: 'View', run }]))
      })
      const met = atEveryPlace((letterDoes, where) => {
        reopen()
        const turnsBack = `“${LETTERS_RUN_SHORTCUTS}” turns the letters back into shortcuts. `
        const says = letterDoes === 'name' ? `A letter starts a shape’s name. ${turnsBack}` : letterDoes === 'find' ? `A letter opens “Go to”. ${turnsBack}` : EVERY_COMMAND
        expect(note(), where).toEqual([says, 'K'])
      })
      expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
      act(() => setSingleKeysEnabled(false))
      atEveryPlace((_, where) => {
        reopen()
        expect(note()[0], where).toContain('Single-key shortcuts are off')
      })
    })

    it('says its words of always while that command is not registered, and in the advanced UI', () => {
      act(() => startShell('lean'))
      atEveryPlace((_, where) => {
        reopen()
        expect(note(), where).toEqual([EVERY_COMMAND, 'K'])
      })
      act(() => {
        startShell('full')
        registerCommands(splitDefs([{ id: LETTERS, title: LETTERS_RUN_SHORTCUTS, group: 'View', run }]))
      })
      atEveryPlace((_, where) => {
        reopen()
        expect(note(), where).toEqual([EVERY_COMMAND, 'K'])
      })
    })
  })
})

describe('a key that two commands share', () => {
  /** "Lower" beside the step's Page twin, for as long as one test runs: the other tests keep their sheet. */
  function withLower(test: () => void): void {
    act(() => registerCommands(splitDefs([{ id: 'arrange.liftDown', title: 'Lower', group: 'Arrange', keys: ['PageDown'], run }])))
    try {
      test()
    } finally {
      act(() => useUI.getState().openDialog(null))
      act(() => unregisterCommands(['arrange.liftDown']))
    }
  }
  const row = (key: string) => document.querySelector<HTMLElement>(`.cheatsheet__row[data-row="${key}"]`)!
  /** The words after a key of a row, each with the cap they follow. */
  const whens = (key: string) => [...row(key).querySelectorAll('.cheatsheet__when')].map((when) => [when.previousElementSibling?.textContent, when.textContent])

  it('says after the key when each row answers it, in AI factory', () => {
    withLower(() => {
      open('factory', 'build')
      expect(whens('run.stepForward')).toEqual([['PgDn', 'with nothing selected']])
      expect(whens('arrange.liftDown')).toEqual([['PgDn', 'with a selected shape']])
      // The caps are in the order they were, the step's own key first and with no words after it.
      expect(read(row('run.stepForward'))).toEqual(['run.stepForward', 'Next step', ["'", 'PgDn']])
      expect(read(row('arrange.liftDown'))).toEqual(['arrange.liftDown', 'Lower', ['PgDn']])
      expect(row('run.stepForward').classList.contains('cheatsheet__row--when')).toBe(true)
      // A cap and the words after it are one box, which a row with no room moves to its next line whole: the
      // words are never left under another key of the row. The step's own key stands outside the box.
      const keys = row('run.stepForward').querySelector('.cheatsheet__keys')!
      expect([...keys.children].map((one) => one.className)).toEqual(['k-kbd', 'cheatsheet__chord'])
      expect(keys.firstElementChild?.textContent).toBe("'")
      for (const box of document.querySelectorAll('.cheatsheet .cheatsheet__chord')) {
        expect([...box.children].map((one) => one.className)).toEqual(['k-kbd', 'cheatsheet__when'])
      }
      expect(document.querySelectorAll('.cheatsheet .cheatsheet__chord')).toHaveLength(2)
      expect([...document.querySelectorAll('.cheatsheet .cheatsheet__when')].every((when) => when.parentElement?.className === 'cheatsheet__chord')).toBe(true)
      // No other row says anything after a key.
      expect(document.querySelectorAll('.cheatsheet .cheatsheet__when')).toHaveLength(2)
      expect(document.querySelectorAll('.cheatsheet .cheatsheet__row--when')).toHaveLength(2)
      expect(row('factory.present').classList.contains('cheatsheet__row--when')).toBe(false)
    })
  })

  it('says nothing after a key that is on one row only, and nothing in Basic', () => {
    open('factory', 'build')
    expect(read(row('run.stepForward'))).toEqual(['run.stepForward', 'Next step', ["'", 'PgDn']])
    expect(document.querySelector('.cheatsheet .cheatsheet__when, .cheatsheet .cheatsheet__chord')).toBeNull()
    // Every cap is a child of the row's keys, as it was before any row said when.
    expect([...row('run.stepForward').querySelector('.cheatsheet__keys')!.children].map((one) => one.className)).toEqual(['k-kbd', 'k-kbd'])
    act(() => useUI.getState().openDialog(null))
    withLower(() => {
      open('basic', 'build')
      expect(read(row('arrange.liftDown'))).toEqual(['arrange.liftDown', 'Lower', ['PgDn']])
      expect(document.querySelector('.cheatsheet .cheatsheet__when, .cheatsheet .cheatsheet__row--when, .cheatsheet .cheatsheet__chord')).toBeNull()
      expect([...row('arrange.liftDown').querySelector('.cheatsheet__keys')!.children].map((one) => one.className)).toEqual(['k-kbd'])
    })
  })
})

describe('the cheat sheet in Basic', () => {
  it('has no grammar and no section of a view: Factory stands after Flow with what works there', () => {
    open('basic', 'build')
    expect(headings()).toEqual(['Tools', 'Flow', 'Factory', 'Help', 'Mouse'])
    expect(rows(section('Factory')).map(read)).toEqual([['factory.view.build', 'Go to Build', ['Shift 1']]])
    expect(document.querySelector('.cheatsheet .cheatsheet__block')).toBeNull()
    expect(document.querySelector('.cheatsheet .cheatsheet__caption')).toBeNull()
    // And no band: one run of columns with every group in it, as the sheet always was.
    expect(runs()).toEqual([{ band: false, sections: ['Tools', 'Flow', 'Factory', 'Help', 'Mouse'] }])
  })
})

describe('the sheet where a typed letter starts the name of a shape', () => {
  /** The rows of Tools as they read; in this registry the group holds the tool Select, on V alone. */
  const tools = () => rows(section('Tools')).map(read)
  const ON_ITS_LETTER = [['tool.select', 'Select tool', ['V']]]
  const reopen = (): void => {
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('shortcuts'))
  }

  afterEach(() => act(() => startShell('full')))

  it('draws no row for a command on a single letter alone, and draws it the moment a person gives the letters back to the shortcuts, with the sheet open', () => {
    act(() => startShell('lean'))
    const met = atEveryPlace((letterDoes, where) => {
      reopen()
      expect(tools(), where).toEqual(letterDoes === 'shortcut' ? ON_ITS_LETTER : [])
      if (letterDoes === 'shortcut') return
      const chosen = typedLetters()
      act(() => chooseTypedLetters('shortcuts'))
      expect(tools(), `the letters given back: ${where}`).toEqual(ON_ITS_LETTER)
      act(() => chooseTypedLetters(chosen))
      expect(tools(), `and taken again: ${where}`).toEqual([])
    })
    expect(new Set(met)).toEqual(new Set(['name', 'find', 'shortcut']))
  })

  it('draws every row in the advanced UI, whatever the place', () => {
    atEveryPlace((_, where) => {
      reopen()
      expect(tools(), where).toEqual(ON_ITS_LETTER)
    })
  })
})
