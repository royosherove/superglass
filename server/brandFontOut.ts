import { brandFilesOf } from '../src/look/brandFiles'
import { brandTypeOf, fontInFileSays, fontNotInFileSays, modelWordsSay } from '../src/look/brandType'
import type { ArchDocument } from '../src/model/types'
import { show } from '../src/api/fields'
import { fontByHash } from './brands'

/** The formats that hold no drawn words, or that set them in a font by its name. */
const NOT_ASKED: ReadonlySet<string> = new Set(['json', 'yaml', 'md', 'pptx'])

/** The formats that carry a font. A picture is drawn in it and holds none. */
const CARRIES: ReadonlySet<string> = new Set(['svg', 'pdf'])

/**
 * What the answer to an export says of the font of the drawing's brand: that the file holds letters of it, or that its
 * words are not in it. Nothing for a picture that is drawn in it, and for a drawing in no brand font. `embedFont`:
 * whether a file that can carry the font was asked to.
 */
export async function brandFontOut(doc: Pick<ArchDocument, 'settings'>, format: string, folder: string | undefined, embedFont = true): Promise<string | undefined> {
  const type = NOT_ASKED.has(format) ? undefined : brandTypeOf(doc.settings)
  if (!type) return undefined
  if (format === 'glb') return modelWordsSay(show(type.name))
  if (CARRIES.has(format) && !embedFont) return undefined
  const here = folder !== undefined && (await brandFilesOf(doc, (hash) => fontByHash(folder, hash))) !== null
  if (!here) return fontNotInFileSays(show(type.name))
  return CARRIES.has(format) ? fontInFileSays(show(type.name)) : undefined
}
