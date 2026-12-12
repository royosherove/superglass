import { useUI } from '../store/uiStore'
import type { AppMode } from '../store/uiStore'
import type { CommandDef } from './meta'

/**
 * The two interfaces, as commands see them (docs/design/ai-factory-core.md, 1.5 and 7.1).
 *
 * Basic's data flow commands run only in Basic and the AI factory's commands only in AI factory, and the two
 * sets share their keys: Space plays the data flow in Basic and the scenario in AI factory. The registry runs the
 * first enabled command bound to a chord, so all it takes is that the two are never enabled together, which is
 * what `onlyIn` sees to.
 */

/** What a data flow command says in the AI factory interface. */
export const BASIC_ONLY = 'Data flow belongs to the Basic interface'
/** What a command of the AI factory interface says in Basic. */
export const FACTORY_ONLY = 'This belongs to the AI factory interface'

export function inFactory(): boolean {
  return useUI.getState().appMode === 'factory'
}

/**
 * The same commands, each of them enabled only in one interface. In the other one it is greyed and says which
 * interface it belongs to; in its own it is enabled when it says it is, and gives its own reason when it is not.
 */
export function onlyIn(mode: AppMode, defs: readonly CommandDef[]): CommandDef[] {
  const elsewhere = mode === 'basic' ? BASIC_ONLY : FACTORY_ONLY
  const here = () => useUI.getState().appMode === mode
  return defs.map((def) => {
    const { enabled, meta } = def
    const reason = meta?.unavailable
    return {
      ...def,
      enabled: () => here() && (enabled ? enabled() : true),
      meta: {
        ...meta,
        only: mode,
        unavailable: () => (here() ? (typeof reason === 'function' ? reason() : reason) : elsewhere),
      },
    }
  })
}
