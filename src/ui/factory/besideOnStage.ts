import { cutShort, whyCut } from '../../api/runCut'
import type { RunState } from '../../factory'
import type { FactoryRun, RunOutgrew } from '../../model/types'
import type { ScoreInput } from './simulate/model/score'

/** What a card is handed of the run that the run on the stage is compared with. */
type Beside = Required<Pick<ScoreInput, 'compared' | 'apart'>>

const NOTHING: Beside = { compared: null, apart: null }

/**
 * What a card, a plate or a caption sets beside the run on the stage: what the other run came to under `name`,
 * its record once that is whole and its summary until then and for a kept run. A run that ended too big is no
 * figure to set beside another, whichever of the two it is: then nothing is set beside, and `apart` says why in
 * the sentence that an answer of the API says (src/api/runCut). Nothing where no run is compared.
 */
export function besideOnStage(run: FactoryRun | null, comparing: RunState['comparing'], name: string | null = comparing?.name ?? null): Beside {
  if (run === null || !comparing || name === null) return NOTHING
  const apart = whyApartOnStage(run, comparing)
  return apart === null ? { compared: { ...(comparing.run ?? comparing.summary), name }, apart } : { compared: null, apart }
}

/**
 * Why the two are not set beside each other: the run on the stage first, then the other by its record, or by
 * what its summary says where there is no record. A kept run is named as kept, also where the page worked it
 * out again.
 */
function whyApartOnStage(run: FactoryRun, comparing: NonNullable<RunState['comparing']>): string | null {
  if (cutShort(run)) return whyCut(run.outgrew, 'this')
  const which = comparing.what === 'kept' ? 'kept' : 'beside'
  if (comparing.run !== null) return cutShort(comparing.run) ? whyCut(comparing.run.outgrew, which) : null
  return whyNoFigure(comparing.summary.outgrew, which)
}

/**
 * Why a run that is known by what is kept of it (a kept run, a row of what was tried) is no figure to set beside
 * another: what it outgrew, in the sentence of `which` run it is. Null of a run that outgrew nothing.
 */
export function whyNoFigure(outgrew: RunOutgrew | undefined, which: Parameters<typeof whyCut>[1]): string | null {
  return outgrew === undefined ? null : whyCut(outgrew, which)
}
