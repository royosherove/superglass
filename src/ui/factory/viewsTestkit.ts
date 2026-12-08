import type { FactoryView } from '../../store/uiStore'
import { FACTORY_VIEW_INFO } from './views'

/**
 * For tests alone. Makes a view wait for its card (`needsCard` in ./views.ts): it is then on the strip only from
 * the moment it has registered a card, as the fifth view was while its card was being built.
 *
 * No view of the table waits (the fifth view is in the first paint, as the four
 * are). What the shell, the lifecycle, the registry, the export's switch and Observe's findings do for a view
 * that waits is still built and still held: by tests that make a view wait themselves, with this. Call it before
 * the registry is made (at the head of a test file, or in a `beforeAll` ahead of `registerAllCommands`), since
 * the registry reads the strip when it makes a view's commands. Returns what puts the view back as the table has it.
 */
export function waitForCard(view: FactoryView): () => void {
  const info = FACTORY_VIEW_INFO[view]
  const before = info.needsCard
  info.needsCard = true
  return () => {
    if (before === undefined) delete info.needsCard
    else info.needsCard = before
  }
}
