import { useMemo } from 'react'
import type { WayOn } from '../../../factory/engine/types'
import type { NextStep, WayRow } from './nextStep'
import { nextStepNow, useNextStep } from './nextStepNow'
import { useStory } from './store'

/**
 * The question a press on "Add a step" left because several ways lead on (`useStory.asked`), for as long as it
 * stands: while a press would still get the answer it got, and the tab's rows hold the keyboard (they clear
 * `asked` as it leaves them). The status bar's line (./hint.ts) and the stage card (./AskedOnCard.tsx) read it
 * here, so the two ask, and stop asking, together.
 */

/** What every sentence of the question begins with. */
export const WHERE_TO = 'Choose where the work goes'

export interface Question {
  /** The rows of the ways that count, main way first. */
  ways: readonly WayRow[]
  /** Their names as a sentence lists them: "Slack, Teams or Email". */
  among: string
  /** The row Return takes: the one the ring of the tab's rows stands on. */
  takes: WayRow
}

function read(asked: NextStep | null, ringed: WayOn | null, now: NextStep): Question | null {
  if (asked === null || asked !== now || asked.press.does !== 'choose') return null
  const { ways, among } = asked.press
  return { ways, among, takes: asked.rows.find((row) => row.way === ringed) ?? asked.rows[0] }
}

export function questionNow(): Question | null {
  const { asked, ringed } = useStory.getState()
  return read(asked, ringed, nextStepNow())
}

/** `questionNow()` for a component. */
export function useQuestion(): Question | null {
  const now = useNextStep()
  const asked = useStory((state) => state.asked)
  const ringed = useStory((state) => state.ringed)
  return useMemo(() => read(asked, ringed, now), [asked, ringed, now])
}
