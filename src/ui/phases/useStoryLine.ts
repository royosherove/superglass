import { useMemo } from 'react'
import { openScenario } from '../../factory/runStore'
import type { Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { storyMisfit } from './story'
import type { StoryMisfit } from './story'

/**
 * What is said of the story in hand as of a phase (./story.ts), for the bar and for the plate before a room:
 * worked out again only when what it reads has changed (not at every move of a shape). Null: the story can be told,
 * or the person is in Basic, which shows no story.
 */
export function useStoryLine(phase: Phase | undefined): StoryMisfit | null {
  const storyShown = useUI((s) => s.appMode === 'factory')
  const storyId = useUI((s) => s.scenarioId)
  const phases = useDoc((s) => s.doc.phases)
  const factory = useDoc((s) => s.doc.factory)
  const edges = useDoc((s) => s.doc.edges)
  const marks = useDoc((s) => Object.values(s.doc.nodes).map((node) => `${node.id}:${node.phase ?? ''}:${node.until ?? ''}`).join())
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- `storyId`, `phases`, `factory`, `edges` and `marks` are what the line reads of the two stores: it is worked out again when one of them changes, not at every move of a shape.
  return useMemo(() => (phase && storyShown ? storyMisfit(useDoc.getState().doc, phase, openScenario().id) : null), [phase, storyShown, storyId, phases, factory, edges, marks])
}
