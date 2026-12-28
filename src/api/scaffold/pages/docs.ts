import { STANDS_FOR_FACT } from '../../../aws/binding'
import { standsForShown } from '../../../aws/said'
import { decisionsText } from '../../../model/decisionsText'
import { everyContent } from '../../../model/factory'
import type { ArchDocument, NodeItem } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'
import { NAME } from '../../../name.mjs'
import { designDocument } from '../../document/build'
import { blocksMarkdown, documentMarkdown } from '../../document/markdown'
import { mdText } from '../../document/mdText'
import { decisionsInFull } from '../../document/sections/decisions'
import type { SectionId } from '../../document/types'
import type { ScaffoldTold } from '../types'
import type { Made } from './made'
import { pageText } from './shape'

/**
 * THE `docs` FOLDER (docs/scaffold.md, "docs"): the drawing whole, the design told as text with no run and no
 * day, and the decisions. Nothing of these three is worded here: each is the text its own maker gives.
 */

export const DOCS = { design: 'docs/design.md', decisions: 'docs/decisions.md' } as const

/** The sections of the design document that tell the drawing alone: none of them reads the day or runs a scenario. */
const DESIGN_SECTIONS: readonly SectionId[] = ['glance', 'layers', 'inside']

/**
 * The drawing as the design is told of it: an AWS account in a fact "Stands for" by its last four digits, as the
 * pages show it, and with no scenario. The three sections tell nothing of a scenario, and a scenario the drawing
 * has outgrown is a finding that the advice words by running it: nothing is run to make a starter.
 */
function asTold(document: ArchDocument): ArchDocument {
  const bound = (doc: ArchDocument): NodeItem[] => everyContent(doc).flatMap((content) => Object.values(content.nodes).filter((node) => node.factory?.facts?.[STANDS_FOR_FACT] !== undefined))
  const told = bound(document).length === 0 ? { ...document } : structuredClone(document)
  for (const node of bound(told)) if (node.factory?.facts) node.factory.facts[STANDS_FOR_FACT] = standsForShown(node.factory.facts[STANDS_FOR_FACT])
  if (told.factory) told.factory = { ...told.factory, scenarios: [] }
  return told
}

/** The design told as text; nothing for a drawing those sections say nothing of. */
function design(document: ArchDocument, told: ScaffoldTold): Made[] {
  const text = documentMarkdown(designDocument(asTold(document), { made: '', sections: DESIGN_SECTIONS, phase: told.phase }))
  return text.trim() === '' ? [] : [{ path: DOCS.design, text, toWrite: 0, holds: 'The drawing told as text: at a glance, its layers, its diagrams inside' }]
}

/**
 * The decisions recorded on the drawing: the register, then each record whole under a heading of its own, part
 * by part as the design document lays one; nothing where there is none.
 */
function decisions(document: ArchDocument): Made[] {
  const register = decisionsText(document, { whole: false })
  if (register.length === 0) return []
  const text = pageText(['# Decisions', mdText(register.join('\n')), blocksMarkdown(decisionsInFull(document, 2))])
  return [{ path: DOCS.decisions, text, toWrite: 0, holds: 'The decisions recorded on the drawing' }]
}

/**
 * The files of `docs`. The drawing's file, at the path `drawingFile`, is the drawing WHOLE, whatever phase was
 * asked: it opens again as it was.
 */
export function docsFiles(document: ArchDocument, told: ScaffoldTold, drawingFile: string): Made[] {
  return [
    { path: drawingFile, text: serializeDocument(document), toWrite: 0, holds: `The drawing whole: it opens again in ${NAME.display} as it was` },
    ...design(document, told),
    ...decisions(document),
  ]
}
