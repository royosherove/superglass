import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { agent } from './agent'
import { keyboardComes, MESSAGE_BOX, PANEL, shows, TO_BOX, WAIT, WAY_OUT } from './keyboardStays'
import { canAnswer, harnessInUse } from './store'
import { NO_FOLDER_HERE, NO_FOLDER_IN_TUTORIAL } from './words'

/**
 * What the commands run (`agent.chat` J and Mod+J, `agent.stop`, `agent.newChat`, and the three that choose the
 * agent, its model and its effort; docs/ARCHITECTURE.md §6) and what the panel's own buttons do.
 */

/** The message box when there is one; otherwise the way out of the state the panel is in. */
const TARGETS = [MESSAGE_BOX, WAY_OUT]
/** The one control of a state that can only be left (a tutorial's practice drawing): the way back to the Design tab. */
const WAY_BACK = '[data-agent-back]'

function focusTarget(boxOnly: boolean): HTMLElement | null {
  const panel = document.querySelector<HTMLElement>(PANEL)
  if (!panel) return null
  // A wait takes the keyboard of whoever comes, by a key or by a press: it is no button, and it holds the keyboard for the box.
  for (const selector of boxOnly ? [MESSAGE_BOX, WAIT] : [...TARGETS, WAIT]) {
    const el = panel.querySelector<HTMLElement>(selector)
    if (el && shows(el)) return el
  }
  return null
}

let pending = 0

/** The first tries come a frame apart (the panel is drawn a moment after the tab is switched), the rest slower. */
const QUICK_TRIES = 30
const SLOW_TRIES = 50
const SLOW_TRY_MS = 100

/**
 * Puts the cursor in the message box, as soon as the Agent tab is on the screen. In a state that has no message
 * box the keyboard goes to that state's way out (its button) instead, unless `boxOnly`: after a click, focus
 * must not be left on a button nobody tabbed to.
 *
 * The panel is drawn a moment after its tab is brought forward, so this keeps looking until the keyboard is in
 * it. What the panel shows can wait for the server (looking for it, listing its harnesses, saving the drawing to
 * the workspace, bringing a chat back): the keyboard then stands on the wait, where what is typed is kept for the
 * box (./wordsIntoBox.ts), and the look is over: the panel itself hands the keyboard on to the box when it comes
 * (./keyboardStays.ts), with no timer in between. It gives up when the person has put the keyboard somewhere else
 * meanwhile, or pressed a mouse button: the cursor must not be pulled away from what they went on to do.
 */
export function focusAgentChat(boxOnly = false): void {
  if (typeof document === 'undefined') return
  const request = ++pending
  const from = document.activeElement
  let tries = 0
  keyboardComes(boxOnly)
  window.addEventListener(
    'pointerdown',
    () => {
      if (request === pending && tries > 0) pending += 1
    },
    { capture: true, once: true },
  )
  /** One look for where the keyboard goes; true when there is nothing more to look for. */
  const look = (): boolean => {
    if (request !== pending || useUI.getState().sidePanel !== 'agent') return true
    const active = document.activeElement
    if (active !== null && active !== from && active !== document.body && !active.matches(WAIT)) return true
    const target = focusTarget(boxOnly)
    if (target === null) return false
    target.focus({ preventScroll: true })
    return document.activeElement === target
  }
  const attempt = (): void => {
    if (look()) return
    tries += 1
    if (tries < QUICK_TRIES) window.setTimeout(attempt, 16)
    else if (tries < QUICK_TRIES + SLOW_TRIES) window.setTimeout(attempt, SLOW_TRY_MS)
  }
  attempt()
  // A tab that the chat's key just brought forward is in the page before the next key is heard, and a frame
  // before the first of those tries: looked at once more then, so that a letter typed at once is the chat's.
  queueMicrotask(look)
}

/** One of the three things chosen in the chat's header. */
export type AgentSetting = 'agent' | 'model' | 'effort'

/**
 * Why there is no model, or no effort, to choose: what the place that is switched off says of itself (to a
 * resting pointer and to a screen reader) and what the palette's command says. An agent that cannot answer as
 * things stand (`answers` is false: it is not installed, or nobody is signed in to it) is not said to answer.
 */
export function noChoiceWords(agentName: string, which: 'model' | 'effort', answers: boolean): string {
  const none = `${agentName} offers no choice of ${which}`
  return answers ? `${none}: it answers with the ${which} it is set up with.` : `${none}.`
}

/**
 * The select of one of the three in the chat's header, when it is on the screen and can be chosen from. (The
 * places of Model and Effort are there for every agent; where the agent in use has no such list its select is
 * switched off, and is not one to send anybody to.)
 */
function settingSelect(which: AgentSetting): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`${PANEL} [data-agent-setting="${which}"] [role="combobox"]:not(:disabled)`)
  return el && el.getClientRects().length > 0 ? el : null
}

