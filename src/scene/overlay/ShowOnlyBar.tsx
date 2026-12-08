import { useSyncExternalStore } from 'react'
import { getCommand, onCommandsChanged, runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button } from '../../ui/kit'
import { shownCount, showOnlyText } from './showOnly'

/**
 * Says on the stage that "show only" is on (docs/ARCHITECTURE.md §4.17): a diagram with most of its shapes out
 * of sight looks like a diagram that has lost them, so the stage says how many are showing and offers the way
 * back. It sits at the top of the stage, clear of the view bar and the flow bar along the bottom, and the
 * selection toolbar is kept out of its band for as long as it is up (overlay.css), so nothing lands on the button.
 *
 * It speaks only of a set a person holds (`useUI.shownBy` is 'person': the command, the agent). A story that
 * builds the factory up part by part holds the set while it is told (docs/design/ai-factory-spec.md, 6.2 and
 * 6.6): the parts that are not on the stage yet are the telling, nothing was put out of sight, and a bar over
 * every step would be the app arguing with the story. So while `shownBy` is 'story' nothing is drawn, and the
 * band is given up with the bar. Once a person shows only a selection of their own, the set is theirs and the
 * bar is back.
 */

const SHOW_ALL = 'view.showAll'

/** The command's own first key, so the button can never name a key that does nothing. */
function showAllKey(): string | undefined {
  return getCommand(SHOW_ALL)?.keys?.[0]
}

function showEverything(): void {
  // The command says what happened in its own words. Should it be missing or refuse, the shapes still come back:
  // a button that says "Show everything" must never leave them hidden.
  if (!runCommand(SHOW_ALL) || useUI.getState().shownNodeIds !== null) useUI.getState().showOnly(null)
}

export function ShowOnlyBar({ hidden = false }: { hidden?: boolean }) {
  const shownIds = useUI((s) => s.shownNodeIds)
  const byStory = useUI((s) => s.shownBy === 'story' || s.shownBy === 'phase')
  const showUI = useUI((s) => s.showUI)
  // Two plain numbers, so a shape being dragged does not redraw the bar: only a count changing does.
  const there = useUI((s) => s.phaseHolds?.shapes ?? null)
  const shown = useDoc((s) => shownCount(s.doc.nodes, shownIds, there)?.shown ?? 0)
  const total = useDoc((s) => shownCount(s.doc.nodes, shownIds, there)?.total ?? 0)
  // Commands are registered as the app starts, possibly after this is first drawn.
  const shortcut = useSyncExternalStore(onCommandsChanged, showAllKey, showAllKey)

  if (shownIds === null || byStory || !showUI || hidden) return null

  return (
    <div className="so-shown" role="group" aria-label="Show only" data-testid="show-only-bar">
      <span className="so-shown__count" role="status">
        {showOnlyText({ shown, total })}
      </span>
      <Button size="sm" shortcut={shortcut} onClick={showEverything} data-testid="show-everything">
        Show everything
      </Button>
    </div>
  )
}
