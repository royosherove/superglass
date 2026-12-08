import { useEffect } from 'react'
import type { RefObject } from 'react'
import { useUI } from '../../store/uiStore'
import { tabbables } from '../kit/focus'
import { useTeamMenu } from '../teams/store'
import { comesBack, forgetDoor, leftByDoor, OPTIONS } from './store'
import type { Door, Subject } from './store'
import type { TabId } from './tabs'

/**
 * A DOOR LEAVES THE OPTIONS, AND THEY COME BACK. "Kind", a decision's row, "Add a decision…", the explanation's
 * buttons and "Set the team…" open a window of their own; the app has one place for a dialog, so the options go.
 * When that window closes they stand again, the keyboard on the door that was pressed. A door is known by the
 * part of the list it stands in (`data-part`), so nothing here names a field.
 */

/** The elements round the fields of a part, the innermost last (two parts wear their name twice). */
function partsNamed(root: HTMLElement, part: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-part~="${part}"]`)]
}

/** The control of the dialog that has the keyboard, as a door; null where the keyboard is in no part. */
function doorInHand(root: HTMLElement): Door | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || !root.contains(el)) return null
  const part = el.closest<HTMLElement>('[data-part]')
  if (!part || !root.contains(part)) return null
  return { part: part.dataset.part ?? '', words: el.textContent ?? '', stop: tabbables(part).indexOf(el) }
}

/** The door as it stands now: the control of its part with the same words, else the one that took its place. */
export function doorIn(root: HTMLElement, door: Door): HTMLElement | null {
  const part = partsNamed(root, door.part).pop()
  if (!part) return null
  const stops = tabbables(part)
  const sameWords = door.words === '' ? undefined : stops.find((el) => el.textContent === door.words)
  return sameWords ?? stops[door.stop] ?? stops[0] ?? null
}

/**
 * While the options stand: a door is pressed when another dialog takes the app's one place, or when the team's
 * menu opens beside the shape. The options go (a menu is never under a dialog), and what brings them back is noted.
 */
export function useDoorsOut(subject: Subject, tab: TabId | undefined, root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const note = (): void => {
      if (tab && root.current) leftByDoor(subject, tab, doorInHand(root.current))
    }
    const stopDialogs = useUI.subscribe((ui, was) => {
      if (was.dialog === OPTIONS && ui.dialog !== null && ui.dialog !== OPTIONS) note()
    })
    const stopMenu = useTeamMenu.subscribe((team, was) => {
      if (!team.menu || was.menu) return
      // In this order: closing forgets the door of before, and this door is noted while it still has the keyboard.
      useUI.getState().openDialog(null)
      note()
    })
    return () => {
      stopDialogs()
      stopMenu()
    }
  }, [subject, tab, root])
}

/**
 * Always, also while the options are closed: when the window a door opened closes, the options stand again; when
 * the options themselves close, nothing brings them back.
 */
export function useComeBack(): void {
  useEffect(() => {
    const again = (): void => {
      if (useUI.getState().dialog !== null || useTeamMenu.getState().menu) return
      // With another selection they do not, now or later.
      if (comesBack()) useUI.getState().openDialog(OPTIONS)
      else forgetDoor()
    }
    const stopDialogs = useUI.subscribe((ui, was) => {
      if (ui.dialog !== null || was.dialog === null) return
      if (was.dialog === OPTIONS) forgetDoor()
      else again()
    })
    const stopMenu = useTeamMenu.subscribe((team, was) => {
      if (!team.menu && was.menu) again()
    })
    return () => {
      stopDialogs()
      stopMenu()
    }
  }, [])
}