/**
 * Opens the Agent tab and puts the keyboard on one of the three selects of the chat's header: the agent, its
 * model or its effort. `open` shows the select's list as well (the palette's three commands); without it the
 * keyboard is on the select and Tab goes on to the next (the chat's menu).
 *
 * That holds for someone who came by the keyboard. The kit lets go of a control when a press of the pointer is
 * over (docs/ui-kit.md, section 2, rule 1), so for someone who came with the mouse the select's list is opened
 * whatever `open` says: it shows where the choice is made, and an open list keeps the keyboard.
 *
 * Where the agent in use offers no choice of model or of effort its select is switched off: the app says so, and
 * the keyboard goes to the agent's select, where another agent can be chosen. Where the chat has no header at
 * all (no server, a diagram that is not in the workspace), the keyboard goes to that state's way out.
 */
export function chooseAgentSetting(which: AgentSetting, open = true): void {
  if (typeof document === 'undefined') return
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
  if (ui.sidePanel !== 'agent') ui.setSidePanel('agent')
  const request = ++pending
  let tries = 0
  /** One look for the select; true when there is nothing more to look for. */
  const look = (): boolean => {
    if (request !== pending || useUI.getState().sidePanel !== 'agent') return true
    const { service } = agent.store.getState()
    const looking = service === 'unknown' || service === 'checking'
    // The header is there once the server has listed its agents and the diagram is in the workspace.
    if (!looking && (service !== 'ready' || useRemote.getState().documentId === null)) {
      focusAgentChat()
      return true
    }
    const wanted = settingSelect(which)
    const target = wanted ?? (looking ? null : settingSelect('agent'))
    if (target) {
      // The keyboard is the select's from here on: a try that still waits says and opens nothing more.
      pending += 1
      if (!wanted && which !== 'agent') {
        const inUse = harnessInUse(agent.store.getState())
        useUI.getState().toast(noChoiceWords(inUse?.name ?? 'This agent', which, inUse === null || canAnswer(inUse)))
      }
      target.focus({ preventScroll: true })
      // A press opens the list, as a person's would; an open list stays open. Without a focus ring the keyboard
      // would not stay on the select, so the list is what shows the person where they are.
      const stays = target.matches(':focus-visible')
      if (wanted && (open || !stays) && target.getAttribute('aria-expanded') !== 'true') target.click()
      return true
    }
    return false
  }
  const attempt = (): void => {
    if (look()) return
    tries += 1
    if (tries < QUICK_TRIES) window.setTimeout(attempt, 16)
    else if (tries < QUICK_TRIES + SLOW_TRIES) window.setTimeout(attempt, SLOW_TRY_MS)
  }
  attempt()
  // As for the folder's field below: looked at once more as the key press ends, when a tab that the command just
  // brought forward is drawn, so that a key pressed at once is the select's.
  queueMicrotask(look)
}

/** The field of the folder the agent works in, in the chat's header, when it is on the screen. */
function folderField(panel: HTMLElement): HTMLInputElement | null {
  const el = panel.querySelector<HTMLInputElement>('[data-agent-setting="folder"] input')
  return el && el.getClientRects().length > 0 ? el : null
}

/**
 * Opens the Agent tab and puts the keyboard in the field of the folder the agent works in, with its text
 * selected: typing replaces it, and nothing is opened. (The palette's command, and the chat's menu.)
 *
 * The field is there where the server starts an agent in a folder and the chat is about a diagram. Where the
 * chat's header is on the screen without it, the app says why (an older server, or one that other computers can reach;
 * a chat about a tutorial), and the keyboard goes to the message box. Where the chat has no header at all (no
 * server, a diagram that is not in the workspace), the keyboard goes to that state's way out, as for the
 * commands of the three selects.
 */
export function goToAgentFolder(): void {
  if (typeof document === 'undefined') return
  agentTabForward()
  const request = ++pending
  let tries = 0
  /** One look for the field; true when there is nothing more to look for. */
  const look = (): boolean => {
    if (request !== pending || useUI.getState().sidePanel !== 'agent') return true
    const { service } = agent.store.getState()
    const panel = document.querySelector<HTMLElement>(PANEL)
    // The panel shows what it has once the server was looked for; until then there is nothing to go to.
    if (panel && service !== 'unknown' && service !== 'checking') {
      const field = folderField(panel)
      if (field) {
        // The keyboard is the field's from here on: a try that still waits leaves what is typed there alone.
        pending += 1
        field.focus({ preventScroll: true })
        field.select()
        return true
      }
      const header = panel.querySelector<HTMLElement>('.agent__head')
      // A header that is in the page and not on the screen is the Agent tab on its way to the front (the side
      // panel keeps the tab in the page while another shows): nothing is said yet, and the field is tried again.
      if (header === null || header.getClientRects().length > 0) {
        if (header) useUI.getState().toast(header.querySelector('[data-agent-tutorial]') ? NO_FOLDER_IN_TUTORIAL : NO_FOLDER_HERE)
        focusAgentChat()
        return true
      }
    }
    return false
  }
  const attempt = (): void => {
    if (look()) return
    tries += 1
    if (tries < QUICK_TRIES) window.setTimeout(attempt, 16)
    else if (tries < QUICK_TRIES + SLOW_TRIES) window.setTimeout(attempt, SLOW_TRY_MS)
  }
  attempt()
  // A tab that the command just brought forward is drawn before the next key is heard, and a frame before the
  // first of those tries: looked at once more then, so that a key pressed at once is the field's.
  queueMicrotask(look)
}

