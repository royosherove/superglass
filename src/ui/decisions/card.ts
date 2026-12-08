import { decisionsAbout } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import type { ArchDocument } from '../../model/types'
import type { WhatIsItem } from '../whatIs/when'

/**
 * The decisions a card says: those that name its shape or connector while it is in the drawing, the ones that
 * stand first (the lowest number leads), then the replaced ones. An item with any HAS A CARD, in every view and
 * both interfaces (../whatIs/when.ts asks `facts.decided`).
 */
export function decidedAbout(doc: ArchDocument, item: WhatIsItem): Decision[] {
  const records = decisionsAbout(doc, 'node' in item ? { node: item.node } : { edge: item.connector })
  return [...records.filter((record) => record.state !== 'replaced'), ...records.filter((record) => record.state === 'replaced')]
}
