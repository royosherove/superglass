import { outcomeTone } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { Color, WorkKindId } from '../../model/types'
import type { FactoryGraph, Link } from '../engine'
import { linkSays, saidInTags } from './setup'

/**
 * The signs of a connector: an icon that says WHEN the connector is taken, and the icon of the KIND OF WORK
 * under each word of the connector that names one. A hand-off that asks for an outcome ("When: it ends as
 * failed") wears that outcome's drawing, in its tone's colour, on its line where the line leaves its shape: a
 * tick, a cross, an arrow that turns back, a flag. A room tells "passed" from "failed" by the drawing, never by
 * the colour alone. Where a connector says a kind of work in words ("request", "only pull requests",
 * "writes"), that kind's own tile stands under those words, beside the line.
 *
 * Nothing is stored for a sign: it is read from what the connector says of itself (`linkSays`). The table
 * below is the ONE place that says which drawing an outcome has; the stage paints it, and a page that shows
 * the same sign reads `outcomeSign` here. A kind of work has no table here: its drawing and its colour are the
 * kind's own (`graph.kinds`). This file takes nothing of the engine but types, so that such a page may read it
 * in the app's first download.
 */

/**
 * The drawing of every outcome that has one of its own, by the outcome's name: the id of a mark the stage
 * draws (`markNodes` of src/scene/factory/marks.ts). Outcomes of two tones never share a drawing, and no two
 * outcomes of one shape of the catalogue do: where a shape's ways part, their signs differ.
 */
export const OUTCOME_SIGNS: Readonly<Record<string, string>> = Object.freeze({
  // It went well: a tick.
  done: 'check',
  passed: 'check',
  approved: 'check',
  kept: 'check',
  allowed: 'check',
  // It comes back: an arrow that turns back.
  changed: 'undo-2',
  objected: 'undo-2',
  // The parts disagree: a way that parts in two.
  mixed: 'split',
  // It goes no further: a bar.
  dropped: 'run:dash',
  skipped: 'run:dash',
  // The risk router's other way (its first is "routine"): a warning triangle.
  risky: 'triangle-alert',
  // It went wrong: a cross.
  failed: 'run:cross',
  rejected: 'run:cross',
  denied: 'run:cross',
  // The three limits of a shape, each its own drawing: a clock, a flag, a raised hand (as "every place is taken" is drawn at a shape).
  timedOut: 'clock',
  gaveUp: 'flag',
  turnedAway: 'hand',
  // A bolt and two coins, as on work that is held for a crash and for a spent budget.
  crashed: 'zap',
  overBudget: 'coins',
})

/** The drawing of every other name (one a person typed, "routine"): a plain dot, which says nothing that is not so. */
const OTHER_SIGN = 'run:dot'

/** The sign of an outcome: the id of its drawing, and the tone whose colour it is drawn in. */
export interface OutcomeSign {
  glyph: string
  tone: Tone
}

/** The sign of an outcome, from its name alone. */
export function outcomeSign(name: string): OutcomeSign {
  return { glyph: Object.hasOwn(OUTCOME_SIGNS, name) ? OUTCOME_SIGNS[name] : OTHER_SIGN, tone: outcomeTone(name) }
}

/** The sign of "When" on a hand-off: the outcome it asks for and that outcome's sign. `said`: the connector's own text already says the outcome's word. */
export interface WhenSign extends OutcomeSign {
  outcome: string
  said: boolean
}

/**
 * The sign of a kind of work a connector names: the kind's own tile (its drawing on its colour), under the
 * words that name it.
 */
export interface KindSign {
  kind: WorkKindId
  glyph: string
  color: Color
  /** The words the tile stands under, as the connector's tag says them: "request", "only pull requests", "writes". */
  words: string
  /**
   * Which of the connector's two tags holds those words (0 or 1): the sign prints them, so the tags' plate
   * leaves that tag out. Null where neither tag does (an "only" behind an outcome and a kind, a "writes"
   * behind "×8" and "parks"): the sign is drawn all the same.
   */
  tag: 0 | 1 | null
}

/** The signs a connector wears. */
export interface LineSigns {
  /** The outcome a hand-off asks for. */
  when?: WhenSign
  /** What it was set to carry: a hand-off whose kind was set, a call set to another kind than the usual; for a call set to write, the kind it writes under "writes". */
  carries?: KindSign
  /** What alone a hand-off takes ("Takes only"). */
  only?: KindSign
}

/**
 * The signs of a connector, or nothing for one that wears none. A hand-off that asks for an outcome wears that
 * outcome's sign whether or not its own text says the word; "any way that has no connector of its own" has no
 * sign (it does not mean "always"). A connector that names a kind of work wears that kind's tile under each
 * such word, where the kind was SET: a call that carries what a call into that shape usually carries says
 * nothing and wears nothing. There is no sign for what a connector IS (a hand-off, a call, a use, a relation):
 * the line's own look says it.
 */
export function lineSigns(link: Link, graph: FactoryGraph): LineSigns | undefined {
  const says = linkSays(link, graph)
  const tags = saidInTags(says)
  let signs: LineSigns | undefined
  for (const say of says) {
    if (say.about === 'outcome') {
      signs = { ...signs, when: { outcome: say.outcome, ...outcomeSign(say.outcome), said: say.said } }
      continue
    }
    if (say.about !== 'carries' && say.about !== 'only' && say.about !== 'writes') continue
    // An id nobody knows reads as a task, as its name does (`kindName`).
    const kind = graph.kinds.get(say.kind) ?? graph.kinds.get('task')
    if (!kind) continue
    const tag = tags.indexOf(say)
    const sign: KindSign = { kind: say.kind, glyph: kind.glyph, color: kind.color, words: say.text, tag: tag === 0 || tag === 1 ? tag : null }
    signs = say.about === 'only' ? { ...signs, only: sign } : { ...signs, carries: sign }
  }
  return signs
}
