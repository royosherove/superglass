import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { askInstall, askPlan, isWritten, refusesTheAddress } from '../../extend/packs/install'
import type { Installed, Plan, PlannedPack, Refused, Tick } from '../../extend/packs/install'
import { readTheWorkspace } from '../../extend/start'
import { useUI } from '../../store/uiStore'
import { lookAtOnce } from '../myShapes/start'
import { closeInstall, installWrote, leavesWith, useInstallOpen } from './installOpen'
import { NOT_ANSWERED, SEE_WHAT_WAS_INSTALLED, stoppedSays } from './installWords'
import { forgetSamples, readNoMore, readSamples } from './samplesDrawn'

/** What stands under the field in place of a list: the sentences, and whether they are about the text of the field. */
interface Refusal {
  says: string[]
  marksField: boolean
}

/** What an install did where the dialog stays to say it, and the packs of the plan it was of: they name its ids. */
export interface Outcome {
  did: Installed
  of: PlannedPack[]
}

/**
 * The one request under way and what came of the last one. It lives while the dialog stands or an install runs,
 * and is emptied when both have ended. Nothing of it is kept anywhere else: not the address, not the list, not
 * the word of a plan. The texts of the pictures of a list's samples are no part of it: they wait in
 * ./samplesDrawn.ts until each is read, and are let go when the dialog is left, at the next look and at an install.
 */
interface Install {
  /** The server is asked what an install would do. */
  looking: boolean
  /** The server installs. */
  installing: boolean
  refusal: Refusal | null
  plan: Plan | null
  /** The ids of the rows that are ticked. */
  ticked: ReadonlySet<string>
  /** The ids of the rows whose views and rules are added too: a person ticks each. A row that an install would write is among them only while it is ticked. */
  addsOf: ReadonlySet<string>
  outcome: Outcome | null
}

const EMPTY: Install = { looking: false, installing: false, refusal: null, plan: null, ticked: new Set(), addsOf: new Set(), outcome: null }

export const useInstall = create<Install>(() => EMPTY)

/** Whether an install writes the pack: only such a row has a tick box. */
export const canBeTicked = (pack: PlannedPack): boolean => isWritten(pack.does)

/** Whether the views and rules of a pack can be added with these rows ticked: those of a pack that is installed already at any time. */
export const canAdd = (pack: PlannedPack, ticked: ReadonlySet<string>): boolean => pack.adds !== undefined && (pack.does === 'same' || ticked.has(pack.id))

/** The look that is under way: ended when the dialog is left. */
let asked: AbortController | null = null

const refusalOf = (refused: Refused, more: string[] = []): Refusal => (refused.says === null ? { says: [NOT_ANSWERED, ...more], marksField: false } : { says: [refused.says], marksField: refusesTheAddress(refused) })

/**
 * Asks once what an install of the folder at the typed address would do. The text is sent without the blanks
 * and line breaks at its two ends and is changed by no other letter. Nothing is asked for an empty text, and
 * nothing while a request is under way. A pack that would be installed is ticked; one that would replace a pack
 * is not until a person ticks it.
 */
export function look(typed: string): void {
  const address = typed.trim()
  const { looking, installing } = useInstall.getState()
  if (address === '' || looking || installing) return
  const mine = new AbortController()
  asked = mine
  useInstall.setState({ ...EMPTY, looking: true })
  forgetSamples()
  void askPlan(address, mine.signal).then((came) => {
    // What comes after the dialog was left changes nothing.
    if (asked !== mine || came === null) return
    asked = null
    if ('refused' in came) {
      useInstall.setState({ ...EMPTY, refusal: refusalOf(came) })
      return
    }
    const { pictures, sets, ...plan } = came
    useInstall.setState({ ...EMPTY, plan, ticked: new Set(plan.packs.flatMap((pack) => (pack.does === 'install' ? pack.id : []))) })
    readSamples(pictures, sets)
  })
}

