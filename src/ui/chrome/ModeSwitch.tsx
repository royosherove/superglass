import { Box, Square } from 'lucide-react'
import { runCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { Segmented } from '../kit'
import { useCommand } from './useCommand'

const COMMAND: Record<ViewMode, string> = { '2d': 'view.2d', '3d': 'view.3d' }

/**
 * The 2D / 3D switch: the one control that says what this app is. It shows `useUI.viewMode` and changes it only
 * through the `view.2d` / `view.3d` commands, so the camera animation and anything else they do always happens.
 */
export function ModeSwitch() {
  const viewMode = useUI((s) => s.viewMode)
  const flat = useCommand(COMMAND['2d'])
  const solid = useCommand(COMMAND['3d'])

  return (
    <Segmented<ViewMode>
      className="chrome-mode"
      aria-label="View"
      value={viewMode}
      onChange={(mode) => runCommand(COMMAND[mode])}
      options={[
        {
          value: '2d',
          label: '2D',
          icon: <Square />,
          title: 'Flat view, like a whiteboard',
          shortcut: flat.chord,
          // The side you are on is never greyed out, even if its command reports "nothing to do".
          disabled: viewMode !== '2d' && !flat.enabled,
        },
        {
          value: '3d',
          label: '3D',
          icon: <Box />,
          title: '3D view, layers stacked in space',
          shortcut: solid.chord,
          disabled: viewMode !== '3d' && !solid.enabled,
        },
      ]}
    />
  )
}
