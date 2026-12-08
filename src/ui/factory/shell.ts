import { create } from 'zustand'
import { openScenario, pickScenario } from '../../factory'
import { factoryOf } from '../../model/factory'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isBuiltInView, useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { tabbables } from '../kit/focus'
import { partShown } from '../modes/parts'
import { factoryViewParts } from './slots'
import { runOr } from './useShellCommand'
import { viewCommandId, viewRow } from './viewList'
import { FACTORY_VIEW_INFO } from './views'

/**
 * What the shell of the AI factory interface keeps for itself, and what a command or a view asks of it: open
 * the scenario picker, rename the scenario in hand (docs/design/ai-factory-core.md, 1.3 and 7.1), put the
 * keyboard in the dock, open Build's dock on a finding (docs/design/ai-factory-spec.md, 5.7). No component in
 * this file, so a command file and its tests can import it.
 */
interface ShellState {
  /** The scenario whose name is being typed in the strip, in place of the picker's button; null for none. */
  renamingScenario: ID | null
  /** The finding `openFinding` asked for: Build's dock goes to it and puts null back. */
  wantedFinding: string | null
}

export const useShell = create<ShellState>()(() => ({ renamingScenario: null, wantedFinding: null }))

/** The picker's button in the strip: what a scripted click opens. */
export const PICKER_BUTTON = 'factory-picker__button'

/** True for a scenario that is not the document's own: one of the two that are always there. */
export function isBuiltInScenario(doc: ArchDocument, id: ID): boolean {
  return !factoryOf(doc).scenarios.some((scenario) => scenario.id === id)
}

/** Opens a view through its command of 7.1; with no such command, by setting the interface and the view. */
export function openView(view: AnyView): void {
  runOr(isBuiltInView(view) ? FACTORY_VIEW_INFO[view].command : (viewRow(view)?.command ?? viewCommandId(view)), () => {
    const ui = useUI.getState()
    ui.setAppMode('factory')
    ui.setFactoryView(view)
  })
}

/** The strip is drawn: the interface is AI factory, and neither the hidden interface nor a mode has the strip off the screen. */
export function stripOnScreen(): boolean {
  return useUI.getState().appMode === 'factory' && partShown('strip')
}

/**
 * The keyboard goes to the dock's first stop, opening the dock when it is closed and showing the interface
 * when it is hidden (docs/design/ai-factory-spec.md, 5.7). The first stop is the first control of what the
 * view put there; the edge that makes the dock taller only when the view put nothing there that takes the
 * keyboard, which is where F6 lands too (src/commands/defs/focus.ts). After the current event, so that a dock
 * that was just opened is on the page. False, and nothing happens, when the open view has no dock or the
 * interface is Basic.
 */
export function focusDock(): boolean {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || factoryViewParts(ui.factoryView).Dock === undefined) return false
  if (!ui.showUI) ui.setShowUI(true)
  ui.setDock({ open: true })
  globalThis.setTimeout(() => {
    const dock = globalThis.document?.querySelector<HTMLElement>('.app__dock')
    if (!dock) return
    const body = dock.querySelector<HTMLElement>('.factory-dock__body')
    const stop = (body ? tabbables(body)[0] : undefined) ?? tabbables(dock)[0]
    stop?.focus({ preventScroll: true })
  }, 0)
  return true
}

/**
 * Opens Build's dock on a finding: the chip's "to fix" part and every "See it in Build" call it
 * (docs/design/ai-factory-spec.md, 5.7). The shell does not know Build's list, so it leaves the id where
 * Build's dock finds it (`useShell.wantedFinding`), opens Build and opens its dock, showing the interface when
 * it is hidden.
 *
 * Where Build could not be opened (its command is held back while the graphics are being restored, or cannot
 * run), nothing else is done: no other view's dock is opened and kept as the person's choice, and no finding
 * is left waiting for the next time Build's dock comes up.
 */
export function openFinding(id: string): void {
  useShell.setState({ wantedFinding: id })
  openView('build')
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || ui.factoryView !== 'build') {
    useShell.setState({ wantedFinding: null })
    return
  }
  if (!ui.showUI) ui.setShowUI(true)
  // `setDock` writes the dock of the open view, which is Build.
  ui.setDock({ open: true })
}

/**
 * Opens the scenario picker's list the way the keyboard does: first row highlighted, arrows to move, Esc to
 * leave (a scripted click is how the kit tells a key from a pointer). After the current event, because a
 * palette or a menu that asked for this is still closing and would take the keyboard back. False when the
 * strip is not on screen.
 */
export function openScenarioPicker(): boolean {
  if (!stripOnScreen()) return false
  globalThis.setTimeout(() => {
    const button = globalThis.document?.querySelector<HTMLButtonElement>(`button.${PICKER_BUTTON}`)
    if (!button || button.disabled || button.getAttribute('aria-expanded') === 'true') return
    const before = keyboardHolder()
    button.click()
    if (before !== button) giveKeyboardBack(button, before)
  }, 0)
  return true
}

