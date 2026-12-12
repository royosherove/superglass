// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { resetApp, toasts, ui } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { useRun } from '../../factory'
import { goToNextBreak } from '../../factory/breakStop'
import { doorway } from '../../factory/engine/testcases'
import { factoryDoc } from '../../factory/engine/testkit'
import { useDoc } from '../../store/docStore'
import { setBreakpoints, useRunDebug } from '../../store/runDebug'
import { useTutorial } from '../../tutorials/store'
import { installBreakStops } from '../breakpoints/onStop'
import { PlaybackBar } from '../factory/PlaybackBar'
import { playWords } from '../factory/shellWords'
import { STEP_BACK, STEP_CARD, STEP_INTO, STEP_OUT, STEP_OVER } from './ids'
import { setCardOpen, useCardOpen } from './open'
import { RunDebugCard } from './RunDebugCard'
import { unsay } from './said'
import { CARD_AWAY_TITLE, FOLD_TITLE, LESSON_LEADS, NOTHING_TO_STEP_OUT_OF, OPEN_TITLE, TAKE_ONE } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
// The stage cannot travel in a page with no scene.
vi.mock('../../factory/runStore', async (original) => ({ ...(await original<typeof import('../../factory/runStore')>()), showDiagram: vi.fn() }))

/*
 * The card that steps a piece of work, drawn into a page with the playback bar beside it
 * and every command of the app registered, opened to its three lines (how it comes, folded, is the last
 * describe's), on the engine's "doorway": Changes, then Build and Build again,
 * which hold one diagram (Start, Compile, Test), then Shipped. Where it stands and how it looks is the page's
 * layout, which this DOM has none of: ./place.test.ts holds the rule, the running app the look.
 */

let host: HTMLDivElement
let root: Root

const run = () => useRun.getState()
const card = () => host.querySelector<HTMLElement>('[data-testid="run-debug-card"]')
const line = (id: 'where' | 'doing' | 'sums' | 'said') => card()?.querySelector(`[data-testid="run-debug-${id}"]`)?.textContent ?? null
const button = (command: string) => card()!.querySelector<HTMLButtonElement>(`button[data-command="${command}"]`)!
/** The cross: the last button at the far end of the card's head, after the arrow that opens and folds its lines. */
const cross = () => card()!.querySelector<HTMLButtonElement>('.run-debug__away button:last-of-type')!
/** What a button says: its words on the card, or its name where it has none. */
const says = (command: string) => button(command).querySelector('.run-debug__word')?.textContent ?? button(command).getAttribute('aria-label')
const does = (change: () => void) => act(() => void change())
/** The card reads its words a quarter second after it last did, at the latest: that long is waited here. */
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 300))))
const click = (element: HTMLElement) => act(() => element.click())

function open(view: 'build' | 'story' | 'simulate' | 'observe'): void {
  const spec = doorway()
  does(() => {
    resetApp(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    ui().setFactoryView(view)
    run().wantPart(view === 'simulate' ? 'load' : 'lead')
    run().ensure()
  })
}

beforeAll(async () => {
  await registerEveryCommand()
  installBreakStops()
}, 240_000)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useRunDebug.setState({ kept: [], stopped: null, byStop: null, cardAway: false })
  setCardOpen(true)
  unsay()
  open('simulate')
  does(() => runCommand('run.restart'))
  host = document.createElement('div')
  host.className = 'app__overlay'
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root.render(
      <>
        <RunDebugCard />
        <PlaybackBar />
      </>,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  does(() => run().follow(null))
})

