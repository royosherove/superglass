import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { keepingKeyboard, SHOWN } from '../../scene/overlay/keepKeyboard'
import { roundLandsOnPlayHere } from '../../ui/chrome/leanPlace'
import { tabbables } from '../../ui/kit/focus'
import { KEYBOARD_ENTRY } from '../../ui/kit/keyboardEntry'
import { useUI } from '../../store/uiStore'
import { toast } from '../context'
import type { CommandDef } from '../meta'

/**
 * Moving the keyboard between the parts of the window (F6 / Shift+F6, as in most desktop applications).
 *
 * On the stage Tab walks from shape to shape, on purpose, so it never leaves the stage: without these the
 * panels are only reachable through the menu bar, dozens of Tab presses away. F6 goes round the parts in the
 * order they lie on the screen and comes back to the stage; three commands go straight to the parts that are
 * used most. Each lands on the first control of the part, where Tab and the arrows take over.
 */

interface Region {
  id: string
  /** What the part is called in a sentence. */
  name: string
  /** Where it is in the page. The first match that has something to focus is the one used. */
  selector: string
  /**
   * Where inside the part the keyboard lands, when that is not its first control: the first of these that has
   * something to focus. With none that has, the part's first control.
   */
  enterAt?: string
  /**
   * A control that the keyboard lands on before `enterAt`, where `asked` says yes: the first on the screen that
   * carries `mark`. Where both stand the part has two stops: this control, and then where `enterAt` says.
   */
  enterOn?: { mark: string; asked: () => boolean }
}

/** The control that plays the run, by the mark of its command. */
const PLAYS_THE_RUN = '[data-command="run.toggle"]'

/** The parts of the window after the stage, in the order F6 visits them. */
const REGIONS: Region[] = [
  { id: 'menus', name: 'the menu bar', selector: '.app__top' },
  // The place line of the simple UI (src/ui/lean), in the strip's cell: the keyboard lands on the button of what was last said where one
  // stands, else on the line's first control. In the classic UI no such line is in the page.
  { id: 'placeLine', name: 'the line under the top', selector: '.lean-place', enterAt: '.lean-said' },
  { id: 'tools', name: 'the tools and shapes', selector: '.app__rail' },
  // Among the bars the keyboard lands where a floating window says a person begins (its body, not its x; what
  // stays of a window that is put away), and on the first bar where none says so. In the simple UI where a run
  // is watched it lands on the control that plays the run, whatever bar stands before it, and a floating window
  // is the stop after it.
  { id: 'bars', name: 'the bars on the stage', selector: '.app__overlay', enterAt: KEYBOARD_ENTRY, enterOn: { mark: PLAYS_THE_RUN, asked: roundLandsOnPlayHere } },
  // The dock under the stage, while the open AI factory view has one and it is open. The keyboard lands on what
  // the view put there, not on the edge that makes the dock taller (Shift+Tab from there reaches it).
  { id: 'dock', name: `the ${PANEL_UNDER_DRAWING}`, selector: '.app__dock', enterAt: '.factory-dock__body' },
  // The open AI factory view's own tab of the side panel, while it is the one showing.
  { id: 'viewPanel', name: 'the view’s panel', selector: '.app__side [data-view-panel]' },
  { id: 'layers', name: 'the layers', selector: '.app__side .layers' },
  { id: 'properties', name: 'the properties', selector: '.app__side .insp' },
  { id: 'agent', name: 'the agent chat', selector: '.app__side [data-agent-panel]' },
  // In the simple UI the cell holds the tool line, which ends in the words of what is pressed
  // (src/ui/lean/PressedTools.tsx): the keyboard lands on the first of them where they stand and do not rest,
  // else on the cell's first control. In the classic UI no such holder is in the page.
  { id: 'status', name: 'the status bar', selector: '.app__status', enterAt: '.lean-pressed:not([inert])' },
]

/** The first control inside the first of the elements that has one. */
function firstControl(roots: Iterable<HTMLElement>): HTMLElement | null {
  for (const root of roots) {
    const [first] = tabbables(root)
    if (first) return first
  }
  return null
}

/** Whether a control that is found by its mark can take the keyboard: it is on the screen and not switched off. */
function takesKeyboard(control: HTMLElement): boolean {
  return control.getClientRects().length > 0 && !(control as HTMLButtonElement).disabled
}

/**
 * The controls of a part that the round stops on, in order: the control that `enterOn` names where it is asked,
 * then where `enterAt` says; with neither, the part's first control. None when the part is not on the screen or
 * has nothing to focus.
 */
function stopsOf(region: Region): HTMLElement[] {
  const roots = [...document.querySelectorAll<HTMLElement>(region.selector)]
  const marked = (mark: string): HTMLElement[] => roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(mark)])
  const on = region.enterOn?.asked() ? marked(region.enterOn.mark).find(takesKeyboard) : undefined
  const at = region.enterAt ? firstControl(marked(region.enterAt)) : null
  const named = [on, at].filter((stop) => stop != null)
  if (named.length > 0) return named
  const first = firstControl(roots)
  return first ? [first] : []
}

/**
 * Puts the keyboard on a stop of a part, seen: after a pointer's press a browser draws no ring by itself on a
 * focus that a chord with Ctrl or Cmd gives (it counts no such chord as the keyboard's). A toolbar hands a
 * keyboard that comes into it to the control it had last: the control that `enterOn` names is asked once more,
 * from inside the toolbar, and keeps the keyboard.
 */
