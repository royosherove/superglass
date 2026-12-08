import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FACTORY_ONLY } from '../../commands/interface'
import { commandMeta, splitDefs } from '../../commands/meta'
import { getCommand, isEnabled, registerCommands, unregisterCommands } from '../../commands/registry'
import { useKeeping } from '../../persistence/status'
import { useUI } from '../../store/uiStore'
import { doors, listedDoors } from '../../tutorials/doors'
import { fillRunning, starting, startUnderWay } from '../../tutorials/running'
import { registerFactoryView } from '../factory/slots'
import { waitForCard } from '../factory/viewsTestkit'
import { takeListAt, tutorialCommands } from './commands'

/*
 * The doors that are commands: "Tutorials" opens the list and closes it again; "Learn this view" is AI factory's;
 * and each tutorial has a row of its own in the palette.
 */

/** Where a tutorial was asked to go, and what the address answers: the page is not here to go anywhere. */
const went = vi.hoisted(() => ({ asked: [] as string[], answer: null as 'here' | 'thisTab' | 'newTab' | null }))

vi.mock('../../tutorials/address', () => ({
  goToTutorial: (id: string) => {
    went.asked.push(id)
    return went.answer
  },
}))

const command = (id: string) => tutorialCommands().find((one) => one.id === id)!

beforeEach(() => {
  useUI.setState({ dialog: null, appMode: 'factory', factoryView: 'build' })
  takeListAt()
  went.asked = []
  went.answer = null
})

