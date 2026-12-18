import type { Telling } from '../telling'
import type { DocBlock, SectionId } from '../types'
import { checkSection } from './check'
import { decisionsSection } from './decisions'
import { glanceSection } from './glance'
import { insideSection } from './inside'
import { layersSection } from './layers'
import { madeSection } from './made'
import { scenariosSection } from './scenarios'
import { shortSection } from './short'
import { threatsSection } from './threats'
import { titleSection } from './title'

/** One section of the document: what a person calls it (the dialog's tick box), and the blocks it writes; none: it is left out. */
interface SectionWriter {
  id: SectionId
  name: string
  write: (telling: Telling) => DocBlock[]
}

/**
 * THE LIST OF SECTIONS, in the document's order. A section a later seat brings (the business case, the
 * roadmap) is ONE line here, between the decisions and how the document was made.
 */
export const SECTIONS: readonly SectionWriter[] = [
  { id: 'title', name: 'The title', write: titleSection },
  { id: 'short', name: 'In short', write: shortSection },
  { id: 'glance', name: 'At a glance', write: glanceSection },
  { id: 'layers', name: 'Layer by layer', write: layersSection },
  { id: 'inside', name: 'Diagrams inside', write: insideSection },
  { id: 'threats', name: 'Threat model', write: threatsSection },
  { id: 'scenarios', name: 'Scenarios', write: scenariosSection },
  { id: 'check', name: 'What the check found', write: checkSection },
  { id: 'decisions', name: 'Decisions', write: decisionsSection },
  { id: 'made', name: 'How this document was made', write: madeSection },
]