describe('when the card is on the stage', () => {
  it('is not there before anything was played or stepped, with a run on the stage', () => {
    expect(run().run).not.toBeNull()
    expect(card()).toBeNull()
  })

  it('comes as the run plays, with nothing to switch on, and says it is a bar of the stage', () => {
    does(() => run().play())
    expect(card()).not.toBeNull()
    expect(card()!.hasAttribute('data-stage-bar')).toBe(true)
    does(() => run().pause())
    expect(card()).not.toBeNull()
  })

  it('comes with a step of the bar and with a debugger’s step', () => {
    does(() => runCommand('run.stepForward'))
    expect(card()).not.toBeNull()
    does(() => runCommand('run.restart'))
    expect(card()).toBeNull()
    does(() => runCommand(STEP_OVER))
    expect(card()).not.toBeNull()
  })

  it('its cross puts it away for the tab, and the bar’s button brings it back', () => {
    does(() => run().play())
    expect(host.querySelector(`[data-testid="playback-bar"] button[data-command="${STEP_CARD}"]`)).toBeNull()
    expect(cross().getAttribute('aria-label')).toBe(CARD_AWAY_TITLE)
    // Its key stands on the card beside it.
    expect(card()!.querySelector('.run-debug__away kbd')?.textContent).toBe('AltL')
    click(cross())
    expect(card()).toBeNull()
    expect(useRunDebug.getState().cardAway).toBe(true)
    // Away for every drawing, and while the run plays on.
    does(() => {
      run().pause()
      run().play()
    })
    expect(card()).toBeNull()
    // While it is away its button stands in the bar, and there alone: the way back.
    const inBar = () => host.querySelector<HTMLButtonElement>(`[data-testid="playback-bar"] button[data-command="${STEP_CARD}"]`)
    expect(inBar()?.getAttribute('aria-label')).toBe(getCommand(STEP_CARD)?.title)
    expect(inBar()?.getAttribute('aria-keyshortcuts')).toBe('Alt+L')
    click(inBar()!)
    expect(card()).not.toBeNull()
    expect(useRunDebug.getState().cardAway).toBe(false)
    expect(inBar()).toBeNull()
  })

  it('is not there while a tutorial’s card is on the stage, and its command says why; it is back when the tutorial is over', () => {
    does(() => run().play())
    expect(card()).not.toBeNull()
    does(() => useTutorial.setState({ phase: 'task' }))
    expect(card()).toBeNull()
    expect(isEnabled(getCommand(STEP_CARD)!)).toBe(false)
    expect(commandUnavailable(STEP_CARD)).toBe(LESSON_LEADS)
    does(() => useTutorial.setState({ phase: 'ended' }))
    expect(card()).toBeNull()
    does(() => useTutorial.setState({ phase: 'none' }))
    expect(card()).not.toBeNull()
  })

  it('is not there before a room, nor with the interface hidden, nor in Basic', () => {
    does(() => run().play())
    does(() => ui().setPresenting(true))
    expect(card()).toBeNull()
    does(() => ui().setPresenting(false))
    expect(card()).not.toBeNull()
    does(() => ui().setShowUI(false))
    expect(card()).toBeNull()
    does(() => ui().setShowUI(true))
    does(() => ui().setAppMode('basic'))
    expect(card()).toBeNull()
  })

  it('gives way in the view Phases, whose drawing is fitted to the stage with the phases’ window on it, and is back in the next view', () => {
    does(() => run().play())
    does(() => ui().setFactoryView('phases'))
    expect(card()).toBeNull()
    does(() => ui().setFactoryView('simulate'))
    expect(card()).not.toBeNull()
  })
})

