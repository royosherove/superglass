import { quoted } from '../../../api/labelSaid'
import { applyOps } from '../../../api/ops'
import { definitionDrawn } from '../../../definition/definitionDrawn'
import type { Drawn } from '../../../definition/definitionDrawn'
import { readDefinitionText } from '../../../definition/definitionText'
import type { DefinitionMap } from '../../../definition/map'
import { writeDefinition } from '../../../definition/write'
import { inReadingOrder } from '../../../factory/engine/readingOrder'
import { createDocument } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'

/** What a definition file is drawn as with this map, and the drawing that its operations make. */
export function openedAs(text: string, map: DefinitionMap): { readonly made: Drawn; readonly doc: ArchDocument } {
  const read = readDefinitionText(text)
  if ('refused' in read) throw new Error(JSON.stringify(read.refused))
  const base = createDocument('Untitled diagram')
  const made = definitionDrawn(read.head, map, base.layers[0].id)
  if ('refused' in made) throw new Error(JSON.stringify(made.refused))
  return { made, doc: applyOps({ ...base, name: made.name }, made.operations).doc }
}

/** The definition file that a drawing is saved as with this map. */
export function savedAs(doc: ArchDocument, map: DefinitionMap): string {
  const out = writeDefinition(doc, map, { say: quoted, inReadingOrder })
  if ('refused' in out) throw new Error(out.refused)
  return out.text
}
