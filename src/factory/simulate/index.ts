/**
 * Simulate's pure half (docs/design/ai-factory-spec.md, 10.3, 10.5, 10.6, 10.9 and 10.10): the verdict of a run
 * and what a what-if changed, the shape to change, what the card offers to try, the card as data, a change in
 * words, the ready-made what-ifs by name, and the results as text. Pure: no React, no three.js, no store, so
 * the server imports it.
 *
 * This file is the published face of the code that stands under `src/ui/factory/simulate/model/` in this wave
 * (the one place where a pure folder imports from `src/ui/**`; those files import the
 * model, the engine, the words and the findings and nothing else, which `index.test.ts` holds them to). Every
 * name answers with the real function of that folder: nothing here is a stand-in any more.
 */
export type * from './types'

/* ------------------------------------------------------------- the sentences (10.5) */

// `verdict(run, graph, reader, was?)`: `was` is the run it is compared with, a record or a kept run's totals and
// shapes (`Pick<FactoryRun, 'totals' | 'stations'>`).
export { fellBehindIn, keepLoadOffered, notes, shapeToChange, thingsToTry, verdict, verdictText, whatChanged } from '../../ui/factory/simulate/model/verdict'
// The three rules of `thingsToTry`, each by itself, and two sentences the Bottleneck view takes and never writes
// again (ai-factory-toc.md, T5.2 and T9.5; `pushSentence`, for "Send more work until it no longer keeps up").
export { nothingMoreWords, pushSentence, tryAllHours, tryLetGo, tryOneMore } from '../../ui/factory/simulate/model/verdict'
// How a shape is named in a sentence of this folder ("Coding agent, inside: Tool call"), for whoever says a
// verdict's shape again: the count over many lucks (the feature "lucks").
export { shapeName } from '../../ui/factory/simulate/model/verdict'

/* ----------------------------------------------------------------- the card (10.3) */

export { scorecard } from '../../ui/factory/simulate/model/score'
export type { CardVerdict, Scorecard, ScoreInput, ScoreRow } from '../../ui/factory/simulate/model/score'
export { expectations } from '../../ui/factory/simulate/model/expect'
export type { Expectation } from '../../ui/factory/simulate/model/expect'
export { numbersNobodySet } from '../../ui/factory/simulate/model/numbers'

/* ----------------------------------------------------------------- what-ifs (10.6) */

export { describeChange, describeChangeHere, whatIfLines, whatIfName, workWords } from '../../ui/factory/simulate/model/words'
export { adoptPatches, inForce, keepInScenario, skipSet, whatIfOf, whatIfsOf } from '../../ui/factory/simulate/model/whatIf'
export type { InForce, Target } from '../../ui/factory/simulate/model/whatIf'
export { expand, expandPreset, FACTORY_PRESETS, offerOf, offersFor } from '../../ui/factory/simulate/model/presets'
export type { Offer, Preset } from '../../ui/factory/simulate/model/presets'

/* ------------------------------------------------------- on the stage (10.6, T9.5) */

// The one plate of a what-if: "What if" over the change as it reads on the shape or connector it changes most.
export { whatIfPlate } from '../../ui/factory/simulate/model/plates'
export type { PlateInput } from '../../ui/factory/simulate/model/plates'

/* ------------------------------------------------------------------- as text (10.9) */

// `waitedMostText(run, graph)`: the block "Where it waited most" of a run, by itself.
export { headline, resultsText, waitedMostText } from '../../ui/factory/simulate/model/text'
