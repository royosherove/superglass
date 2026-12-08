/**
 * The words of Simulate's tab that are no command's, in their one place (the pattern of ../whatIfWords.ts). The
 * tab's parts read them here; src/commands/oldTitles.test.ts holds that the app spells each of them once. No
 * import: the file is words.
 */

/** The heading of the part that lists what the scenario expects, each with the run's answer (until 24 November 2026 "Expect"). */
export const SHOULD_REACH = 'What this scenario should reach'

/**
 * What "Compared with" says while the run on the stage is held against no other: the last choice of its list,
 * and the fold's words (until 24 November 2026 "Nothing").
 */
export const NO_OTHER_RUN = 'No other run'

/**
 * The choice under "Work arrives" that keeps the sources sending for the whole run (the owner's row 50; until 25
 * November 2026 "A stream"): what the command "Keep work arriving for the whole run" sets, said after that heading.
 */
export const ARRIVES_WHOLE_RUN = 'For the whole run'