describe('what the card says', () => {
  it('with no piece of work in hand: one line that says how to take one, and its play button live', () => {
    does(() => run().play())
    expect(line('where')).toBe(TAKE_ONE)
    expect(TAKE_ONE).toBe('Click a piece of work, or press Step over, to step one')
    expect([line('doing'), line('sums')]).toEqual(['', ''])
    expect(says('run.toggle')).toBe('Pause the run')
    expect(button('run.toggle').getAttribute('aria-disabled')).toBeNull()
    click(button('run.toggle'))
    expect(run().playing).toBe(false)
    expect(says('run.toggle')).toBe('Play the run')
  })

  it('with a piece in hand: its name, where it stands, what is being done to it, and what it has waited and cost', async () => {
    does(() => run().follow(0, { camera: false }))
    click(broughtButton(STEP_INTO))
    await settle()
    expect(card()!.querySelector('.run-debug__name')?.textContent).toBe('Task 1')
    expect(card()!.querySelector('.run-debug__where')?.textContent).toBe('inside Build, at Compile, through Start')
    click(button(STEP_INTO))
    await settle()
    expect(line('where')).toBe('Task 1inside Build, at Test')
    expect(line('doing')).toBe('Test is working on task 1: 0 s so far.')
    expect(line('sums')).toBe('Waited 0 s, cost $2 so far.')
    expect(card()!.querySelector('.run-debug__tile')).not.toBeNull()
  })

  it('says the new stop when a step lands, and names the piece a step took in hand', async () => {
    click(broughtButton(STEP_OVER))
    await settle()
    expect(run().followCase).not.toBeNull()
    expect(card()!.querySelector('.run-debug__where')?.textContent).toBe('at Build again')
    click(button(STEP_BACK))
    await settle()
    expect(card()!.querySelector('.run-debug__where')?.textContent).toBe('at Build, through Changes')
  })

  it('reads the record a quarter second after it last did, at the soonest: a playhead that moves in between changes no word', async () => {
    does(() => run().follow(0, { camera: false }))
    does(() => runCommand(STEP_CARD))
    await settle()
    const before = line('where')
    does(() => run().seek(70))
    expect(line('where')).toBe(before)
    await settle()
    expect(line('where')).toBe('Task 1at Build again')
  })

  it('at a breakpoint’s stop it names the piece of work and where it stands, as at every stop: the stop’s own sentence is the breakpoint’s message', async () => {
    does(() => {
      setBreakpoints(useDoc.getState().doc, ['second'], true)
      goToNextBreak()
    })
    await settle()
    expect(line('where')).toBe('Task 1at Build again')
    expect(toasts().some((message) => message.startsWith('Paused at Build again: task 1.'))).toBe(true)
  })

  it('in Story it is its first line and its buttons: Story’s own card and the caption say the rest', async () => {
    open('story')
    does(() => runCommand(STEP_OVER))
    await settle()
    expect(card()!.querySelector('.run-debug__where')?.textContent).toMatch(/^at /)
    expect([line('doing'), line('sums')]).toEqual([null, null])
    expect(says('run.toggle')).toBe('Play the story')
  })

  it('in Story its first line says where the piece of work is and not its name again: Story’s own card and the tile’s tag name it', async () => {
    open('story')
    does(() => runCommand(STEP_OVER))
    await settle()
    expect(card()!.querySelector('.run-debug__name')).toBeNull()
    expect(line('where')).toMatch(/^at /)
  })

  it('in Observe it is its first line, with the name, and its buttons, and says so to its sheet: Observe’s own card says the rest', async () => {
    open('observe')
    does(() => runCommand(STEP_OVER))
    await settle()
    expect(card()!.getAttribute('data-form')).toBe('row')
    expect(card()!.querySelector('.run-debug__name')?.textContent).toBe('Task 1')
    expect(card()!.querySelector('.run-debug__where')?.textContent).toMatch(/^at /)
    expect([line('doing'), line('sums')]).toEqual([null, null])
    expect(card()!.querySelectorAll('button[data-command]')).toHaveLength(6)
  })

  it('in Build the card is there at once for the scenario’s own piece, with its three lines', async () => {
    open('build')
    does(() => run().play())
    does(() => run().pause())
    await settle()
    expect(run().followCase).toBeNull()
    expect(card()!.querySelector('.run-debug__name')?.textContent).toBe('Task 1')
    expect([line('doing'), line('sums')].every((words) => words !== null && words !== '')).toBe(true)
  })
})

/** A button of the card, which is brought onto the stage by its own command first where it is not there. */
function broughtButton(command: string): HTMLButtonElement {
  if (!card()) does(() => runCommand(STEP_CARD))
  return button(command)
}