function land(region: Region, stop: HTMLElement): void {
  stop.focus(SHOWN)
  if (document.activeElement !== stop && region.enterOn && stop.matches(region.enterOn.mark)) stop.focus(SHOWN)
}

/** The index of the part that has the keyboard, or -1 for the stage (nothing focused, or the canvas). */
function currentRegion(): number {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || active === document.body) return -1
  return REGIONS.findIndex((region) => active.closest(region.selector) !== null)
}

/** Gives the keyboard back to the stage: with nothing focused, every key is the diagram's again. */
function focusStage(): void {
  const active = document.activeElement
  if (active instanceof HTMLElement && active !== document.body) active.blur()
}

function showInterface(): void {
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
}

/** On to the next part that has something to focus, from where the keyboard is now; after the last one, back to the stage. */
function moveOn(step: 1 | -1): void {
  const count = REGIONS.length
  let at = currentRegion()
  if (at >= 0) {
    // From one stop of a part that has two, the round goes to the other before it leaves the part.
    const stops = stopsOf(REGIONS[at])
    const here = stops.indexOf(document.activeElement as HTMLElement)
    const beside = here < 0 ? undefined : stops[here + step]
    if (beside) {
      land(REGIONS[at], beside)
      return
    }
  }
  for (let tries = 0; tries < count; tries++) {
    at += step
    if (at < -1) at = count - 1
    if (at >= count || at === -1) {
      focusStage()
      toast('The keyboard is back on the stage.')
      return
    }
    // Forwards a part is entered at its first stop, backwards at its last.
    const entry = stopsOf(REGIONS[at]).at(step === 1 ? 0 : -1)
    if (entry) {
      land(REGIONS[at], entry)
      return
    }
  }
  focusStage()
}

/** Runs `move` a timer's turn from now, unless a key or a pointer is pressed before that: the person has moved on. */
function afterThisTurn(move: () => void): void {
  let movedOn = false
  const stop = (): void => {
    movedOn = true
    window.removeEventListener('keydown', stop, true)
    window.removeEventListener('pointerdown', stop, true)
  }
  window.addEventListener('keydown', stop, true)
  window.addEventListener('pointerdown', stop, true)
  window.setTimeout(() => {
    if (movedOn) return
    stop()
    move()
  }, 0)
}

/**
 * F6 / Shift+F6. The keyboard moves within the press, so the next key, however soon it comes, finds it where
 * this one put it, and nothing moves it again afterwards (a browser hears a key before it gives a timer its
 * turn). Chosen with the pointer, the control it lands on keeps the keyboard through the end of the click
 * (`keepingKeyboard`). Only where the interface was hidden are the parts drawn first: the keyboard then moves a
 * turn later, and stays where it is once the person has pressed something else.
 */
function cycle(step: 1 | -1): void {
  const move = (): void => keepingKeyboard(() => moveOn(step))
  if (useUI.getState().showUI) {
    move()
    return
  }
  showInterface()
  afterThisTurn(move)
}

/** Straight to one part of the window, bringing its panel back when it was closed. */
function goTo(id: string, prepare?: () => void): void {
  showInterface()
  prepare?.()
  window.setTimeout(() => {
    const region = REGIONS.find((r) => r.id === id)
    if (!region) return
    const [entry] = stopsOf(region)
    if (entry) land(region, entry)
    else toast(`There is nothing to use in ${region.name} right now.`)
  }, 0)
}

function openPanel(panel: 'layers' | 'inspector'): void {
  const ui = useUI.getState()
  if (ui.sidePanel !== 'design') ui.setSidePanel('design')
  if (!ui.panels[panel]) ui.togglePanel(panel)
}

export function focusCommands(): CommandDef[] {
  return [
    {
      id: 'focus.next',
      title: 'Move the keyboard to the next part of the window',
      group: 'Help',
      keys: ['Alt+Mod+.', 'F6'],
      keywords: 'focus region pane panel area section menu bar tools layers properties inspector status cycle switch navigate tab accessibility',
      // A function key types nothing and neither does a chord with Cmd (a Mac reaches F6 only with fn), so both
      // also work from inside a field (the way out of the X field, say).
      allowInInputs: true,
      run: () => cycle(1),
      meta: { hint: 'Menus, tools, panels, status bar, stage' },
    },
    {
      id: 'focus.previous',
      title: 'Move the keyboard to the previous part of the window',
      group: 'Help',
      keys: ['Alt+Mod+,', 'Shift+F6'],
      keywords: 'focus region pane panel area section back cycle switch navigate tab accessibility',
      allowInInputs: true,
      run: () => cycle(-1),
    },
    {
      id: 'focus.layers',
      title: 'Go to the layers panel',
      group: 'Help',
      keywords: 'focus keyboard list reach move into sidebar',
      run: () => goTo('layers', () => openPanel('layers')),
      meta: { hint: 'Puts the keyboard in the list of layers' },
    },
    {
      id: 'focus.properties',
      title: 'Go to the properties panel',
      group: 'Help',
      keywords: 'focus keyboard inspector fields width height position size style reach move into sidebar',
      run: () => goTo('properties', () => openPanel('inspector')),
      meta: { hint: 'Puts the keyboard on the first property of the selection' },
    },
    {
      id: 'focus.stage',
      title: 'Move the keyboard back to the drawing',
      group: 'Help',
      keywords: 'focus keyboard canvas diagram leave panel return',
      allowInInputs: false,
      run: focusStage,
      meta: { hint: 'Every key is the drawing’s again' },
    },
  ]
}