describe('help.tutorials', () => {
  it('is in the Help group on Alt+Mod+/ and on F1 (a Mac reaches F1 only with fn), heard in dialogs, and is found by the words people call it', () => {
    const tutorials = command('help.tutorials')
    expect([tutorials.title, tutorials.group, tutorials.keys, tutorials.allowInDialogs]).toEqual(['Tutorials', 'Help', ['Alt+Mod+/', 'F1'], true])
    // And while typing in a field: F1 and a chord with Cmd type nothing, and F1 must never fall through to the browser's own help.
    expect(tutorials.allowInInputs).toBe(true)
    expect(tutorials.meta?.names).toEqual(['tutorial', 'tutorials', 'learn', 'guide', 'getting started'])
    // It can always run: nothing of it asks whether this tab is a practice session.
    expect(tutorials.enabled).toBeUndefined()
  })

  it('opens the list, and closes it when it is the one that is open', () => {
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBe('tutorials')
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBeNull()
  })

  it('opens from the palette, and does nothing while another dialog is in the way', () => {
    useUI.setState({ dialog: 'palette' })
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBe('tutorials')
    useUI.setState({ dialog: 'export' })
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBe('export')
  })

  it('moves the keyboard into the card when its KEY is pressed while a tutorial is in hand, and opens the list where there is no card to go to', () => {
    let moved = 0
    const back = fillRunning({ running: () => true, toCard: () => (moved++, true) })
    // The press in hand is the command's own key.
    vi.stubGlobal('window', { event: { type: 'keydown', key: 'F1' } })
    command('help.tutorials').run()
    expect([moved, useUI.getState().dialog]).toEqual([1, null])
    back()
    const hidden = fillRunning({ running: () => true, toCard: () => false })
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBe('tutorials')
    hidden()
    vi.unstubAllGlobals()
  })

  it('leaves the list shut while the practice drawing is being put back, by its key and by every other door: it would be closed again under the person\'s hands; the KEY still moves the keyboard into the card, where "Leave" waits for nothing', () => {
    let moved = 0
    let reached = true
    const back = fillRunning({ running: () => true, opening: () => true, toCard: () => (moved++, reached) })
    // By the key: the keyboard goes into the card (to "Leave": the other buttons wait), and back; no list.
    vi.stubGlobal('window', { event: { type: 'keydown', key: 'F1' } })
    command('help.tutorials').run()
    expect([moved, useUI.getState().dialog]).toEqual([1, null])
    // Also where the card is not on the page (the interface is hidden): still no list.
    reached = false
    command('help.tutorials').run()
    expect([moved, useUI.getState().dialog]).toEqual([2, null])
    moved = 0
    // By every other door nothing happens: no list, and the keyboard stays where it is.
    for (const press of [undefined, { type: 'click' }, { type: 'keydown', key: 'Enter' }]) {
      vi.stubGlobal('window', { event: press })
      useUI.setState({ dialog: null })
      command('help.tutorials').run()
      expect([moved, useUI.getState().dialog], JSON.stringify(press)).toEqual([0, null])
    }
    // The list that is open is still closed by the key: nothing is in its way.
    useUI.setState({ dialog: 'tutorials' })
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBeNull()
    back()
    // Once the task has begun the key is the card's again, and the other doors open the list.
    const begun = fillRunning({ running: () => true, opening: () => false, toCard: () => (moved++, true) })
    vi.stubGlobal('window', { event: { type: 'keydown', key: 'F1' } })
    command('help.tutorials').run()
    expect([moved, useUI.getState().dialog]).toEqual([1, null])
    vi.stubGlobal('window', { event: { type: 'click' } })
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBe('tutorials')
    begun()
    vi.unstubAllGlobals()
  })

  it('leaves the list shut from the moment a page begins to start the tutorial its address asks for, before the engine has loaded, until that is over', async () => {
    // The page says so in its first microtask; the engine and the lesson are still loading: nothing runs yet.
    let over: () => void = () => undefined
    startUnderWay(new Promise<void>((resolve) => (over = resolve)))
    expect(starting()).toBe(true)
    for (const press of [{ type: 'keydown', key: 'F1' }, undefined, { type: 'click' }]) {
      vi.stubGlobal('window', { event: press })
      command('help.tutorials').run()
      expect(useUI.getState().dialog, JSON.stringify(press)).toBeNull()
    }
    // The list that is open (the address named no tutorial: the page opened it itself) is still closed by the key.
    useUI.setState({ dialog: 'tutorials' })
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBeNull()
    // The first task is in hand, or nothing started: the doors are as ever.
    over()
    await vi.waitFor(() => expect(starting()).toBe(false))
    command('help.tutorials').run()
    expect(useUI.getState().dialog).toBe('tutorials')
    vi.unstubAllGlobals()
  })

  it('opens the list from a button, a menu\'s row and the palette\'s row while a tutorial is in hand: they hand the keyboard back to the stage', () => {
    let moved = 0
    const back = fillRunning({ running: () => true, toCard: () => (moved++, true) })
    // No press in hand (the palette runs a command after the key), a click, and another key than the command's.
    for (const press of [undefined, { type: 'click' }, { type: 'keydown', key: 'Enter' }, { type: 'keydown', key: 'F1', shiftKey: true }]) {
      vi.stubGlobal('window', { event: press })
      useUI.setState({ dialog: null })
      command('help.tutorials').run()
      expect([moved, useUI.getState().dialog], JSON.stringify(press)).toEqual([0, 'tutorials'])
    }
    back()
    vi.unstubAllGlobals()
  })
})

