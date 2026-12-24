/**
 * HOW AN ANSWER OF THE READER IS HELD BEFORE ANYTHING OF IT IS BELIEVED, by whoever asked: the page's end of its
 * worker, and the command line's end of its thread. A word of refusal is held against the list of them; everything
 * that is said of a model is read from the head of the stored form, by the form's own test; what is said of the
 * files beside a file is held against the list that was sent.
 */
import type { BesideSaid, ModelRead, ModelRefusal } from './index'
import type { Answer } from './jobs'
import { MODEL_LIMITS, NAME_CUT } from './limits'
import { headOfStored } from './stored'

/** Why an ask was given up with no answer of the reader. */
export type GaveUp = 'too-slow' | 'no-worker' | 'stopped' | 'failed'

/** Every word of a refusal, held against `ModelRefusal` by the compiler: what the worker says in any other word is not handed on. */
const REFUSALS: Record<ModelRefusal, true> = {
  'not-binary-stl': true,
  'cut-short': true,
  empty: true,
  'not-finite': true,
  'not-obj': true,
  'too-many': true,
  'too-fine': true,
  'not-3mf': true,
  'too-large': true,
  'no-faces': true,
  'not-ply': true,
  packed: true,
  elsewhere: true,
  'named-twice': true,
  'not-amf': true,
  'too-slow': true,
  'no-worker': true,
  stopped: true,
  failed: true,
}

/** A refusal as the worker said it, held to its words: a reason that is none of them has failed, a count that is no count is left out. */
function refusalOf(why: unknown, had: unknown): ModelRead {
  if (typeof why !== 'string' || !Object.hasOwn(REFUSALS, why)) return { ok: false, why: 'failed' }
  const counted = typeof had === 'number' && Number.isInteger(had) && had >= 0
  return counted ? { ok: false, why: why as ModelRefusal, had } : { ok: false, why: why as ModelRefusal }
}

/** Whether a name can be said as it came back: it has a letter and is no longer than a name is said, in the letters that are printed, after the sign of a cut where it had more. */
function isSayable(name: unknown): name is string {
  if (typeof name !== 'string') return false
  const letters = name.startsWith(NAME_CUT) ? name.slice(NAME_CUT.length) : name
  return letters.length > 0 && letters.length <= MODEL_LIMITS.nameLetters && Array.from(letters).every((letter) => letter >= ' ' && letter <= '~')
}

/** What the worker said of the files beside a file, held to its form: places of the list of `count` files that was sent, and a few names that can be said. */
function besideSaid(said: BesideSaid, count: number): BesideSaid {
  const took = Array.isArray(said.took) ? Array.from(new Set(said.took.filter((at) => Number.isInteger(at) && at >= 0 && at < count))) : []
  const [missed, twice] = [said.missed, said.twice].map((names) => (Array.isArray(names) ? names.filter(isSayable).slice(0, MODEL_LIMITS.namesMissed) : []))
  return { ...(took.length > 0 ? { took } : {}), ...(missed.length > 0 ? { missed } : {}), ...(twice.length > 0 ? { twice } : {}) }
}

/** What a file gave: the form the worker handed back, with what the form's own head says of it. `beside`: how many files were sent with it. */
export function readOf(outcome: Answer | GaveUp, beside: number): ModelRead {
  if (typeof outcome === 'string') return { ok: false, why: outcome }
  if ('picture' in outcome) return { ok: false, why: 'failed' }
  const said = besideSaid(outcome, beside)
  if ('why' in outcome) return { ...refusalOf(outcome.why, outcome.had), ...said }
  const head = outcome.stored instanceof Uint8Array ? headOfStored(outcome.stored) : null
  return head ? { ok: true, stored: outcome.stored, ...head, ...said } : { ok: false, why: 'failed' }
}
