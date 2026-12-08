/**
 * The words of the setting "how far the rest steps back while a step is lit", said once: the row of the Diagram
 * panel and the three commands of the list read them.
 */
export const STEP_BACK_LABEL = 'While a step is lit'
export const STEP_BACK_HINT = 'How strongly the rest of the drawing is still drawn. Automatic reads the background, so that names stay readable.'
export const AUTOMATIC = 'Automatic'
export const BY_HAND = 'By hand'
/** The slider's own row: its value follows as "47%". */
export const REST_KEEPS = 'The rest keeps'

export const TITLES = {
  auto: 'Step the rest back automatically while a step is lit',
  // "further", not "more": typed "sms" must go on finding the SMS shape first, not the initials of a sentence.
  more: 'Step the rest back further while a step is lit',
  less: 'Step the rest back less while a step is lit',
} as const

/** What a command's row says after its title: where the level stands now. */
export function standsAt(percent: number, byHand: boolean): string {
  return byHand ? `The rest keeps ${percent}%` : `Automatic: the rest keeps ${percent}%`
}

/** Why "more" or "less" has nothing to do: the level is at its end. */
export const AT_ITS_END = { more: 'The rest is as faint as it can be set: 10%', less: 'The rest is as strong as it can be set: 90%' } as const
