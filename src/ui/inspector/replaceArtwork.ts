import { artworkFor, artworkFromText } from '../../art'
import { importSvgWithWords } from '../../art/importSvg'
import { sameColour } from '../../art/run'
import { saidName } from '../../drop/words'
import { KINDS } from '../../model/defaults'
import type { ID, NodeItem, NodePatch } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { patchNodes } from './edits'

/**
 * Replacing the picture of a shape that carries artwork of its own with another SVG file.
 * The file is read by the importer in src/art (which redraws any SVG in the artwork format and is the
 * safety check for what comes from outside); this file decides what the shape keeps.
 */

/** The file kinds the picker offers. */
const SVG_FILES = '.svg,image/svg+xml'

/** A file larger than this is not read at all (the importer does not take more either). */
const MAX_FILE_BYTES = 5_000_000

/**
 * What changes about a shape when its own artwork becomes `svg` (text in the artwork format); null when that
 * text is not artwork. The shape stays as large as it was (its longer side is kept) and takes the proportions
 * of the new picture. A body colour nobody chose, one that is still the old picture's own, becomes the new
 * picture's; a colour the person picked stays.
 */
export function replacedArtwork(node: NodeItem, svg: string): NodePatch | null {
  const next = artworkFromText(svg)
  if (!next) return null
  const previous = artworkFor(node)
  const { minSize } = KINDS.art
  const longer = Math.max(node.size.width, node.size.depth)
  const scale = Math.max(longer / Math.max(next.width, next.depth), minSize.width / next.width, minSize.depth / next.depth)
  const patch: NodePatch = {
    artSvg: svg,
    size: { width: Math.round(next.width * scale * 100) / 100, depth: Math.round(next.depth * scale * 100) / 100 },
  }
  if (!previous || sameColour(node.style.fill, previous.bodyFill)) patch.style = { fill: next.bodyFill }
  return patch
}

/** Opens the system file picker for one SVG file. Resolves with it, or with null when the picker was dismissed. */
export function pickSvgFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = SVG_FILES
    input.style.display = 'none'
    const finish = (file: File | null) => {
      input.remove()
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => finish(null))
    // Safari only reports the choice when the input is in the document.
    document.body.appendChild(input)
    input.click()
  })
}

/**
 * Makes the shape out of the picture in `file` instead of the one it has: one undo step. Says what happened
 * when the file cannot be used, and what of the picture was left out when it can.
 * @returns whether the shape's artwork was replaced
 */
export async function replaceArtworkFromFile(id: ID, file: File): Promise<boolean> {
  const { toast } = useUI.getState()
  const what = saidName(file.name, 'That file')
  if (file.size > MAX_FILE_BYTES) {
    toast(`${what} is too big to make a shape from. Simplify it in a drawing tool and try again.`, 'error')
    return false
  }
  let text: string
  try {
    text = await file.text()
  } catch {
    toast(`${what} could not be read. Try saving it again from the tool that made it.`, 'error')
    return false
  }
  if (!/<svg[\s>]/i.test(text)) {
    toast(`${what} is not an SVG picture. Artwork can only be replaced with an SVG file.`, 'error')
    return false
  }
  const imported = await importSvgWithWords(text)
  // The shape may have gone, or changed its kind, while the file was being chosen and read.
  const node = useDoc.getState().doc.nodes[id]
  if (!node || node.kind !== 'art') return false
  const patch = imported ? replacedArtwork(node, imported.svg) : null
  if (!imported || !patch) {
    toast(`${what} has no shapes to make a picture from: it needs filled or outlined shapes, and text and photos do not count.`, 'error')
    return false
  }
  patchNodes([id], patch)
  if (imported.problems.length > 0) toast(imported.problems.join(' '))
  return true
}

/** Asks for an SVG file and replaces the shape's artwork with it (see `replaceArtworkFromFile`). */
export async function replaceArtwork(id: ID): Promise<void> {
  const file = await pickSvgFile()
  if (!file) return
  try {
    await replaceArtworkFromFile(id, file)
  } catch (err) {
    console.error('Replacing the artwork of a shape failed', err)
    useUI.getState().toast('The picture could not be replaced. Try another file.', 'error')
  }
}