/** True when the keyboard is in the agent panel. */
function focusIsInPanel(): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && active.closest(PANEL) !== null
}

/**
 * True when the state on the screen can only be left: its one control is the way back (`WAY_BACK`), and that
 * control shows the chat's key.
 */
function wayBackIsShown(): boolean {
  const back = document.querySelector<HTMLElement>(`${PANEL} ${WAY_BACK}`)
  return back !== null && back.getClientRects().length > 0
}

/**
 * Takes the keyboard out of the chat, where it is in it, and leaves the tab in front: what is typed next is not
 * the chat's (a tutorial carries a task's keys out through whatever has the keyboard, and Enter in the message
 * box sends).
 */
export function keyboardOutOfChat(): void {
  if (typeof document === 'undefined' || !focusIsInPanel()) return
  pending += 1
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

/** Goes back to the Design tab and returns the keyboard to the stage. */
export function leaveAgentChat(): void {
  pending += 1
  useUI.getState().setSidePanel('design')
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

/** Brings the Agent tab forward where another tab shows, or none: the keyboard stays where it is. */
export function agentTabForward(): void {
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
  if (ui.sidePanel !== 'agent') ui.setSidePanel('agent')
}

/** Shows the Agent tab and puts the cursor in its message box. */
export function showAgentChat(): void {
  agentTabForward()
  focusAgentChat()
}

/** True when the Agent tab is the one showing. */
function chatIsInFront(): boolean {
  const ui = useUI.getState()
  return ui.sidePanel === 'agent' && ui.showUI
}

/**
 * The button of the card that stands in the message box's place while the drawing on the stage lives only in
 * this browser (`LocalOnly` of ./States), where the chat is in front and shows it; null anywhere else.
 */
function cardButton(): HTMLElement | null {
  const button = chatIsInFront() ? document.querySelector<HTMLElement>(`${PANEL} ${TO_BOX}`) : null
  return button !== null && shows(button) ? button : null
}

/**
 * True while that card stands where a door of the chat brings the message box. Not on a server that others can
 * reach (it does not say that it answers this computer alone): the card stands at the chat's door there so that
 * no door writes into a workspace others read (./savedOnOpening.ts), and the chat's key pressed again, like
 * "Agent" in the top bar, stays the way back.
 */
export function cardTakesDoors(): boolean {
  return agent.store.getState().takesFolders && cardButton() !== null
}

/**
 * A door of the chat taken while that card stands: the chat's key wherever the keyboard is, a press on the tab
 * "Agent" or on "Agent" in the top bar, the stage's offer to ask the agent. The door does what a press on the
 * card's button does: the button takes the keyboard and makes way for the wait while the drawing is saved
 * (`LocalOnly` of ./States; what is typed at the wait is kept for the message box: ./wordsIntoBox.ts), the app
 * says where the drawing went, and the box takes the keyboard as it comes. Answers whether the card stood: the
 * door has nothing more to do then.
 *
 * The press is made once whoever took the door has finished, which is before the next key is heard, and only
 * while the chat is still in front: nothing is saved for a chat that was closed in the same breath.
 */
export function doorAtTheCard(): boolean {
  if (!cardTakesDoors()) return false
  queueMicrotask(() => cardButton()?.click())
  return true
}

/**
 * Opens the side panel's Agent tab and puts the cursor in the message box. When the cursor is already there,
 * leaves the chat (`leaveAgentChat`). It leaves as well, wherever the keyboard is, while the tab shows a state
 * that can only be left: there is no box to put the cursor in, and the key printed on the way back must do what
 * that button says at its first press. And it never leaves while the tab shows the card that stands in the
 * box's place: there the key brings the box (`doorAtTheCard`).
 */
export function toggleAgentChat(): void {
  if (doorAtTheCard()) return
  if (chatIsInFront() && (focusIsInPanel() || wayBackIsShown())) {
    leaveAgentChat()
    return
  }
  showAgentChat()
}

/** Stops the agent that is working on the diagram on the stage. */
export function stopAgent(): void {
  agent.stop().catch((error: unknown) => {
    const why = error instanceof Error && error.message ? error.message : 'The server did not say why.'
    useUI.getState().toast(`The agent could not be stopped. ${why}`, 'error')
  })
}

/** Starts a new chat about the diagram on the stage (stopping the agent if it is working) and shows it. */
export function newAgentChat(): void {
  agent.newChat()
  showAgentChat()
}

/** True while the agent is working on the diagram on the stage. */
export function agentIsWorking(): boolean {
  return agent.isWorking()
}
