import { useRef, useSyncExternalStore } from 'react'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, onCommandsChanged, runCommand, shownChord } from '../../commands/registry'
import { liveChords } from '../../commands/singleKeys'
import { useRun } from '../../factory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * A command as a control of the shell shows it: whether it exists, whether it can run now, whether it is on,
 * and the chord that really works for it.
 *
 * Every control of the strip and of the playback bar goes through its command of the core's 7.1, so the bar,
 * the keys, the menus and the palette cannot drift apart. The commands are another module's and may be
 * registered after the shell is on screen (or not at all in a test), so a control whose command does not exist
 * does the plain thing itself (`runOr`) and shows no chord: a chord is shown only when pressing it would work.
 */
export interface ShellCommand {
  /** False while no command with this id exists. */
  registered: boolean
  /** The registry's title, when registered. */
  title: string | undefined
  /** The chord to show, in registry syntax ('Shift+P'): the first one that works with the keys as they are set. */
  chord: string | undefined
  /** Whether the control may be pressed: the command's own answer, and true while it is not registered. */
  enabled: boolean
  /**
   * Why the command cannot run now, in its own words ("This scenario changes nothing, so there is nothing to
   * compare with"): what a greyed control says where it says its name. Undefined while the command can run, and
   * for one that gives no reason.
   */
  unavailable: string | undefined
  /** On or off for a toggle; undefined when the command does not say. */
  checked: boolean | undefined
}

/**
 * The chord of a command to show, of its own chords that run it now (`liveChords`: none of one character while
 * single-character shortcuts are off, and no letter where typing starts the name of a shape): the first on no
 * function key where there is one (`shownChord`), else the first. The chord of a hidden twin is not answered
 * here: a control that has a twin shows its chord only while the twin can run (the step buttons of the bar).
 */
export function workingChord(id: string): string | undefined {
  return shownChord(liveChords(getCommand(id)?.keys))
}

function read(id: string): ShellCommand {
  const command = getCommand(id)
  if (!command) return { registered: false, title: undefined, chord: undefined, enabled: true, unavailable: undefined, checked: undefined }
  let checked: boolean | undefined
  try {
    checked = command.checked?.()
  } catch {
    checked = undefined
  }
  const enabled = isEnabled(command)
  // The reason is the command's to give, and it is asked only while the command cannot run.
  const unavailable = enabled ? undefined : commandUnavailable(id)?.trim() || undefined
  return { registered: true, title: command.title, chord: workingChord(id), enabled, unavailable, checked }
}

function same(a: ShellCommand, b: ShellCommand): boolean {
  return (
    a.registered === b.registered &&
    a.title === b.title &&
    a.chord === b.chord &&
    a.enabled === b.enabled &&
    a.unavailable === b.unavailable &&
    a.checked === b.checked
  )
}

const snapshots = new Map<string, ShellCommand>()

/** The command's state now: the very same object for as long as nothing about it changed. */
export function shellCommand(id: string): ShellCommand {
  const next = read(id)
  const previous = snapshots.get(id)
  if (previous && same(previous, next)) return previous
  snapshots.set(id, next)
  return next
}

const listeners = new Set<() => void>()
let detach: (() => void) | null = null

function notify(): void {
  for (const listener of [...listeners]) listener()
}

/**
 * A command's `enabled()` has no way to say "I changed", so it is asked again whenever something it could
 * depend on does: the document, the interface, the run, the registry. One set of subscriptions serves every
 * control; a control draws again only when its answer is another one.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!detach) {
    const stops = [useDoc.subscribe(notify), useUI.subscribe(notify), useRun.subscribe(notify), onCommandsChanged(notify)]
    detach = () => {
      for (const stop of stops) stop()
    }
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && detach) {
      detach()
      detach = null
    }
  }
}

export function useShellCommand(id: string): ShellCommand {
  return useSyncExternalStore(
    subscribe,
    () => shellCommand(id),
    () => shellCommand(id),
  )
}

/**
 * `useShellCommand` for a list whose length may change while the app runs (the views' tabs: a view can be
 * added and taken out, and a hook for each view by name cannot follow that). In the order of the ids: the very
 * same array for as long as no answer in it changed, kept by the control that asks and gone with it.
 */
export function useShellCommands(ids: readonly string[]): readonly ShellCommand[] {
  const answered = useRef<readonly ShellCommand[]>([])
  const read = (): readonly ShellCommand[] => {
    const next = ids.map(shellCommand)
    const last = answered.current
    if (last.length === next.length && last.every((one, index) => one === next[index])) return last
    answered.current = next
    return next
  }
  return useSyncExternalStore(subscribe, read, read)
}

/**
 * Runs a command; when no command with that id exists, does the plain thing instead. A command that exists and
 * is disabled does nothing: its control is greyed, and going round it would undo the reason it gives.
 */
export function runOr(id: string, otherwise: () => void): void {
  if (getCommand(id)) runCommand(id)
  else otherwise()
}
