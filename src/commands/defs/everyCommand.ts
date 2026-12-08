import type { FactoryView } from '../../store/uiStore'
import { registerFactoryView } from '../../ui/factory/slots'
import { registerViewCommands } from './factory'
import type { ViewCommandDef } from './factory'
import { registerAllCommands } from './index'

/** Each view's `commands.ts`, by its path. */
const MODULES = import.meta.glob<Record<string, unknown>>('../../ui/factory/{build,story,simulate,observe,bottleneck}/commands.ts')

/**
 * The real registry for a test that reads every command of the app: the app's own commands, then the five views'
 * own as the views register them (the lists of src/ui/factory/<view>/commands.ts). Bottleneck is offered from the
 * moment it has registered a card (src/ui/factory/views.ts, `viewHasTab`): here it has one, as in the app. A
 * test file that calls this stands in for the export, the persistence and the stage's interaction first
 * (./standIns.ts), as it does for `registerAllCommands`.
 */
export async function registerEveryCommand(): Promise<void> {
  registerAllCommands()
  registerFactoryView('bottleneck', { Card: () => null })
  for (const [path, load] of Object.entries(MODULES)) {
    const view = path.split('/').at(-2) as FactoryView
    const make = (await load())[`${view}Commands`] as () => ViewCommandDef[]
    registerViewCommands(view, make())
  }
}