describe('help.askAboutTutorial', () => {
  /** A tutorial in hand, as the engine says it once it has loaded. */
  const inHand = (task: boolean) =>
    fillRunning({ running: () => true, told: () => ({ title: 'First steps', task: task ? { number: 1, of: 9, say: 'Zoom in.', byPerson: false } : null, finished: false, left: false, lines: () => ['Tutorial “First steps”.', '1. Zoom in.'] }) })

  it('is in the Help group with no key of its own, and its title says which "Ask the agent" it is', () => {
    const ask = command('help.askAboutTutorial')
    expect([ask.title, ask.group, ask.keys]).toEqual(['Ask the agent about this tutorial', 'Help', undefined])
  })

  it('is listed only while a tutorial is in hand: on a drawing of the person\'s own it would stand before "Chat with an agent" and never run', () => {
    expect(command('help.askAboutTutorial').hidden).toBe(true)
    registerCommands(splitDefs([command('help.askAboutTutorial')]))
    try {
      expect(getCommand('help.askAboutTutorial')!.hidden).toBe(true)
      // A tutorial comes into hand: the command is made again, listed; and hidden again once it has gone.
      const back = inHand(true)
      expect(getCommand('help.askAboutTutorial')!.hidden).toBeUndefined()
      back()
      expect(getCommand('help.askAboutTutorial')!.hidden).toBe(true)
    } finally {
      unregisterCommands(['help.askAboutTutorial'])
    }
  })

  it('is greyed until a task is in hand, and says "Start a tutorial first"', () => {
    registerCommands(splitDefs([command('help.askAboutTutorial')]))
    try {
      const ask = getCommand('help.askAboutTutorial')!
      expect([isEnabled(ask), commandMeta('help.askAboutTutorial')?.unavailable]).toEqual([false, 'Start a tutorial first'])
      // Left, ended, the drawing is being put back, or the card is carrying the task's keys out: a tutorial is in
      // hand and no task of it (the engine's answer says which: src/tutorials/told.test.ts, and the card's test).
      const left = inHand(false)
      expect(isEnabled(ask)).toBe(false)
      left()
      const task = inHand(true)
      expect(isEnabled(ask)).toBe(true)
      task()
    } finally {
      unregisterCommands(['help.askAboutTutorial'])
    }
  })

  it('does what the card\'s button does: with nobody to ask it copies the question with what an agent would be told', async () => {
    const copied: string[] = []
    vi.stubGlobal('navigator', { clipboard: { writeText: async (text: string) => void copied.push(text) } })
    // As on a real page: a tutorial runs in a practice session, where the chat has not found anybody to ask.
    const keeping = useKeeping.getState()
    useKeeping.setState({ browserCopy: 'practice' })
    const back = inHand(true)
    try {
      command('help.askAboutTutorial').run()
      await vi.waitFor(() => expect(useUI.getState().toasts.map((toast) => toast.message)).toContain('Copied the question. Paste it into any assistant.'))
      expect(copied).toEqual(['I am doing a tutorial of the app Superglass.\nTutorial “First steps”.\n1. Zoom in.\nMy question: What do I do now?'])
    } finally {
      back()
      useKeeping.setState(keeping, true)
      vi.unstubAllGlobals()
    }
  })
})

describe('help.learnView', () => {
  it('is AI factory\'s: greyed in Basic, where it says which interface it belongs to', () => {
    const learn = command('help.learnView')
    expect([learn.title, learn.group, learn.keys]).toEqual(['Learn this view', 'Help', ['Alt+Shift+Mod+/', 'Shift+F1']])
    expect(learn.enabled?.()).toBe(true)
    useUI.setState({ appMode: 'basic' })
    expect(learn.enabled?.()).toBe(false)
    const reason = learn.meta?.unavailable
    expect(typeof reason === 'function' ? reason() : reason).toBe(FACTORY_ONLY)
  })

  it('opens the list at the open view\'s rows where no tutorial about that view is left to do', () => {
    // No tutorial of the list is ABOUT Build (three open in it): a view with one would start that tutorial.
    expect(listedDoors().some((door) => door.view === 'build')).toBe(false)
    useUI.setState({ factoryView: 'build' })
    command('help.learnView').run()
    expect(useUI.getState().dialog).toBe('tutorials')
    expect(takeListAt()).toEqual({ view: 'build' })
    // Asked once, it is forgotten: the next time the list opens where it always does.
    expect(takeListAt()).toBeNull()
  })
})

