import { changedInWords } from '../../api/copySaid'
import type { ChangedHere } from '../../model/copyNote'
import type { Stays, StaysWhy } from '../../model/followCopy'
import { count } from '../wrap/words'
import { cutName, inMarks } from './copyNames'

/** What the window of "Bring the copy up to date…" says, and what is said after it. Pure. */

export const READING_ORIGINAL = 'Reading the original…'
export const KEEP_HERE = 'Keep what is here'
export const TAKE_ORIGINAL = 'Take the original'
export const CANCEL = 'Cancel'
export const CLOSE = 'Close'
export const BRING = 'Bring up to date'
export const COPY_GONE = 'The copy is no longer in this drawing. Nothing was changed.'
export const NOT_BROUGHT = 'The copy could not be brought up to date. Nothing was changed.'
export const LOOKS_STAY = 'Places and colours given here stay.'

export const updateTitle = (original: string): string => `Bring the copy of ${inMarks(original)} up to date`
export const originalGone = (original: string): string => `Your workspace has no diagram ${inMarks(original)} any more. The copy stays as it is.`
export const originalUnread = (original: string): string => `${inMarks(original)} could not be read. The copy stays as it is.`
export const phaseGone = (original: string, phase: string): string => `The copy shows ${inMarks(original)} as of its phase ${inMarks(phase)}, which it no longer has. The copy stays as it is.`
export const holdsThis = (original: string): string => `${inMarks(original)} holds a copy of this drawing, so each would grow at every update. The copy stays as it is.`

export const isItself = (original: string): string => `This drawing is ${inMarks(original)} itself. The copy stays as it is.`

/** How many of the names of a list are shown. */
const NAMES = 5

/** The first names of a list, and how many more there are; empty where there is none. */
export function firstNames(names: readonly string[]): string {
  const told = names.filter((name) => name !== '')
  if (told.length === 0) return ''
  const more = told.length - NAMES
  return `${told.slice(0, NAMES).map(cutName).join(', ')}${more > 0 ? ` and ${more} more` : ''}`
}

const WHY: Record<StaysWhy, (of: string) => string> = {
  both: () => 'changed in both',
  goneThere: (of) => `changed here, gone from ${inMarks(of)}`,
  goneHere: (of) => `taken out here, changed in ${inMarks(of)}`,
  twice: () => 'added in both, stays as here',
  inside: (of) => `changed inside here, gone from ${inMarks(of)}`,
  unknown: (of) => `not as in ${inMarks(of)}`,
  noShape: () => 'joins a shape that is not here, left out',
}

const SORT: Record<Stays['sort'], string> = { shape: 'Shape', connector: 'Connector', loop: 'Loop', sankey: 'Sankey', layer: 'Layer', view: 'Saved view', diagram: 'Name of the diagram' }

/** A row of the list of what was changed in both. */
export function bothRow({ why, sort, name }: Pick<Stays, 'why' | 'sort' | 'name'>, original: string): string {
  const what = sort === 'shape' && name !== '' ? `${inMarks(name)}` : `${SORT[sort]}${name === '' ? '' : ` ${inMarks(name)}`}`
  return `${what}: ${WHY[why](original)}`
}

export const bothHeading = (original: string): string => `Changed here and in ${inMarks(original)}`

/** What the choice of the original does to what nobody changed there; undefined where it does nothing to it. */
export function alsoLost(lost: ChangedHere): string | undefined {
  const what = changedInWords(lost)
  return what === undefined ? undefined : `This also undoes what was changed here alone: ${what}.`
}

/** A diagram that no shape opens any more. */
export interface InsideGone {
  name: string
  shapes: number
}

/**
 * What was drawn or changed here and goes with a shape that the original has no more; undefined where nothing does.
 * `along`: the connectors and loops that joined such a shape. `inside`: the diagrams that nothing opens then. `gone`:
 * it is said after the update.
 */
export function goesToo(along: ReadonlyArray<Pick<Stays, 'sort' | 'name'>>, inside: readonly InsideGone[], gone = false): string | undefined {
  const loops = along.filter(({ sort }) => sort === 'loop').length
  const within = inside.reduce((sum, { shapes }) => sum + shapes, 0)
  const what = [
    ...(inside.length > 0 ? [`${count(inside.length, 'diagram')} with ${count(within, 'shape')}`] : []),
    ...(along.length > loops ? [count(along.length - loops, 'connector')] : []),
    ...(loops > 0 ? [count(loops, 'loop')] : []),
  ].join(', ')
  if (what === '') return undefined
  const names = firstNames([...inside, ...along].map(({ name }) => name))
  return `Drawn or changed here, and ${gone ? 'gone' : 'goes'} too: ${what}${names === '' ? '' : ` (${names})`}.`
}

/** What stays though it is not as in the original, where nobody has to choose. */
export function staysHere(here: ChangedHere): string {
  const what = changedInWords(here)
  return what === undefined ? LOOKS_STAY : `Changed here alone, and stays: ${what}. ${LOOKS_STAY}`
}

export function nothingNew(original: string, here: ChangedHere): string {
  const what = changedInWords(here)
  return what === undefined ? `The copy is as ${inMarks(original)} is now.` : `Nothing in ${inMarks(original)} is new. Changed here, and stays: ${what}.`
}

/** The place that names the diagram inside a shape, where that is a copy. */
export function copyLine(original: string, part: boolean, changed: ChangedHere | undefined): string {
  const what = changed && changedInWords(changed)
  return `${part ? 'Part of a copy' : 'A copy'} of ${inMarks(original)}.${what === undefined ? '' : ` ${what} changed here.`}`
}

export interface BroughtTold {
  original: string
  came: ChangedHere
  went: ChangedHere
  taken: ChangedHere
  /** New shapes that lie on one that stood here: the names of the two. */
  onAnother: ReadonlyArray<readonly [lies: string, on: string]>
  /** What of this drawing's own went along (`goesToo`). */
  goneToo?: string
  filesLeft?: number
  picturesLeft?: number
  undo?: string
}

/** After a copy was brought up to date: what came, what went, what to look at, and the way back. */
export function broughtSaid({ original, came, went, taken, onAnother, goneToo, filesLeft = 0, picturesLeft = 0, undo }: BroughtTold): string {
  const parts = ([[came, 'new'], [went, 'gone'], [taken, 'changed']] as const).flatMap(([what, how]) => {
    const words = changedInWords(what)
    return words === undefined ? [] : [`${words} ${how}`]
  })
  const lies = onAnother.length === 0 ? [] : [onAnother.length === 1 ? `${inMarks(onAnother[0][0])} is new and lies on ${inMarks(onAnother[0][1])}: move one of them.` : `${onAnother.length} new shapes lie on shapes that stood here: move them.`]
  const left = filesLeft + picturesLeft
  return [
    parts.length === 0 ? `The copy of ${inMarks(original)} stays as it is here.` : `Brought the copy of ${inMarks(original)} up to date: ${parts.join(', ')}.`,
    ...(goneToo === undefined ? [] : [goneToo]),
    ...lies,
    ...(left === 0 ? [] : [`${left === 1 ? '1 file or picture' : `${left} files and pictures`} did not come along: the drawing has no room for more.`]),
    `${undo ?? 'Undo'} brings it back as it was.`,
  ].join(' ')
}
