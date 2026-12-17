import { useSyncExternalStore } from 'react'
import { getCommand, liveChord, onCommandsChanged, runCommand } from '../../commands/registry'

/**
 * How the rail and the layers panel talk to the command registry.
 *
 * Every control that has a command runs that command, so there is one implementation behind the button,
 * the hotkey and the palette. While an id is not registered, the equivalent store action is used instead,
 * which keeps the control working whatever the registry holds.
 */

/**
 * Runs the command `id`; when no such command is registered, runs `fallback` instead.
 * A command that exists but is disabled does nothing, exactly like its hotkey.
 */
export function runOr(id: string, fallback: () => void): void {
  if (getCommand(id)) runCommand(id)
  else fallback()
}

/** The chord a control shows for a command ('Shift+L'), for tooltips and menus: the one that runs it now. Undefined when it has none. */
export function chordOf(id: string): string | undefined {
  return liveChord(id)
}

let registryVersion = 0
onCommandsChanged(() => {
  registryVersion++
})

/**
 * Re-renders the calling component whenever commands are registered, so the shortcuts it shows are
 * right even when a command arrives after the first render.
 */
export function useRegistryVersion(): number {
  return useSyncExternalStore(onCommandsChanged, () => registryVersion)
}
