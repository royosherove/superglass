import { onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { holdRoadmapNumbers } from './numbers'
import { mountOnBar } from './onBar'
import { showRoadmap } from './show'
import { NOT_WHILE_PRESENTING, SHOW_HINT, SHOW_KEYWORDS, SHOW_TITLE } from './words'

/**
 * The roadmap's one command, with no chord: it opens the sheet (./RoadmapSheet.tsx), or brings the table up where
 * a place shows it in the sheet's stead (./show.ts), and on a drawing with no phases says so. Before a room the sheet is not the place (it covers the drawing): the command rests there.
 * It is AI factory's, where a run gives a phase its numbers: in Basic it is grey and says so.
 */

export function roadmapCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: 'roadmap.show',
      title: SHOW_TITLE,
      group: 'View',
      keywords: SHOW_KEYWORDS,
      run: showRoadmap,
      enabled: () => !useUI.getState().presenting,
      meta: { hint: SHOW_HINT, unavailable: NOT_WHILE_PRESENTING },
    },
  ])
}

// From the moment the commands are there: the numbers of every phase are kept right (./numbers.ts says while
// what), and the roadmap's parts stand on the phases' bar.
holdRoadmapNumbers()
mountOnBar()
