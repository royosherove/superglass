import { fontByHash } from '../server/brands'
import { brandFilesOf } from '../src/look/brandFiles'
import type { BrandFiles } from '../src/look/brandFiles'
import type { ArchDocument } from '../src/model/types'

/** The files of the font of a diagram's brand, read from the folder of its workspace: no server is asked. */
export const brandFontFiles = (document: ArchDocument, handle: { workspace(): string }): Promise<BrandFiles | null> => brandFilesOf(document, (hash) => fontByHash(handle.workspace(), hash))
