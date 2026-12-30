import { useState } from 'react'
import type { ReactNode } from 'react'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { pressedHere } from './pressed'
import { NOT_OPENED, RELOAD_PAGE } from './versionNow'

/**
 * The region of the dialogs. Most of them are fetched when they are opened for the first time, and while an update
 * replaces the app's files, or once another version runs, there is nothing to fetch.
 *
 * A dialog that cannot be drawn is closed and the region stands again: an open dialog hides the card of the update
 * and holds back the load of the page that ends it. The person reads in one sentence what brings the dialog back.
 */

export function DialogsRegion({ children }: { children: ReactNode }) {
  const [round, setRound] = useState(0)
  const failed = (): void => {
    const { dialog, openDialog, toast } = useUI.getState()
    // With no dialog open something else in the region failed, and would fail again.
    if (dialog === null) return
    openDialog(null)
    setRound((before) => before + 1)
    if (pressedHere() === null) toast(NOT_OPENED.otherwise, 'info', { stays: true, action: RELOAD_PAGE })
    else toast(NOT_OPENED.updating)
  }
  return (
    <Boundary key={round} name="Dialogs" onCatch={failed}>
      {children}
    </Boundary>
  )
}
