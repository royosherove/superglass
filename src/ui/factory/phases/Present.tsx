import { commandHint } from '../../../commands/meta'
import { phasesOf } from '../../../model/phases'
import { useDoc } from '../../../store/docStore'
import { CommandButton } from '../../chrome/CommandButton'
import { useCommand } from '../../chrome/useCommand'
import { Kbd } from '../../kit'
import { PRESENT } from './words'

/**
 * "Present" in the phases' window, from two phases on: the button that presents them, named and greyed by its
 * command, with its key beside it. The view mounts it through the window's slot (./index.ts): the window's host
 * is drawn by the scene's overlay and reads no command itself.
 */
export function Present() {
  const several = useDoc((s) => phasesOf(s.doc).length > 1)
  const present = useCommand(PRESENT)
  if (!several) return null
  return (
    <span className="ph-present">
      <CommandButton command={PRESENT} label={commandHint(PRESENT) ?? ''} size="sm">
        {present.title}
      </CommandButton>
      {present.chord && <Kbd chord={present.chord} />}
    </span>
  )
}
