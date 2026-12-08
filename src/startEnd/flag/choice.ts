/**
 * A person's own choice of how the start and end flags look and move: what Settings offers, what each choice is
 * called there, and the defaults. Pure: who keeps it in the browser is `src/ui/settings/startEndChoices.ts`. The
 * designation of a shape as a start or an end is the drawing's; this is the look, and it is the person's.
 */

import { MARK_COLOURS } from '../../workMark/colours'
import type { FlagSize } from './forms'

/** A choice of a row, with the words Settings says for it. */
export interface Named<T extends string> {
  value: T
  label: string
}

export type Shown = 'always' | 'never'
export type Motion = 'still' | 'little' | 'always'
export type StartLook = 'play' | 'plain'
export type EndLook = 'chequered' | 'square'

export const SHOWN: readonly Named<Shown>[] = [
  { value: 'always', label: 'Always' },
  { value: 'never', label: 'Never' },
]

export const MOTIONS: readonly Named<Motion>[] = [
  { value: 'still', label: 'Still' },
  { value: 'little', label: 'Waves a little' },
  { value: 'always', label: 'Keeps waving' },
]

export const START_LOOKS: readonly Named<StartLook>[] = [
  { value: 'play', label: 'Flag with a play sign' },
  { value: 'plain', label: 'Plain flag' },
]

export const END_LOOKS: readonly Named<EndLook>[] = [
  { value: 'chequered', label: 'Chequered' },
  { value: 'square', label: 'Stop square' },
]

/**
 * The start cloth's colours: four of the colours a mark is offered (src/workMark/colours.ts, a set made to be
 * told apart without red against green), named and coloured from there. Never its brick red: the app's marks
 * of trouble are red.
 */
const START_COLOUR_IDS = ['green', 'sky', 'orange', 'pink'] as const
export type StartColour = (typeof START_COLOUR_IDS)[number]

const swatchOf = (colour: StartColour) => MARK_COLOURS.find((swatch) => swatch.id === colour)!

export const START_COLOURS: readonly Named<StartColour>[] = START_COLOUR_IDS.map((value) => ({ value, label: swatchOf(value).name }))

/** The colour a start cloth is painted in. */
export function clothColour(colour: StartColour): string {
  return swatchOf(colour).color
}

/** "Size" is the MOST a flag may be: under it the size follows the room its shape has (./forms.ts). Small is a person's own choice only. */
export const SIZES: readonly Named<FlagSize>[] = [
  { value: 'large', label: 'Large' },
  { value: 'medium', label: 'Medium' },
  { value: 'small', label: 'Small' },
]

export interface FlagChoice {
  shown: Shown
  motion: Motion
  start: StartLook
  end: EndLook
  size: FlagSize
  colour: StartColour
}

export const DEFAULT_CHOICE: FlagChoice = Object.freeze({ shown: 'always', motion: 'little', start: 'play', end: 'chequered', size: 'large', colour: 'green' })

/** What was kept for a field where it is one of the field's choices, else the field's default. */
function one<T extends string>(kept: unknown, offered: readonly Named<T>[], fallback: T): T {
  return offered.find((choice) => choice.value === kept)?.value ?? fallback
}

/**
 * The choice from what a browser kept, read field by field: a field that is missing, or holds something no row
 * offers, is its default and costs the other fields nothing.
 */
export function readChoice(kept: Record<string, unknown> | null): FlagChoice {
  return {
    shown: one(kept?.shown, SHOWN, DEFAULT_CHOICE.shown),
    motion: one(kept?.motion, MOTIONS, DEFAULT_CHOICE.motion),
    start: one(kept?.start, START_LOOKS, DEFAULT_CHOICE.start),
    end: one(kept?.end, END_LOOKS, DEFAULT_CHOICE.end),
    size: one(kept?.size, SIZES, DEFAULT_CHOICE.size),
    colour: one(kept?.colour, START_COLOURS, DEFAULT_CHOICE.colour),
  }
}

/** Whether every field of a choice is its default. */
export function isDefaultChoice(choice: FlagChoice): boolean {
  return (Object.keys(DEFAULT_CHOICE) as (keyof FlagChoice)[]).every((field) => choice[field] === DEFAULT_CHOICE[field])
}
