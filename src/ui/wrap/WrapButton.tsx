import { Group } from 'lucide-react'
import { getCommand, runCommand } from '../../commands/registry'
import { IconButton } from '../kit'
import type { Side } from '../kit'
import { askWrap } from './commands'

/**
 * The selection toolbar's button for several shapes: "Wrap in a new shape", a frame round two boxes; its tooltip
 * shows the command's key where it has one. It runs the command when it is registered, else the same work directly.
 */
export function WrapButton({ away }: { away: Side }) {
  return (
    <IconButton
      icon={<Group />}
      label="Wrap in a new shape"
      shortcut={getCommand('diagram.wrap')?.keys?.[0]}
      tooltipSide={away}
      data-wrap-button=""
      onClick={() => {
        if (!runCommand('diagram.wrap')) askWrap()
      }}
    />
  )
}
