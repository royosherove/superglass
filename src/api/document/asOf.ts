import { docAsOf, phasesOf } from '../../model/phases'
import type { ArchDocument, Phase } from '../../model/types'
import { planRoadmap, roadmapOf } from '../roadmap'
import { newsCounted } from '../roadmapText'
import type { DocBlock, DocumentTold } from './types'

/**
 * A DOCUMENT OF A DRAWING WITH PHASES says which phase it is of. With a phase told it is of the drawing as of
 * that phase (the model's `docAsOf`): what is counted, told and drawn is read from that drawing. With none it is
 * of every phase at once, and says what each phase brings in the roadmap's own count. A drawing with no phases
 * has none of this: its document is as it always was.
 */
export interface PhasesTold {
  /** The phase the document is as of; absent: every phase at once. */
  asOf?: Phase
  /** With every phase at once: one line a phase of what it brings ("Pilot: 6 new, 1 taken away"). */
  bring: string[]
}

function phaseTold(doc: ArchDocument, told: Pick<DocumentTold, 'phase'>): Phase | undefined {
  return told.phase === undefined ? undefined : phasesOf(doc).find((phase) => phase.id === told.phase)
}

/** The drawing a document is of: as of the phase told, else as the file has it (the same object). */
export function drawingTold(doc: ArchDocument, told: Pick<DocumentTold, 'phase'>): ArchDocument {
  return docAsOf(doc, phaseTold(doc, told)?.id ?? null)
}

/** What the document says of its drawing's phases; null for a drawing with none. */
export function phasesTold(doc: ArchDocument, told: Pick<DocumentTold, 'phase'>): PhasesTold | null {
  if (phasesOf(doc).length === 0) return null
  const asOf = phaseTold(doc, told)
  if (asOf) return { asOf, bring: [] }
  let bring: string[] | undefined
  return {
    // Worked out when it is first read: the roadmap runs every scenario phase by phase, and a document that does not say it runs nothing.
    get bring(): string[] {
      return (bring ??= roadmapOf(planRoadmap(doc), []).rows.map((row) => `${row.phase.name}: ${newsCounted(row)}`))
    },
  }
}

/** The end of the title's line: " As of Scale." or " All phases at once."; '' for a drawing with no phases. */
export function phaseOnTitle(phases: PhasesTold | null): string {
  if (phases === null) return ''
  return phases.asOf ? ` As of ${phases.asOf.name}.` : ' All phases at once.'
}

/** Under "In short": which phase the drawing, its pictures and its figures are of; with every phase at once, what each brings. */
export function phasesInShort(phases: PhasesTold | null): DocBlock[] {
  if (phases === null) return []
  if (phases.asOf) return [{ block: 'words', words: `As of ${phases.asOf.name}: the drawing, its pictures and every figure in this document are of that phase.` }]
  return [
    { block: 'words', words: 'All phases at once: the drawing and its pictures show what every phase has, together. Each scenario is worked out phase by phase, on the drawing as of that phase. What each phase brings:' },
    { block: 'list', items: phases.bring },
  ]
}

/** The drawing's name as its picture from above says it: with the phase it draws. */
export function drawingNamed(name: string, phases: PhasesTold | null): string {
  if (phases === null) return name
  return phases.asOf ? `${name} as of ${phases.asOf.name}` : `${name} with every phase at once`
}
