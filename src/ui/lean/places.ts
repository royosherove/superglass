import { PLACE_SAYS } from '../../factory/words/leanLines'
import { isBuiltInView } from '../../store/uiStore'
import type { AnyView, FactoryView } from '../../store/uiStore'
import { viewRow, viewTip } from '../factory/viewList'
import { useViewsWithTab } from '../factory/views'

/**
 * The one table of the simple UI's places: the views of AI factory under their own names, in the order of a
 * day's work, and for each the sentence that says what it is for. Nothing else is written here: a place's
 * name, its command, its chord and whether it is offered are its view's, asked of the list of views each time
 * (../factory/viewList.ts) and never copied.
 */
export const PLACES: readonly { view: FactoryView; says: string }[] = (['build', 'observe', 'story', 'simulate', 'bottleneck', 'phases', 'movie'] as const).map((view) => ({ view, says: PLACE_SAYS[view] }))

/** A place as the two lines show it: its view's own name and command, and what it says it is for. */
export interface Place {
  view: AnyView
  name: string
  command: string
  says: string
}

/**
 * What a place says it is for: the place line says it of the open place, and a place's button at a rest of the
 * pointer. One of the table's has the table's sentence; a view that was added says its row's own line, as its
 * tab does in the classic UI. Undefined for a view that has no row.
 */
export function placeSays(view: AnyView): string | undefined {
  const own = PLACES.find((place) => place.view === view)
  if (own) return own.says
  const row = viewRow(view)
  return row && viewTip(row)
}

/** The places that stand, of the views that have a tab: the table's first, in its order, then the added ones as they came. */
export function placesOf(withTab: readonly AnyView[]): Place[] {
  const inOrder: AnyView[] = [...PLACES.map((place) => place.view).filter((view) => withTab.includes(view)), ...withTab.filter((view) => !isBuiltInView(view))]
  return inOrder.flatMap((view) => {
    const row = viewRow(view)
    const says = placeSays(view)
    return row && says !== undefined ? [{ view, name: row.name, command: row.command, says }] : []
  })
}

/** The same for a component: drawn again when a view gets its tab or loses it. */
export function usePlaces(): Place[] {
  return placesOf(useViewsWithTab())
}
