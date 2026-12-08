/**
 * What a stop of the stage is called while it steps through a scenario: in the playback bar, in the caption
 * before the first stop, in the Story tab and on the storyboard. A step is what a person tells, so a scenario
 * with steps of its own is counted in steps. A scenario with none is stepped through along the work's own
 * path, the diagrams inside shapes too, and those stops are no steps: calling them so said "52 steps" beside
 * "No steps yet.", and the two contradict each other. No import: the file is words.
 */

/** As much of a scenario as the words need. */
interface Told {
  steps?: readonly unknown[]
}

/** One stop and several, as a count names them: "1 step", "12 steps"; "1 stop", "52 stops". */
export interface StopWords {
  one: string
  many: string
}

const STEPS: StopWords = Object.freeze({ one: 'step', many: 'steps' })
const STOPS: StopWords = Object.freeze({ one: 'stop', many: 'stops' })

/**
 * The words for the stops of a scenario: steps where it has steps of its own (a story, or a tour), stops where
 * it has none. The same object for every scenario of a kind, so a component may hold it.
 */
export function stopWords(scenario: Told): StopWords {
  return (scenario.steps?.length ?? 0) > 0 ? STEPS : STOPS
}

/** Where the stage stands among its stops, as a title says it: "Step 3 of 12", "Stop 3 of 52". */
export function stopOf(stop: StopWords, number: number, total: number): string {
  return `${stop.one.charAt(0).toUpperCase()}${stop.one.slice(1)} ${number} of ${total}`
}
