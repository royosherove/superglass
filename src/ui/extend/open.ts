import { create } from 'zustand'
import { useUI } from '../../store/uiStore'

/**
 * What the page keeps of File, Extensions and of the card that asks. The dialog is open while
 * `useUI.dialog === 'extensions'`, as every dialog of the app is; this file keeps the two things beside it:
 * whether the dialog opens on the file picker, and which offers this page answered "Not now" to. Small: it is in
 * the first download.
 */
interface ExtendUi {
  /** The dialog opens with the file picker already asked for ("Add an extension from a file"). */
  pick: boolean
  /** Ids of offers this page answered "Not now" to. A change to the offer brings its card back. */
  notNow: readonly string[]
  /** What an agent just did to something that was added, said once with the way back; null when nothing is said. */
  notice: Notice | null
}

/**
 * What an agent did to something that was added ("Updated by an agent: Costs."), said with "Put it back". `back`
 * is an agent's put back of an earlier state: said as a change, and taken back by a step forward.
 */
export interface Notice {
  id: string
  name: string
  what: 'changed' | 'back' | 'removed' | 'on' | 'off'
}

/** How long a notice stands when nobody answers it. */
const NOTICE_MS = 12_000

export const useExtendUi = create<ExtendUi>(() => ({ pick: false, notNow: [], notice: null }))

let noticeTimer: ReturnType<typeof setTimeout> | undefined

/** Says what an agent did, for a while; a later one stands in place of an earlier one. */
export function say(notice: Notice): void {
  clearTimeout(noticeTimer)
  useExtendUi.setState({ notice })
  noticeTimer = setTimeout(() => endNotice(notice), NOTICE_MS)
}

/** Takes the notice down: this one, or whichever stands. */
export function endNotice(notice?: Notice): void {
  const now = useExtendUi.getState().notice
  if (now === null || (notice && now !== notice)) return
  clearTimeout(noticeTimer)
  useExtendUi.setState({ notice: null })
}

export function openExtensions(options: { pick?: boolean } = {}): void {
  useExtendUi.setState({ pick: options.pick === true })
  useUI.getState().openDialog('extensions')
}

export function closeExtensions(): void {
  useExtendUi.setState({ pick: false })
  if (useUI.getState().dialog === 'extensions') useUI.getState().openDialog(null)
}

/** The file picker was asked for once: an open dialog does not ask again. */
export function pickAsked(): void {
  if (useExtendUi.getState().pick) useExtendUi.setState({ pick: false })
}

/** "Not now": the card goes, the extension stays offered. */
export function answerNotNow(id: string): void {
  const { notNow } = useExtendUi.getState()
  if (!notNow.includes(id)) useExtendUi.setState({ notNow: [...notNow, id] })
}

/** The offer changed, or was made anew: its card stands again. */
export function askAgain(id: string): void {
  const { notNow } = useExtendUi.getState()
  if (notNow.includes(id)) useExtendUi.setState({ notNow: notNow.filter((one) => one !== id) })
}