const turned = (ids: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> => new Set(on ? [...ids, id] : [...ids].filter((one) => one !== id))

/** Turns the tick of a row. Not while it installs. A row that is no longer ticked loses the tick of its views and rules too. */
export function tick(id: string, on: boolean): void {
  const { ticked, addsOf, installing } = useInstall.getState()
  if (installing) return
  useInstall.setState({ ticked: turned(ticked, id, on), addsOf: on ? addsOf : turned(addsOf, id, false) })
}

/** Turns the tick that adds the views and rules of a pack. Not while it installs, and not where they cannot be added. */
export function tickAdds(id: string, on: boolean): void {
  const { plan, ticked, addsOf, installing } = useInstall.getState()
  if (!installing && plan?.packs.some((pack) => pack.id === id && canAdd(pack, ticked))) useInstall.setState({ addsOf: turned(addsOf, id, on) })
}

/**
 * Installs the ticked packs of the plan: the word of that answer and, for each ticked row, its id and what the
 * answer said an install does with it, copied; with it that its views and rules are added too, where that is
 * ticked. A pack that is installed already is named only for those. A word is sent once: whatever comes back, the list is taken away.
 * No further picture of a sample is read from here on.
 */
export function install(): void {
  const { plan, ticked, addsOf, looking, installing } = useInstall.getState()
  if (!plan || looking || installing) return
  const write = plan.packs.flatMap(({ id, does }): Tick[] => {
    const adds = addsOf.has(id)
    return does !== 'left-out' && (ticked.has(id) || adds) ? [{ id, does, ...(adds && { extensions: true as const }) }] : []
  })
  if (write.length === 0) return
  useInstall.setState({ installing: true })
  readNoMore()
  void askInstall(plan.word, write).then((came) => cameOf(plan, came, addsOf.size > 0))
}

/**
 * What an install came to. Where a pack was written, the app looks at the workspace's packs at once, which
 * raises the card for the new ones. The card is not drawn under a dialog, so where a pack is new the dialog
 * leaves first and Settings after it. A person who left the dialog while it installed is left where they are:
 * the card stands when they close Settings. Where no pack is new, or views and rules were to be added, the dialog
 * stays and says what was done, of each view and rule too: of
 * an install that stopped at a pack, in the dialog's own sentence, that it stopped and how many packs were
 * installed and were not. The server's sentence about that pack is laid once, under the pack's name. Last, the
 * tab "Packs" is told that a pack was written: where it still shows it asks for its list again, so a row says its
 * new commit; Settings that closed for the card asks when the tab shows again. Where views and rules were to be
 * added this tab reads what the workspace holds, whatever the answer is: a tab on a drawing of the browser alone
 * is told of none.
 */
function cameOf(plan: Plan, came: Installed | Refused, addsToo: boolean): void {
  const stands = useInstallOpen.getState().open
  if (addsToo) void readTheWorkspace()
  forgetSamples()
  if ('refused' in came) {
    useInstall.setState(stands ? { ...EMPTY, refusal: refusalOf(came, [SEE_WHAT_WAS_INSTALLED]) } : EMPTY)
    return
  }
  if (came.installed.length > 0) lookAtOnce()
  const aPackIsNew = came.stopped === null && came.installed.some((id) => !came.replaced.includes(id))
  const leaves = aPackIsNew && !addsToo
  if (!stands || leaves) useInstall.setState(EMPTY)
  else useInstall.setState({ ...EMPTY, refusal: came.stopped === null ? null : { says: [stoppedSays(came.installed.length, came.notInstalled.length)], marksField: false }, outcome: { did: came, of: plan.packs } })
  if (stands && leaves) leaveForTheCard()
  if (came.installed.length > 0) installWrote()
}

function leaveForTheCard(): void {
  flushSync(closeInstall)
  if (useUI.getState().dialog === 'settings') useUI.getState().openDialog(null)
}

/**
 * The dialog is left: a look that is under way is called off, so that the server ends what it asked of GitHub.
 * An install is not: it runs to its end, and what it came to is acted on then. The pictures of the samples go
 * with the dialog, those that wait and those that were drawn.
 */
export function leave(): void {
  asked?.abort()
  asked = null
  forgetSamples()
  closeInstall()
  if (!useInstall.getState().installing) useInstall.setState(EMPTY)
}

// Settings closed under the dialog by another hand than a person's: the dialog is left as a person leaves it.
leavesWith(leave)
