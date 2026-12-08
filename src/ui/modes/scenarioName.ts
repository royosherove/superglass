import { useSyncExternalStore } from 'react'
import { openScenario } from '../../factory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { scenarioName } from '../factory/scenarios'

/** Which scenario is in hand is the window's choice, and what it is called is the document's: both are watched. */
function watch(listener: () => void): () => void {
  const stops = [useDoc.subscribe(listener), useUI.subscribe(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

function nameNow(): string {
  return scenarioName(openScenario())
}

/** The name of the scenario in hand, as the strip's picker shows it: what "Present" presents. */
export function useScenarioName(): string {
  return useSyncExternalStore(watch, nameNow, nameNow)
}