/** What the keyboard is with: the element that has the focus; null when nothing has, which is the stage. */
function keyboardHolder(): HTMLElement | null {
  const el = globalThis.document?.activeElement
  return el instanceof HTMLElement && el !== el.ownerDocument.body ? el : null
}

let watching: MutationObserver | null = null

/**
 * A scripted click reads to the kit as the keyboard on the button, so Esc would leave the keyboard there: one
 * more Esc away from the stage, with Enter opening the list again. A hotkey is not that. Closing a layer puts
 * the keyboard back where it was (docs/ui-kit.md, section 2, rule 6): with the stage when nothing had it, with
 * the control that had it otherwise. So when the list closes and the keyboard is left on the button, it goes
 * back to `before`. A choice and a press elsewhere never leave it on the button; Tab does, and moves on by
 * itself, which is why this waits for the key to have run its course.
 */
function giveKeyboardBack(button: HTMLButtonElement, before: HTMLElement | null): void {
  watching?.disconnect()
  watching = null
  if (typeof MutationObserver === 'undefined') return
  let opened = button.getAttribute('aria-expanded') === 'true'
  const observer = new MutationObserver(() => {
    if (button.getAttribute('aria-expanded') === 'true') {
      opened = true
      return
    }
    if (!opened) return
    stop()
    globalThis.setTimeout(() => {
      if (button.ownerDocument.activeElement !== button) return
      if (before?.isConnected) before.focus({ preventScroll: true })
      else button.blur()
    }, 0)
  })
  const stop = () => {
    observer.disconnect()
    if (watching === observer) watching = null
  }
  observer.observe(button, { attributes: true, attributeFilter: ['aria-expanded'] })
  watching = observer
  // A click that opened nothing leaves nothing to wait for.
  globalThis.setTimeout(() => {
    if (!opened) stop()
  }, 0)
}

/**
 * Starts renaming the scenario in hand, where its name stands in the strip. False, and nothing happens, for a
 * built-in scenario (duplicate it first) and while the strip is not on screen.
 */
export function renameScenarioInHand(): boolean {
  const scenario = openScenario()
  if (!stripOnScreen() || isBuiltInScenario(useDoc.getState().doc, scenario.id)) return false
  useShell.setState({ renamingScenario: scenario.id })
  return true
}

/** Ends the renaming, whatever came of it. */
export function stopRenamingScenario(): void {
  if (useShell.getState().renamingScenario !== null) useShell.setState({ renamingScenario: null })
}

/*
 * Undoing the delete of the scenario in hand puts it back in hand. Which scenario is in hand is this browser's
 * and no part of an undo step, so undo alone brings the scenario back to the list and leaves in hand the
 * neighbour that the delete took. So a scenario that leaves the document while it is in hand is remembered,
 * with what was in hand once its delete had run its course; when it comes back and that is still in hand, it
 * is taken in hand again. A person who chose another scenario in between stays with their choice.
 */
let inHand: ID | null = null
/** The scenarios that left while in hand, each with what was in hand after it; null until that is known. */
const leftInHand = new Map<ID, { then: ID | null }>()
/** Deletes this far back are remembered: more than anyone undoes in one go. */
const MOST_REMEMBERED = 24

function followScenarios(doc: ArchDocument, before: ArchDocument): void {
  if (doc.id !== before.id) {
    leftInHand.clear()
    inHand = openScenario().id
    return
  }
  const now = factoryOf(doc).scenarios
  const was = factoryOf(before).scenarios
  if (now === was) return
  const held = inHand ?? was[0]?.id ?? null
  for (const [id, left] of [...leftInHand]) {
    if (!now.some((scenario) => scenario.id === id)) continue
    // It is back. With the person still where its delete left them, they are back where they were.
    leftInHand.delete(id)
    if (left.then === null || left.then === held) pickScenario(id)
  }
  if (held !== null && was.some((scenario) => scenario.id === held) && !now.some((scenario) => scenario.id === held)) {
    const left: { then: ID | null } = { then: null }
    leftInHand.set(held, left)
    if (leftInHand.size > MOST_REMEMBERED) leftInHand.delete(leftInHand.keys().next().value as ID)
    // Whoever deleted it takes another in hand next, in this same turn: what is in hand after that is where it left the person.
    queueMicrotask(() => {
      left.then = openScenario().id
    })
  }
  inHand = openScenario().id
}

/* A scenario that is no longer in hand, or is gone (an undo, another document), is not being renamed either. */
useUI.subscribe((state, prev) => {
  if (state.scenarioId !== prev.scenarioId) inHand = openScenario().id
  if (state.scenarioId !== prev.scenarioId || state.appMode !== prev.appMode || state.showUI !== prev.showUI || state.buildOnly !== prev.buildOnly) {
    const renaming = useShell.getState().renamingScenario
    if (renaming !== null && (!stripOnScreen() || openScenario().id !== renaming)) stopRenamingScenario()
  }
})

useDoc.subscribe((state, prev) => {
  if (state.doc === prev.doc) return
  followScenarios(state.doc, prev.doc)
  const renaming = useShell.getState().renamingScenario
  if (renaming === null) return
  if (isBuiltInScenario(state.doc, renaming) || openScenario().id !== renaming) stopRenamingScenario()
})
