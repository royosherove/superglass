import type { IconSetContent } from '../../art/check'

/**
 * The papers a set had: what the kind "icons" asks the shelf to keep for good (`KindWork.remembers`; the shelf
 * keeps the answer as `Extension.remembered`).
 *
 * A shape holds its body colour in the document, and a set never writes a drawing. So after a set's paper
 * changed, the shapes that were made before wear the former one. With the former papers known for good, the app
 * can tell such a colour from one a person chose: "Repaint this drawing" gives those shapes the present paper,
 * and a step to another shape theme takes a former paper for the set's own colour (src/art/registry.ts,
 * `isFormerFill`).
 */

/** How many former papers a set carries: the oldest give way. */
const PAPERS_KEPT = 20

interface IconsRemembered {
  /** The grammar's paper of each earlier state, as "#rrggbb" in lower case, oldest first, never the present one. */
  papers: string[]
}

/** The former papers in what the shelf kept for a set. It is plain data that came from a file: anything else is none. */
export function papersOf(remembered: unknown): string[] {
  const papers = typeof remembered === 'object' && remembered !== null ? (remembered as { papers?: unknown }).papers : undefined
  return Array.isArray(papers) ? papers.filter((paper): paper is string => typeof paper === 'string') : []
}

/**
 * What is kept when a set's content changes from `before` to `next`: the papers it had by then, with the one
 * that gives way now. Each paper once, where it stood last; a paper the set has again is no former one.
 */
export function papersAfter(was: unknown, before: IconSetContent, next: IconSetContent): IconsRemembered {
  const had = [...papersOf(was), ...(before.grammar ? [before.grammar.paper] : [])]
  const present = next.grammar?.paper
  return { papers: had.filter((paper, at) => paper !== present && had.lastIndexOf(paper) === at).slice(-PAPERS_KEPT) }
}
