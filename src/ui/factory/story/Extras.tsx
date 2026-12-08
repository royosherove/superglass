import { CircleDot, Clapperboard } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from '../../kit'
import { runOr, useShellCommand } from '../useShellCommand'
import { exportStory, record } from './actions'
import { useStory } from './store'
import './dock.css'

/**
 * The Story view's two buttons at the right end of the playback bar: Record (lit, and red, while a click on a
 * shape adds a step) and Export the story. Each runs its command and shows that command's chord when it has
 * one, so the bar, the keys, the menu and the palette cannot drift apart.
 *
 * Present is not among them: it is the shell's button, which stands in every view between the shared controls
 * and a view's own and runs the shared `factory.present` (docs/design/ai-factory-spec.md, 2.2 and 2.8).
 */
export function Extras() {
  const recording = useStory((state) => state.recording)
  return (
    <>
      <ExtraButton
        command="story.record"
        icon={<CircleDot />}
        label={recording ? 'Stop recording' : 'Record steps'}
        active={recording}
        className="story-extras__record"
        otherwise={record}
      />
      <ExtraButton command="story.export" icon={<Clapperboard />} label="Export the story" otherwise={exportStory} />
    </>
  )
}

/** A button of the bar: it runs its command, shows the command's chord and greys out while the command is off. */
function ExtraButton({
  command,
  icon,
  label,
  active,
  className,
  otherwise,
}: {
  command: string
  icon: ReactNode
  label: string
  active?: boolean
  className?: string
  /** What to do while no command with that id exists: the action the command runs. */
  otherwise: () => void
}) {
  const state = useShellCommand(command)
  return (
    <IconButton
      icon={icon}
      label={label}
      shortcut={state.chord}
      active={active}
      disabled={!state.enabled}
      className={className}
      data-command={command}
      onClick={() => runOr(command, otherwise)}
    />
  )
}
