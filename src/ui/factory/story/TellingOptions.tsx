import { memo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { getCommand } from '../../../commands/registry'
import { useRun } from '../../../factory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { Button, Kbd, Section, Switch } from '../../kit'
import type { ButtonProps } from '../../kit'
import { runOr, useShellCommand } from '../useShellCommand'
import { can, followStory, whyNot } from './actions'
import { CAMERA_TITLE, NAME_TAG_TITLE } from './commands'
import { useStory } from './store'
import type { StorySettings } from './store'
import { HOW_IT_IS_TOLD } from './storyWords'

/**
 * "How it is told", the switches that say how a story is told, and how every control of the Story tab runs a command:
 * through the registry when the command is there, so that the tab, the keys, the menu and the palette do one
 * thing, and by the same action of the view when it is not there yet.
 *
 * The specification's Story tab ends at "Problems" (docs/design/ai-factory-spec.md, 9.4) and has the two
 * switches of this wave as commands of the Story menu (9.7). The section is kept after those parts, as the
 * first wave built it (docs/design/ai-factory-story.md, 3.5): the directed camera, which is off until a person
 * turns it on here, and the two switches. Parts that come onto the stage with a step are no switch any more:
 * a step says which ("Shapes that appear at this step", in the step in hand).
 */

/** Everything an action of the view asks before it says whether it can run: the document, the interface, the run, what the view holds. */
function subscribeToStores(listener: () => void): () => void {
  const stops = [useDoc.subscribe(listener), useUI.subscribe(listener), useRun.subscribe(listener), useStory.subscribe(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** A command as a control of the tab shows it: its chord, whether it can run now, and the sentence when it cannot. */
function useTabCommand(id: string): { chord: string | undefined; enabled: boolean; why: string | undefined } {
  const command = useShellCommand(id)
  const own = id.startsWith('story.')
  // Until the view's commands are registered, the view's own answer stands in for the command's, asked again
  // whenever what it depends on changes. Once the command is there, the command is asked and this is not.
  const standIn = useSyncExternalStore(subscribeToStores, () => !own || getCommand(id) !== undefined || can(id))
  const enabled = command.registered ? command.enabled : standIn
  return { chord: command.chord, enabled, why: enabled || !own ? undefined : whyNot(id) }
}

export interface CommandButtonProps extends Omit<ButtonProps, 'onClick' | 'shortcut'> {
  /** The command the button runs, and whose chord it shows. */
  command: string
  /** What it does while no command with that id is registered. */
  otherwise: () => void
}

/** A button of the tab that runs a command: it shows the command's chord and is off, with the reason, while the command is. */
export function CommandButton({ command, otherwise, disabled, title, children, ...rest }: CommandButtonProps) {
  const state = useTabCommand(command)
  return (
    <Button
      {...rest}
      shortcut={state.chord}
      disabled={disabled || !state.enabled}
      title={state.why ?? title}
      data-command={command}
      onClick={() => runOr(command, otherwise)}
    >
      {children}
    </Button>
  )
}

function CommandSwitch({ command, label, checked, otherwise }: { command: string; label: string; checked: boolean; otherwise: () => void }) {
  const state = useTabCommand(command)
  const words: ReactNode = state.chord ? (
    <>
      {label} <Kbd chord={state.chord} />
    </>
  ) : (
    label
  )
  return (
    <div className="story-telling__row" data-command={command}>
      <Switch checked={checked} disabled={!state.enabled} label={words} onChange={() => runOr(command, otherwise)} />
    </div>
  )
}

/** Flips one switch of how a story is told. */
function flip(name: keyof StorySettings): () => void {
  return () => {
    const story = useStory.getState()
    story.set({ [name]: !story.settings[name] })
  }
}

export const TellingOptions = memo(function TellingOptions({ defaultOpen }: { defaultOpen: boolean }) {
  // On means the directed camera holds the camera now, not only that the person wishes it to.
  const closesIn = useStory((state) => state.angle !== null)
  const dim = useStory((state) => state.settings.dim)
  const nameTag = useStory((state) => state.settings.nameTag)
  return (
    <Section title={HOW_IT_IS_TOLD} collapsible defaultOpen={defaultOpen} className="story-telling">
      <CommandSwitch command="story.camera" label={CAMERA_TITLE} checked={closesIn} otherwise={() => followStory()} />
      <CommandSwitch command="story.dim" label="Dim what the step does not touch" checked={dim} otherwise={flip('dim')} />
      <CommandSwitch command="story.nameTag" label={NAME_TAG_TITLE} checked={nameTag} otherwise={flip('nameTag')} />
    </Section>
  )
})
