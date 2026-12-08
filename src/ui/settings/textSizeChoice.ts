/**
 * How large the words of the window itself are (a way to make the words of the app's own page larger):
 * one of a few named steps, each the page's five text sizes as whole px, so that no letter is
 * drawn between pixels. A person's own choice and not the drawing's: the drawing, its zoom, the words on shapes
 * and every exported file are as they were at every step.
 */

/** The page's five text sizes in px, by the last word of their token (`--text-md`). */
export interface TextSizes {
  xs: number
  sm: number
  md: number
  lg: number
  xl: number
}

/**
 * The steps, smallest first. The first is the usual one and holds the five sizes of src/styles/tokens.css. None
 * is under it: 11 px is the least a word that is read may have. None is over 150: the bars and controls are
 * outgrown there, and the browser's own zoom is the way to more.
 */
export const TEXT_STEPS = [
  { step: '100', said: 'Usual', sizes: { xs: 11, sm: 12, md: 13, lg: 15, xl: 19 } },
  { step: '115', said: '115%', sizes: { xs: 13, sm: 14, md: 15, lg: 17, xl: 22 } },
  { step: '130', said: '130%', sizes: { xs: 14, sm: 16, md: 17, lg: 20, xl: 25 } },
  { step: '150', said: '150%', sizes: { xs: 17, sm: 18, md: 20, lg: 23, xl: 29 } },
] as const satisfies ReadonlyArray<{ step: string; said: string; sizes: TextSizes }>

export type TextStep = (typeof TEXT_STEPS)[number]['step']

/** A person's choice, as this browser keeps it: one object, so that one more field can join it later. */
export interface TextSize {
  step: TextStep
}

/** The size the window opens with. */
export const USUAL: TextSize = { step: TEXT_STEPS[0].step }

const isStep = (kept: unknown): kept is TextStep => TEXT_STEPS.some(({ step }) => step === kept)

/** The choice in what the browser kept, field by field: a step that is missing or unknown is the usual one. */
export function readTextSize(kept: Record<string, unknown> | null): TextSize {
  const step = kept?.step
  return isStep(step) ? { step } : USUAL
}

/** Whether the choice is the size the window opens with. */
export function isUsual(size: TextSize): boolean {
  return size.step === USUAL.step
}

/** The choice `by` places further along the list of steps, or null where the list ends. */
function neighbour(size: TextSize, by: 1 | -1): TextSize | null {
  const next = TEXT_STEPS[TEXT_STEPS.findIndex(({ step }) => step === size.step) + by]
  return next ? { ...size, step: next.step } : null
}

/** One step larger, or null at the largest. */
export function larger(size: TextSize): TextSize | null {
  return neighbour(size, 1)
}

/** One step smaller, or null at the usual size. */
export function smaller(size: TextSize): TextSize | null {
  return neighbour(size, -1)
}

/** The page's five text sizes at a step. */
export function sizesOf(step: TextStep): TextSizes {
  return TEXT_STEPS.find((one) => one.step === step)!.sizes
}

/**
 * A measure of the page, in px, that must grow with the letters it holds: `px` at the usual size, and at a larger
 * step as many times that as the small words are larger, rounded up to a whole pixel.
 */
export function inLetters(px: number, step: TextStep): number {
  return Math.ceil((px * sizesOf(step).sm) / sizesOf(USUAL.step).sm)
}
