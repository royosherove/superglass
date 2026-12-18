/**
 * The parts of what a shape has, by id, and the right bar's word for each. THIS FILE IMPORTS NOTHING, so that every
 * section may read it, those of other folders too, and no module imports in a circle. The list itself (which part
 * is there for which shapes, and the fields of each) is shapeParts.tsx.
 */

/** Each part's id, as `data-part` says it on the element round the part's fields. In the right bar's order. */
export const PART = {
  explain: 'explain',
  needs: 'needs',
  decisions: 'decisions',
  run: 'run',
  about: 'about',
  file: 'file',
  name: 'name',
  colours: 'colours',
  linked: 'linked',
  inside: 'inside',
  geometry: 'geometry',
  placement: 'placement',
  flow: 'flow',
  amounts: 'amounts',
} as const

export type PartId = keyof typeof PART

/** Which of the two views draws a part: the right bar, or the dialog of a shape's options. */
export type PartView = 'bar' | 'dialog'

/** Whether a view draws a part: both draw a part that names no view; a part that names one is drawn by that one alone. */
export const drawnBy = (view: PartView, only: PartView | undefined): boolean => (only ?? view) === view

/** The name and the colours stand under one title in the right bar. */
const LOOK = 'Look'

/**
 * The right bar's title over each part, which both views show. The explanation's and the decisions' are words of
 * their own folders (the list reads them there).
 */
export const PART_TITLE = {
  needs: 'What it needs',
  run: 'In a run',
  about: 'About it',
  file: 'File',
  name: LOOK,
  colours: LOOK,
  linked: 'Linked diagram',
  inside: 'Diagram inside',
  geometry: 'Position and size',
  placement: 'Layer',
  flow: 'Data flow',
} as const

/** The style of an element that only wears `data-part` round a part's fields: it takes no box, so the layout round the fields is as it was. */
export const PART_MARK = { display: 'contents' } as const
