import JSZip from 'jszip'
import type { ArchDocument } from '../../model/types'
import { buildGlb } from '../glb'
import { buildPdf } from '../pdf'
import { buildPptx } from '../pptx'
import { renderSvg } from '../svg'

const bytesOf = async (file: Blob): Promise<Uint8Array> => new Uint8Array(await file.arrayBuffer())

const lettersOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1')

/** A PDF as its text without what it bears of its making: the day it was made and the id of the file. */
async function pdfAsMade(doc: ArchDocument): Promise<string> {
  const text = lettersOf(await bytesOf(await buildPdf(doc)))
  return text.replace(/\/CreationDate \([^)]*\)/g, '/CreationDate ()').replace(/\/ID \[[^\]]*\]/g, '/ID []')
}

/** A deck as the bytes of each file in it, the file of its properties without the moments of its making. */
async function deckAsMade(doc: ArchDocument): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await bytesOf(await buildPptx(doc)))
  const files: Record<string, string> = {}
  for (const [name, file] of Object.entries(zip.files)) {
    const text = lettersOf(await file.async('uint8array'))
    files[name] = name === 'docProps/core.xml' ? text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '') : text
  }
  return files
}

/**
 * Each file that is made of a drawing, as what two makings of one drawing have alike: a saved SVG and the
 * preview of a PDF or of slides to the letter, a PDF and a deck without the moments of their making, a 3D model
 * to the byte. The rows of a file that asks the model call `withFileReader` (./glbFile.ts).
 */
export const FILES_AS_MADE: Record<string, (doc: ArchDocument) => Promise<unknown>> = {
  'a saved SVG': async (doc) => renderSvg(doc).svg,
  'the preview of a PDF or of slides': async (doc) => renderSvg(doc, { pictures: 'one-colour' }).svg,
  'a PDF': pdfAsMade,
  'a deck': deckAsMade,
  'a 3D model': async (doc) => lettersOf(await bytesOf(await buildGlb(doc))),
}
