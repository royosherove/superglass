import type { ArchDocument, EdgeRef, ID, NodeRef } from '../../model/types'
import type { Link, ProblemCode, Station } from '../engine/types'

/**
 * The types of the advice about a drawing that cross files (docs/design/ai-factory-build.md, 10.1): what the
 * rules find, what a fix is, and a way along hand-offs. The Build view shows them; the other views read them.
 *
 * Two rules hold for every finding:
 * - For a finding about a way (a path or a loop), `involves.nodes` and `involves.edges` are in the order of
 *   the way, its start first.
 * - Every id in `all` and in `involves` is an id in the diagram the finding is in (`at.diagram`; the main
 *   diagram when `at` names none).
 */

/**
 * The rules of the advice's own (7.1, "Build's own rules"), beside the engine's `ProblemCode`: ideas, every one.
 * "Not connected" and "Starts nothing" are the engine's `unreached` and `sourceGoesNowhere` now.
 */
export type BuildCode = 'releaseWithoutReview' | 'softOutcomeLost' | 'storeNeverRead' | 'startsInsideHoldsNothing' | 'wayInNotSaid' | 'leavesAsOnePart'

/** What a finding can be about: a problem the engine found, or one of the advice's own rules. */
export type FindingCode = ProblemCode | BuildCode

/** A place to go for a fix that is not a change: a step of a scenario in Story, or the diagram inside a shape. */
export type FixGo = { story: { scenario: ID; step?: ID } } | { inside: NodeRef }

export interface Fix {
  id: string
  /** On the button: "Add a reviewer after Evals". */
  label: string
  /** For the toast, and for an agent: what it does, in one sentence. */
  say: string
  /** When the person chooses first (which trigger, which agent): the menu, each entry a fix of its own. */
  choices?: Fix[]
  /** Changes the diagram that is open in `draft`. Returns what it added or changed, to select. */
  apply(draft: ArchDocument): { nodes: ID[]; edges: ID[] }
  /**
   * A fix that is a place to go and not a change (open the step in Story, open the diagram inside): the UI goes
   * there and `apply` is not called.
   */
  go?: FixGo
  /**
   * For an agent, where the fix can be sent as it is: the fields of the operation that does the same, as they
   * are written (`"removeSteps": [3]`). The operation they go in is the finding's to say (callAlone.ts).
   */
  ops?: string
}

/**
 * One row of the list (docs/design/ai-factory-spec.md, 8.5): 'error' reads "Will not run", 'warning' "Worth
 * fixing", 'hint' "Ideas". It has every field of the engine's `FactoryProblem`, in advice's words.
 */
export interface Finding {
  /**
   * Stable while the drawing is, and one row's alone: the code, what it is at and, where the finding is about
   * one outcome, the outcome: "badEndsHere:n42:failed". (A shape can have two bad outcomes with no way on.)
   */
  id: string
  /** An engine code, or later a rule of advice's own. The codes advice has words for today are `FindingCode`. */
  code: string
  level: 'error' | 'warning' | 'hint'
  at: NodeRef | EdgeRef | { scenario: ID; step?: ID }
  /** Every shape or connector it is about, when one row stands for several. `at` is the first. */
  all: Array<NodeRef | EdgeRef>
  /** The short name, for the plate: "No way on". */
  title: string
  /** The sentence. */
  say: string
  /** What to light with it: a path, a loop, the group. For a way: in the order of the way, its start first. */
  involves: { nodes: ID[]; edges: ID[] }
  /** The outcome it is about, where it is about one (`badEndsHere`, `outcomeNeverGiven`). */
  outcome?: string
  /** The first is the one Shift+Z applies. */
  fixes: Fix[]
  /** Where "That is intended" would be written (the fact `intendedFact(code)` at this shape); null when it cannot be. */
  intendedAt: NodeRef | null
}

/** A finding before its fixes are known: what `fixesOfSeed` is given. */
export type FindingSeed = Omit<Finding, 'fixes'>

/**
 * A way along hand-offs, in order: `links[i]` leads from `stations[i]` to `stations[i + 1]`, so a way of one
 * shape has no links. A loop (`loopOf`) names the shape it starts at once: its last link leads back to
 * `stations[0]`, and it has as many links as stations.
 */
export interface Way {
  stations: Station[]
  links: Link[]
}
