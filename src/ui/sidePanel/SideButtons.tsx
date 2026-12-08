import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import { useUI } from '../../store/uiStore'
import { CommandIconButton } from '../chrome/CommandButton'
import { sideDoorShown, useSidePanelOpen } from './away'
import { SIDE_PANEL } from './words'
import './sidePanel.css'

/*
 * The two buttons that hide the side panel and bring it back. Each runs the one command and shows its key; they
 * stand in the same place of the window (./sidePanel.css), so that the one that was pressed leaves the other
 * under the pointer.
 */

/** At the end of the side panel's tabs: one press and the panel is gone. */
export function HideSideButton() {
  return (
    <div className="side-hide" data-side-panel="hide">
      <CommandIconButton command={SIDE_PANEL.command} icon={<PanelRightClose />} label={SIDE_PANEL.hide} tooltipSide="bottom" />
    </div>
  )
}

/**
 * At the window's right edge, where the end of the tabs was, for as long as the panel is away: the way back that
 * needs no key. A bar of the stage (`data-stage-bar`): what floats there keeps off it.
 */
export function ShowSideButton() {
  const panelOpen = useSidePanelOpen()
  const shown = useUI((s) => sideDoorShown(s, panelOpen))
  if (!shown) return null
  return (
    <div className="side-door" data-side-panel="show" data-stage-bar="">
      <CommandIconButton command={SIDE_PANEL.command} icon={<PanelRightOpen />} label={SIDE_PANEL.title} tooltipSide="left" />
    </div>
  )
}
