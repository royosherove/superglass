import { inPractice } from '../../persistence/practice'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { agent } from '../agent/agent'
import { NO_SERVER } from '../agent/words'
import type { VoiceState } from './store'
import { NO_BOX } from './words'

/**
 * Where the microphone is offered, where a person sees the chat, and where the sign of an agent at work is
 * kept off the stage: each asked in ONE place.
 */

/** The microphone is AI factory's alone until the lead rules otherwise: Basic stays as it is. */
export function offeredIn(ui: Pick<UIState, 'appMode'>): boolean {
  return ui.appMode === 'factory'
}

/** Whether the message box is on the screen: the interface is shown and the side panel is on its Agent tab. */
export function chatOnScreen(ui: Pick<UIState, 'showUI' | 'sidePanel'>): boolean {
  return ui.showUI && ui.sidePanel === 'agent'
}

/**
 * Whether the sign of an agent at work (src/ui/agentSign) is kept off the stage: while someone presents and
 * while a picture is taken. That sign reads it, and so does the microphone's, which says that the agent works
 * only where the other is not there to say it.
 */
export function agentSignKeptOff(ui: Pick<UIState, 'presenting' | 'exporting'>): boolean {
  return ui.presenting || ui.exporting
}

/**
 * Why there is no message box to talk into here, as the Agent tab decides which of its states it shows; null
 * where there is one, and while the chat has not looked for its server yet.
 */
export function noBoxHere(): string | null {
  const { service, serviceError } = agent.store.getState()
  if (service === 'absent') return NO_SERVER
  if (service === 'unavailable') return NO_BOX.unavailable
  if (service === 'failed') return serviceError ?? NO_BOX.unavailable
  if (useRemote.getState().documentId !== null) return null
  return inPractice() ? NO_BOX.practice : NO_BOX.localOnly
}

/** Whether the microphone's button is lit and its command ticked: from the press until it is off, but not while it is paused. */
export function micIsLit(state: Pick<VoiceState, 'mic'>): boolean {
  return state.mic !== 'off' && state.mic !== 'paused'
}

/** `offeredIn` for a component. */
export function useOffered(): boolean {
  return useUI(offeredIn)
}
