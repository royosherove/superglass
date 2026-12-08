/**
 * What the pointer is on: the ring's square of a plate (taken hold of, or pressed for the list), the link (a
 * plate's words), or the arrow itself (pressed it is the link too, and it is taken hold of to carry its end).
 */
export type Pointing = 'square' | 'link' | 'arrow'

/** What the rim finds under the pointer, where its plates and its lines were last drawn. */
export interface RimUnder {
  /** The rim arrow it is of. */
  key: string
  on: Pointing
  /** What a press there does, as the canvas says it. */
  words: string
}

/**
 * What the rim shows and says for the pointer: ONLY WHERE IT HAS THE PRESS. The scene's
 * ray test gives the pointer to one thing, the one a press there would be taken by, and the rim's press object
 * says in `hovered` which arrow has it. Where a handle of a selected shape answers before the rim's line
 * (`rimHit.ts`) no arrow has it: the canvas says nothing of the line under the handle, no pointing hand is
 * shown, and what the handle shows is its own.
 */
export function rimPoints(under: RimUnder | null, hovered: string | null): RimUnder | null {
  return under !== null && under.key === hovered ? under : null
}

/**
 * True where what the rim finds under the pointer is an arrow's own line. An arrow ends at a side of its shape,
 * just where that side's connection dot stands, and the arrow is what a person takes hold of there: the stage is
 * told, and the shape's dots step aside for as long as the pointer is on the line (`setOnRimArrow`). A plate's
 * name and square stand beside the shape and keep off its dots by themselves.
 */
export function onArrowLine(under: RimUnder | null): boolean {
  return under?.on === 'arrow'
}
