import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { buildModel, writeGlb } from './glb'
import type { MarkPicture, MarkPictures } from './glb'
import { marksWritten } from './flat/symbols'
import { modelsInHand } from './modelsInHand'
import { PaintedSquare, withCanvas, withFileReader } from './testing/glbFile'

/**
 * Every example as a 3D model file, held by its length and its hash against the file beside this one, which
 * was written before a model file had marks. The pictures of the marks are in hand here: an example in which
 * no shape wears a mark is written to the byte as it was. The one example with marks came after, and its line
 * is of the file with them.
 */

const square = () => new PaintedSquare() as unknown as MarkPicture
const PICTURES: MarkPictures = { form: square, sign: square }

/** The file of a drawing as its length and sixteen letters that change with any byte of it. */
async function fileOf(doc: ArchDocument): Promise<string> {
  const models = await modelsInHand(Object.values(doc.nodes), doc.files)
  const blob = await withCanvas(() => writeGlb(buildModel(doc, {}, null, new Map(), models, PICTURES)))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return `${bytes.length} ${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`
}

describe('the examples as a 3D model file', () => {
  withFileReader()

  it('an example in which no shape wears a mark is the file that it was, to the byte, and the one with marks is the file that it was with them', async () => {
    const lines: string[] = []
    const marked: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      if (Object.values(doc.nodes).some((node) => marksWritten(node, true).length > 0)) marked.push(id)
      lines.push(`${id}/model ${await fileOf(doc)}`)
    }
    // One example wears marks: two of its shapes say a state. Another that comes to wear one is named here, and its line is written anew.
    expect(marked).toEqual(['stolen-access-key'])
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./glb.examples.txt')
  }, 200_000)
})
