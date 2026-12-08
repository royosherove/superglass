import type { ArchDocument } from '../model/types'
import type { StepSpec } from '../samples/builder'
import type { Street } from './street'

/**
 * What a pattern, a part and a reference factory are: a gallery of patterns with parameters,
 * with reference factories by industry and size and blocks that can be inserted.
 *
 * A PATTERN is a maker with a few questions: answer them and it draws a factory that runs. It is parts in a
 * row; a PART laid alone is a block. A REFERENCE FACTORY is data somebody signed: answers to a pattern's
 * questions, or a drawing of their own. Everything is made through `makeFrom` (make.ts), and every sentence a
 * person or an agent reads of it is in words.ts.
 */

/** What one question is answered with: a number, one choice by its id, or several choices by their ids. */
export type Answer = number | string | readonly string[]

/** The answers to a pattern's questions, by the question's id. */
export type Answers = Readonly<Record<string, Answer>>

/** One thing a question offers. */
export interface Choice {
  id: string
  /** As a person reads it in the list of what may be answered. */
  name: string
  hint?: string
  /** Its clause in the sentence of the made drawing: "an agent reviews first and a person the rest". */
  says: string
}

interface Asked {
  id: string
  /** The question, a sentence that ends with "?". */
  ask: string
  hint?: string
  /**
   * False while the other answers leave this one nothing to shape (how many people review, when no person
   * reviews or approves): its clause is then left out of the made drawing's sentence. Left out: it always shapes.
   */
  shapes?: (answers: Answers) => boolean
}

interface NumberQuestion extends Asked {
  kind: 'number'
  usual: number
  least: number
  most: number
  step: number
  /** What the number counts, beside the field: "a day". */
  unit: string
  /** Its clause in the sentence of the made drawing: "40 tickets a day". It is handed the other answers: a number's clause may follow them. */
  says: (value: number, answers: Answers) => string
}

interface OneQuestion extends Asked {
  kind: 'one'
  usual: string
  choices: readonly Choice[]
}

interface SeveralQuestion extends Asked {
  kind: 'several'
  usual: readonly string[]
  choices: readonly Choice[]
}

export type Question = NumberQuestion | OneQuestion | SeveralQuestion

/** How many questions a pattern may ask: one that needs more is two patterns. */
export const MOST_QUESTIONS = 7

export interface Pattern {
  id: string
  name: string
  /** One sentence. */
  about: string
  questions: readonly Question[]
  /** The ids of its parts, in the order of the row. */
  parts: readonly string[]
  /** Draws the factory for answers that `readAnswers` has read: every question answered, each as offered. */
  make: (answers: Answers, theme?: string) => ArchDocument
}

/** A shape work goes on from, with the outcome it waits for where it has one. */
export interface WayOn {
  from: string
  on?: string
}

/** An outcome that sends work back: the shape it leaves, and the part whose way in it returns to. */
export interface WayBack {
  from: string
  on: string
  /** A part's id. */
  to: string
}

/**
 * Where a part meets what stands round it. The shapes are named by the keys the part laid them with; in a
 * block's document (`blockDocument`) by that document's ids.
 */
export interface Joints {
  /** The shape work comes in at. A part that only makes work, or that is only used, has none. */
  in?: string
  outs: readonly WayOn[]
  backs: readonly WayBack[]
  /** The shapes another part calls or holds while it works. */
  uses?: readonly string[]
}

/** What a part answers when it is laid: its joints, and its steps of the story. */
export interface Ways extends Joints {
  /**
   * The first step is the part's arrival: a caption at its way in, with no hop (a part cannot name a join it
   * did not lay). Whoever joins the part gives that step the join's hop.
   */
  steps: readonly StepSpec[]
}

export interface Part {
  id: string
  name: string
  /** One sentence. */
  about: string
  /** What a person would type to find it: "review gate", "approval". */
  words: readonly string[]
  /** The ids of the questions that shape it; never one that decides whether it stands. */
  questions: readonly string[]
  /** It only makes work: nothing comes in. */
  startsWork?: true
  /** The part that uses it, for a part that work does not travel. */
  usedBy?: string
  /** Lays its shapes and its own connectors on the street, and answers how it joins and what it tells. */
  lay: (street: Street, answers: Answers) => Ways
}

/** One part alone, as a document of its own with a scenario of its steps: a block. */
export interface Block {
  doc: ArchDocument
  ways: Joints
}

/** What every reference factory says of itself, whichever kind it is. */
interface Signed {
  id: string
  name: string
  industry: string
  size: string
  /** One sentence. */
  about: string
  /** The signer's own sentences: shown as theirs, checked by nothing. */
  notes: readonly string[]
  signedBy: string
  /** The day it was signed, as `2026-11-27`. */
  signedOn: string
}

/** A reference factory that is answers to a pattern's questions. */
interface ReferenceOfAnswers extends Signed {
  pattern: string
  answers: Answers
}

/** A reference factory that is a drawing of the signer's own. */
export interface ReferenceOfDrawing extends Signed {
  document: ArchDocument
}

export type Reference = ReferenceOfAnswers | ReferenceOfDrawing

/** What to make: a pattern with answers, or a reference (one of `REFERENCES` by its id, or one as read). */
export type MakeWhat = { pattern: string; answers?: Answers } | { reference: string | Reference; answers?: Answers }

export interface MakeOptions {
  /** The shape theme the drawing is made in. Left out: the theme new diagrams start in. */
  theme?: string
  /** The drawing's name. Left out: its pattern's, or its reference's. */
  name?: string
}

export interface Made {
  doc: ArchDocument
  /** The answers as used, the usual ones filled in. None for a reference that is a drawing. */
  answers: Answers
  /** One sentence: what was made. */
  says: string
  /** What is left to fix, a sentence each; none when there is nothing. */
  toFix: readonly string[]
  /** The scorecard's sentence for the load. */
  verdict: string
  /** One sentence: the figures that verdict stands on. */
  standsOn: string
  /** The id of the pattern the answers are to. None for a reference that is a drawing. */
  pattern?: string
}

/** Why nothing was made, in one sentence that names what is offered. */
export interface Refused {
  refused: string
}
