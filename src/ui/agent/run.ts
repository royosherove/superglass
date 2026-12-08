import { useSyncExternalStore } from 'react'
import { getCommand, isSingleKey, onCommandsChanged, singleKeysEnabled } from '../../commands/registry'

/**
 * The primary chord of a command ('Mod+J'), for the tooltips of the panel's own controls. Follows the registry,
 * so a command that is registered after the first render still shows its keys.
 */
export function useCommandChord(id: string): string | undefined {
  return useSyncExternalStore(onCommandsChanged, () => getCommand(id)?.keys?.[0])
}

/**
 * The chord of a command that works with the keys as they are set: its first one, or, while single-character
 * shortcuts are switched off ("Use single-key shortcuts", which also silences Shift with one character), the
 * first that is not one. For the controls of the AI factory interface, which show a chord only when pressing it
 * would do something (as the strip and the playback bar do: `workingChord` in src/ui/factory/useShellCommand.ts).
 * Follows the registry, so the keys change the moment the single-character shortcuts are switched.
 */
export function useWorkingChord(id: string): string | undefined {
  return useSyncExternalStore(onCommandsChanged, () => {
    const keys = getCommand(id)?.keys ?? []
    return singleKeysEnabled() ? keys[0] : keys.find((key) => !isSingleKey(key))
  })
}