describe('help.tutorial.<tutorialId>', () => {
  const rows = () => tutorialCommands().filter((one) => one.id.startsWith('help.tutorial.'))

  it('is one row of the palette a tutorial, in the list\'s order: its title in quotation marks, no key, found by the row\'s own words', () => {
    expect(rows().map((one) => one.id)).toEqual(doors().map((door) => `help.tutorial.${door.id}`))
    for (const door of doors()) {
      const row = command(`help.tutorial.${door.id}`)
      expect([row.title, row.group, row.keys, row.keywords], door.id).toEqual([`Tutorial “${door.title}”`, 'Help', undefined, door.words])
      // A name typed whole leads the palette's list: a tutorial has none, so it never stands before a command of that name.
      expect(row.meta?.names, door.id).toBeUndefined()
      expect(row.meta?.hint, door.id).toBe(`${door.tasks} small tasks on a practice drawing`)
      // It can always run where its tutorial is offered: nothing of it asks whether this tab is a practice session.
      expect([row.enabled, row.hidden, row.checked], door.id).toEqual([undefined, undefined, undefined])
    }
    expect(command('help.tutorial.firstSteps').title).toBe('Tutorial “First steps”')
    expect(command('help.tutorial.drawing').keywords).toBe('basic')
    // The same rows in Basic: a tutorial is offered in both interfaces.
    useUI.setState({ appMode: 'basic' })
    expect(rows().every((one) => one.enabled === undefined)).toBe(true)
  })

  it('goes to its tutorial by the press that chose it; where no tab can be opened the list opens at its row', () => {
    // Nobody pressed anything and there is no page (a script ran the command): the list, at that row.
    command('help.tutorial.scenarios').run()
    expect(went.asked).toEqual([])
    expect([useUI.getState().dialog, takeListAt()]).toEqual(['tutorials', { id: 'scenarios' }])
    vi.stubGlobal('window', {})
    try {
      // The address went there (this tab, a tab beside, or here in a practice session): no list.
      for (const answer of ['newTab', 'thisTab', 'here'] as const) {
        useUI.setState({ dialog: null })
        went.answer = answer
        command('help.tutorial.firstSteps').run()
        expect([useUI.getState().dialog, takeListAt()], answer).toEqual([null, null])
      }
      expect(went.asked).toEqual(['firstSteps', 'firstSteps', 'firstSteps'])
      // The browser would open no tab (the press no longer lasts): the list, at that row.
      went.answer = null
      command('help.tutorial.firstSteps').run()
      expect([useUI.getState().dialog, takeListAt()]).toEqual(['tutorials', { id: 'firstSteps' }])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('is hidden and cannot run while its view is not on the strip, and is made again the moment the view is', () => {
    const back = waitForCard('bottleneck')
    let takeBack: (() => void) | null = null
    const ids = tutorialCommands().map((one) => one.id)
    try {
      registerCommands(splitDefs(tutorialCommands()))
      const waiting = getCommand('help.tutorial.bottleneck')!
      expect([waiting.hidden, isEnabled(waiting)]).toEqual([true, false])
      // The others are offered as ever.
      expect([getCommand('help.tutorial.firstSteps')!.hidden, isEnabled(getCommand('help.tutorial.firstSteps')!)]).toEqual([undefined, true])
      // The view's card comes: its tutorial's row is in the palette, in its place.
      takeBack = registerFactoryView('bottleneck', { Card: () => null })
      const offered = getCommand('help.tutorial.bottleneck')!
      expect([offered.hidden, isEnabled(offered)]).toEqual([undefined, true])
      expect(commandMeta('help.tutorial.bottleneck')?.hint).toBe('6 small tasks on a practice drawing')
      // And goes again with the card.
      takeBack()
      takeBack = null
      expect([getCommand('help.tutorial.bottleneck')!.hidden, isEnabled(getCommand('help.tutorial.bottleneck')!)]).toEqual([true, false])
    } finally {
      takeBack?.()
      back()
      unregisterCommands(ids)
    }
  })
})
