import { defaultShapeTheme } from '../../art/registry'
import { phasesFixture } from '../../model/phasesFixture'
import { applyShapeTheme } from '../../model/themes'
import type { ArchDocument } from '../../model/types'
import { background } from '../palette'

/**
 * "Ticket to pull request in three phases": one line as it is today, in a pilot and at scale (model/phases.ts).
 * Today a ticket goes to Build, to Review and to a person who deploys by hand; with "Pilot" a reviewer agent
 * comes in between Build and Review; with "Scale" a pipeline takes over the deploy and Review has six at once.
 *
 * It IS the drawing the tests of phases read (model/phasesFixture.ts, the one writer), on the examples' paper
 * and in the shape theme it is asked for.
 */
export function ticketInThreePhases(theme?: string): ArchDocument {
  const doc = phasesFixture()
  doc.settings.background = background('blueprint')
  return applyShapeTheme(doc, theme ?? defaultShapeTheme())
}
