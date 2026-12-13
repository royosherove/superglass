import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { keepingKeyboard, SHOWN } from '../../scene/overlay/keepKeyboard'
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
}

/** The parts of the window after the stage, in the order F6 visits them. */
const REGIONS: Region[] = [
  { id: 'menus', name: 'the menu bar', selector: '.app__top' },
  // The place line of the simple UI (src/ui/lean), in the strip's cell: the keyboard lands on the button of what was last said where one
  // stands, else on the line's first control. In the classic UI no such line is in the page.
  { id: 'placeLine', name: 'the line under the top', selector: '.lean-place', enterAt: '.lean-said' },
  { id: 'tools', name: 'the tools and shapes', selector: '.app__rail' },
  // Among the bars the keyboard lands where a floating window says a person begins (its body, not its x; what
  // stays of a window that is put away), and on the first bar where none says so.
  { id: 'bars', name: 'the bars on the stage', selector: '.app__overlay', enterAt: KEYBOARD_ENTRY },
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

/** Where the keyboard lands in a part, or null when the part is not on the screen or has nothing to focus. */
function entryOf(region: Region): HTMLElement | null {
  const roots = [...document.querySelectorAll<HTMLElement>(region.selector)]
  const inside = region.enterAt ? roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(region.enterAt!)]) : []
  return firstControl(inside) ?? firstControl(roots)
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
  for (let tries = 0; tries < count; tries++) {
    at += step
    if (at < -1) at = count - 1
    if (at >= count || at === -1) {
      focusStage()
      toast('The keyboard is back on the stage.')
      return
    }
    const entry = entryOf(REGIONS[at])
    if (entry) {
      // Seen where it lands: after a pointer's press a browser draws no ring by itself on a focus that a
      // chord with Ctrl or Cmd gives (it counts no such chord as the keyboard's).
      entry.focus(SHOWN)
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
    const entry = region ? entryOf(region) : null
    if (entry) entry.focus(SHOWN)
    else if (region) toast(`There is nothing to use in ${region.name} right now.`)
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
