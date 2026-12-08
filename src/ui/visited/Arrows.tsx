import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import type { By } from '../../visited/history'
import { PAIR, TITLE } from '../../visited/words'
import { useShellCommand } from '../factory/useShellCommand'
import { IconButton } from '../kit'
import { pressed, VISITED } from './commands'
import { outlook } from './go'
import { useVisited } from './store'
import './visited.css'

const ICON: Record<By, typeof ArrowLeft> = { back: ArrowLeft, forward: ArrowRight }

/** Everything an arrow's words follow: the places, the drawing, what is highlighted and shown, a tutorial. */
function onOutlookChanged(listener: () => void): () => void {
  const stops = [useVisited.subscribe(listener), useDoc.subscribe(listener), useUI.subscribe(listener), useTutorial.subscribe(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/**
 * One of the two arrows. Lit, it says where a press goes ("Go back to “Webhook”") with the command's key.
 * Greyed, it says why after its name; it is greyed for a person and not disabled for the browser, so that Tab
 * and a resting pointer still reach it and its tooltip, and a press says the reason once and does nothing else.
 * While no command is registered it is there and does nothing.
 */
function Arrow({ by }: { by: By }) {
  // Where a press goes changes without the command turning on or off (a visit is taken a task after the
  // selection changed; off the place "Go back" goes to the place itself), so the arrow follows its own words.
  const goes = useSyncExternalStore(onOutlookChanged, () => outlook(by).says)
  const command = useShellCommand(VISITED[by])
  const off = !command.registered || !command.enabled
  const why = command.unavailable
  const Icon = ICON[by]
  return (
    <IconButton
      icon={<Icon />}
      label={off ? (why ? `${TITLE[by]}. ${why}` : TITLE[by]) : goes}
      shortcut={command.chord}
      aria-disabled={off || undefined}
      data-command={VISITED[by]}
      onClick={() => pressed(by)}
    />
  )
}

/** The two arrows, for whatever holds the pair: AI factory's strip (below), Basic's corner (./Corner.tsx). */
export function ArrowPair() {
  return (
    <>
      <Arrow by="back" />
      <Arrow by="forward" />
    </>
  )
}

/**
 * "Go back" and "Go forward" between the places a person visited, as a browser's two arrows: in AI factory's
 * strip of views directly after the tabs, which end at the same place in every view, so the pair stands still
 * under a pointer that presses again.
 */
export function VisitedArrows() {
  return (
    <div className="visited-arrows visited-arrows--strip" role="group" aria-label={PAIR}>
      <ArrowPair />
    </div>
  )
}
