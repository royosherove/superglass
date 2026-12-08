import { useSyncExternalStore } from 'react'
import { runCommand } from '../../commands/registry'
import { onScreen, onScreenChanged } from '../../commands/screen'
import { useUI } from '../../store/uiStore'
import { useCommand } from '../chrome/useCommand'
import { Button } from '../kit'
import { BRING_WINDOWS_BACK, LEAVE_FULL_SCREEN, MODES } from './words'
import './modes.css'

const BUILD_ONLY = MODES.buildOnly.command
const FULL_SCREEN = MODES.fullScreen.command

/** Marked on the corner while the page has the whole screen: it has a second button then (./modes.css). */
export const WHOLE_SCREEN = 'data-whole-screen'

/**
 * The status bar's corner while building without distractions: the mode's name and a button, "Bring the
 * windows back", with the key that does the same. The top bar and the modes' buttons there are gone in the
 * mode, so this is what says how to leave it, for as long as it lasts. For the same reason it has one button
 * more while the page has the whole screen: "Leave full screen", which is the lit button of the top bar at any
 * other time. Nothing is drawn while the mode is off.
 */
export function ModeStatus() {
  const on = useUI((s) => s.buildOnly)
  const wholeScreen = useSyncExternalStore(onScreenChanged, onScreen, () => false)
  const back = useCommand(BUILD_ONLY)
  const fullScreen = useCommand(FULL_SCREEN)
  if (!on) return null
  return (
    <span className="chrome-status__fact modes-status" {...{ [WHOLE_SCREEN]: wholeScreen ? '' : undefined }}>
      <span className="modes-status__name">{MODES.buildOnly.title}</span>
      {wholeScreen && (
        <Button size="sm" shortcut={fullScreen.chord} data-command={FULL_SCREEN} onClick={() => runCommand(FULL_SCREEN)}>
          {LEAVE_FULL_SCREEN}
        </Button>
      )}
      <Button size="sm" className="modes-status__back" shortcut={back.chord} data-command={BUILD_ONLY} onClick={() => runCommand(BUILD_ONLY)}>
        {BRING_WINDOWS_BACK}
      </Button>
    </span>
  )
}
