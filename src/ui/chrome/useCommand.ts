import { useSyncExternalStore } from 'react'
import { getCommand, isEnabled, liveChord, onCommandsChanged } from '../../commands/registry'
import { useRun } from '../../factory'
import { bridge } from '../../scene/bridge'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * Live state of one command, for controls that are always on screen (menus are simpler: they read the registry
 * when they open).
 *
 * A command's `enabled()` and `checked()` are plain functions with no way to say "I changed", so the state is
 * re-read whenever anything they could depend on changes: the document, the UI state, the simulation, the run on
 * the stage and its playback, the registry itself. A control re-renders only when the answer is different.
 */
export interface CommandState {
  id: string
  /** False while no command with this id exists: the control should show, disabled. */
  registered: boolean
  /** The registry title, when registered. */
  title: string | undefined
  /** The chord to show, in registry syntax ('Mod+E'), which is what the kit's `shortcut` props take: the one that runs the command now. */
  chord: string | undefined
  /** Registered and currently allowed to run. */
  enabled: boolean
  /** On / off for toggles; undefined when the command does not say. */
  checked: boolean | undefined
}

function read(id: string): CommandState {
  const command = getCommand(id)
  if (!command) return { id, registered: false, title: undefined, chord: undefined, enabled: false, checked: undefined }
  let checked: boolean | undefined
  try {
    checked = command.checked?.()
  } catch {
    checked = undefined
  }
  return {
    id,
    registered: true,
    title: command.title,
    chord: liveChord(id),
    enabled: isEnabled(command),
    checked,
  }
}

function same(a: CommandState, b: CommandState): boolean {
  return (
    a.registered === b.registered &&
    a.title === b.title &&
    a.chord === b.chord &&
    a.enabled === b.enabled &&
    a.checked === b.checked
  )
}

const snapshots = new Map<string, CommandState>()

/**
 * The command's state right now. Returns the very same object for as long as nothing about it changed, which is
 * what lets a control skip re-rendering (and what useSyncExternalStore requires of a snapshot).
 */
export function commandSnapshot(id: string): CommandState {
  const next = read(id)
  const previous = snapshots.get(id)
  if (previous && same(previous, next)) return previous
  snapshots.set(id, next)
  return next
}

const listeners = new Set<() => void>()
let detach: (() => void) | null = null

function notify(): void {
  for (const listener of listeners) listener()
}

/** How long to keep looking for the camera after startup before giving up (frames). */
const SCENE_WAIT_FRAMES = 900

/**
 * The camera rig registers itself on the bridge without touching any store, and commands such as "Zoom to fit"
 * may be disabled until it has. Watch for that one moment so the view controls do not start out greyed and
 * stay that way until something unrelated changes.
 */
function watchForScene(): () => void {
  if (bridge.camera || typeof requestAnimationFrame === 'undefined') return () => {}
  let frames = 0
  let handle = 0
  const tick = () => {
    if (bridge.camera) {
      notify()
      return
    }
    if (++frames < SCENE_WAIT_FRAMES) handle = requestAnimationFrame(tick)
  }
  handle = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(handle)
}

function attach(): () => void {
  const stops = [
    useDoc.subscribe(notify),
    useUI.subscribe(notify),
    useSim.subscribe(notify),
    useLoopsAlone.subscribe(notify),
    // Ten times a second while a run plays (the playhead is published that often): a handful of cheap reads.
    useRun.subscribe(notify),
    onCommandsChanged(notify),
    watchForScene(),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}

/** One set of store subscriptions is shared by every control, however many there are. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!detach) detach = attach()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && detach) {
      detach()
      detach = null
    }
  }
}

export function useCommand(id: string): CommandState {
  return useSyncExternalStore(subscribe, () => commandSnapshot(id))
}

/**
 * The chord that a control shows for a command (`liveChord`: of its chords the one that runs it now), read again
 * whenever the registry tells its listeners, so that a shown key never outlives a change of what the keys do.
 */
export function useLiveChord(id: string): string | undefined {
  return useSyncExternalStore(
    onCommandsChanged,
    () => liveChord(id),
    () => undefined,
  )
}