describe('the buttons of the card', () => {
  beforeEach(() => does(() => run().play()))

  it('are six, each with its word or its name, in a debugger’s order, and the cross', () => {
    expect([...card()!.querySelectorAll('button[data-command]')].map((one) => one.getAttribute('data-command'))).toEqual([STEP_BACK, 'run.toggle', STEP_OVER, STEP_INTO, STEP_OUT, 'debug.pov'])
    expect([STEP_BACK, STEP_OVER, STEP_INTO, STEP_OUT].map(says)).toEqual(['Step back', 'Step over', 'Step into', 'Step out'])
    expect(says('debug.pov')).toBe('Follow its point of view')
  })

  it('each shows the key that works, read from its command', () => {
    const keys = (command: string) => button(command).getAttribute('aria-keyshortcuts')
    expect([STEP_BACK, 'run.toggle', STEP_OVER, STEP_INTO, STEP_OUT, 'debug.pov'].map(keys)).toEqual(['Alt+,', 'Space', 'Alt+.', 'Alt+Shift+.', 'Alt+Shift+,', 'Alt+V'])
    // The caps are of the chord a Mac reaches without fn; F8 steps over as before and is not the key shown.
    expect([...button(STEP_OVER).querySelectorAll('.k-kbd__key')].map((cap) => cap.textContent)).toEqual(['Alt', '.'])
  })

  it('each says its name to a screen reader whatever the card’s width shows of its words: in two rows of three they are their pictures alone', () => {
    const names = [STEP_BACK, 'run.toggle', STEP_OVER, STEP_INTO, STEP_OUT, 'debug.pov'].map((command) => button(command).getAttribute('aria-label'))
    expect(names).toEqual(['Step back', playWords(run().playing, run().motion), 'Step over', 'Step into', 'Step out', 'Follow its point of view'])
  })

  it('the button of a command that has just run wears a mark for a moment, by whatever door it ran: a key that is pressed is seen on the card', async () => {
    const marked = () => [...card()!.querySelectorAll('button[data-ran]')].map((one) => one.getAttribute('data-command'))
    expect(marked()).toEqual([])
    does(() => runCommand(STEP_OVER))
    expect(marked()).toEqual([STEP_OVER])
    does(() => runCommand(STEP_BACK))
    expect(marked()).toEqual([STEP_BACK])
    await act(async () => void (await new Promise((done) => setTimeout(done, 700))))
    expect(marked()).toEqual([])
  })

  it('a greyed one is still in reach of Tab and the pointer, says why after its name, and pressed, the card says why in the room of its two lines: no message of the app lies on it', () => {
    const out = button(STEP_OUT)
    expect(out.getAttribute('aria-disabled')).toBe('true')
    expect(out.disabled).toBe(false)
    click(out)
    expect(line('said')).toBe(`${NOTHING_TO_STEP_OUT_OF}.`)
    expect([line('doing'), line('sums')]).toEqual([null, null])
    expect(toasts()).not.toContain(`${NOTHING_TO_STEP_OUT_OF}.`)
    expect(useRunDebug.getState().stopped).toBeNull()
  })

  it('what the card said about a step gives its two lines their room back when the next step is made', async () => {
    click(button(STEP_OUT))
    expect(line('said')).not.toBeNull()
    click(button(STEP_OVER))
    await settle()
    expect(line('said')).toBeNull()
    expect(line('doing')).not.toBeNull()
  })

  it('in Story, where the card is one line and the messages stand above the caption, the reason is a message as before', () => {
    open('story')
    does(() => runCommand(STEP_OVER))
    click(button(STEP_OUT))
    expect(line('said')).toBeNull()
    expect(toasts()).toContain(`${NOTHING_TO_STEP_OUT_OF}.`)
  })

  it('in Observe, where the card is one row, the reason is a message too', () => {
    open('observe')
    does(() => runCommand(STEP_OVER))
    click(button(STEP_OUT))
    expect(line('said')).toBeNull()
    expect(toasts()).toContain(`${NOTHING_TO_STEP_OUT_OF}.`)
  })

  it('every button is a stop of Tab, and the card takes no key by itself', () => {
    for (const one of card()!.querySelectorAll('button')) expect(one.tabIndex).toBeGreaterThanOrEqual(0)
    expect(card()!.contains(document.activeElement)).toBe(false)
  })
})

describe('the card as it comes: folded, on one row', () => {
  const arrow = () => card()!.querySelector<HTMLButtonElement>('[data-testid="run-debug-more"]')
  const arrowSays = () => [arrow()?.getAttribute('aria-label'), arrow()?.getAttribute('aria-expanded')]

  beforeEach(() => does(() => setCardOpen(false)))

  it('is its first line and its six buttons, and says so to its sheet: the two lines more are not drawn', async () => {
    does(() => run().follow(0, { camera: false }))
    click(broughtButton(STEP_INTO))
    await settle()
    expect(card()!.getAttribute('data-form')).toBe('folded')
    expect(card()!.querySelector('.run-debug__name')?.textContent).toBe('Task 1')
    expect(card()!.querySelector('.run-debug__where')?.textContent).toBe('inside Build, at Compile, through Start')
    expect([line('doing'), line('sums')]).toEqual([null, null])
    expect(card()!.querySelectorAll('button[data-command]')).toHaveLength(6)
  })

  it('its arrow opens the two lines more and folds them again, says which a press will do, and the tab keeps it', () => {
    does(() => run().play())
    expect(arrowSays()).toEqual([OPEN_TITLE, 'false'])
    click(arrow()!)
    expect(card()!.getAttribute('data-form')).toBe('whole')
    expect([line('doing'), line('sums')]).toEqual(['', ''])
    expect(arrowSays()).toEqual([FOLD_TITLE, 'true'])
    expect(useCardOpen.getState().open).toBe(true)
    click(arrow()!)
    expect(card()!.getAttribute('data-form')).toBe('folded')
    expect(useCardOpen.getState().open).toBe(false)
  })

  it('has no arrow in Story and in Observe, where the view’s own card says the rest', () => {
    for (const view of ['story', 'observe'] as const) {
      open(view)
      does(() => runCommand(STEP_OVER))
      expect(arrow(), view).toBeNull()
    }
  })

  it('folded, why a step cannot be made is a message of the app, which stands above the card', () => {
    does(() => run().play())
    click(button(STEP_OUT))
    expect(line('said')).toBeNull()
    expect(toasts()).toContain(`${NOTHING_TO_STEP_OUT_OF}.`)
  })
})
