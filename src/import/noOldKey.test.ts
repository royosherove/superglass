import { describe, expect, it } from 'vitest'
import { opened } from '../drawio/testing/file'
import type { ArchDocument } from '../model/types'
import { readByRow } from './door'
import type { ImportSample } from './format'
import { FORMATS, formatOf } from './formats'
import { bytesOf } from './mermaid/testing/text'
import { carriesOldKey, metOf, withOldKey } from './testing/oldKeyDecidesNothing'

/**
 * A DRAWING THAT IS OPENED FROM A FILE OF ANOTHER FORMAT carries no key of its own about running it: what a person
 * meets is read from what the drawing holds, and is the same with the key that an older file carries.
 */

const SAMPLE_OF = import.meta.glob<{ sample: ImportSample }>('./*/testing/sample.ts', { eager: true })

/** A made Sankey of a waterworks, as Mermaid writes one. */
const WATERWORKS: ImportSample = { name: 'waterworks.mmd', bytes: bytesOf('sankey-beta\nWell,Tank,9\nTank,Taps,6\nTank,Garden,3\n'), shapes: 4, connectors: 3, word: 'Tank' }

const FILES: ReadonlyArray<{ word: (typeof FORMATS)[number]['word']; file: ImportSample }> = [
  ...FORMATS.map(({ word }) => ({ word, file: SAMPLE_OF[`./${word}/testing/sample.ts`].sample })),
  { word: 'mermaid', file: WATERWORKS },
]

/** A file as its reader makes a drawing of it. */
async function read(word: (typeof FORMATS)[number]['word'], { bytes, name }: ImportSample): Promise<ArchDocument> {
  const format = formatOf(word)
  if (!format.load) return (await opened(bytes, name)).doc
  const made = await readByRow(format, format.load, bytes, name, name)
  if ('refused' in made) throw new Error(`${name}: ${JSON.stringify(made.refused)}`)
  return made.doc
}

describe('a drawing opened from a file of another format', () => {
  for (const { word, file } of FILES) {
    it(`${file.name} (${word}) carries no key about running it`, async () => {
      expect(carriesOldKey(await read(word, file))).toBe(false)
    })

    it(`${file.name} (${word}) lists the findings, shows the chip and plays as the same drawing with the key of an older file`, async () => {
      const doc = await read(word, file)
      const met = metOf(doc)
      // A plain drawing of a system: nothing says work, so nothing is listed and nothing waits.
      expect([met.quiet, met.listed]).toEqual([true, []])
      expect(metOf(withOldKey(doc))).toEqual(met)
    })
  }
})
