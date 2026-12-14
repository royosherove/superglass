import { describe, expect, it } from 'vitest'
import { factoryDrawing } from '../../api/openFactory'
import { createFromOps } from '../../api/ops'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { factoryOf, fixtureFiles } from '../../testing/factoryFolders'
import { loadedWith } from '../../testing/imports'
import { FACTORY_FOLDER_EXAMPLES, type FactoryFolderExample } from './ticketLine'

/**
 * An example of a factory folder is a kept drawing: the diagram file that the road of `new --from-open-factory`
 * makes of a made-up factory folder. The file is never edited by hand. A change of a folder or of the reader
 * changes it on purpose, by the one command `WRITES_THE_DRAWINGS` names: it writes every kept drawing of the list.
 */
const WRITES_THE_DRAWINGS = 'npx vitest run src/samples/openFactory/ticketLine.test.ts -u'
const changed = (folder: string): string =>
  `The drawing of the factory folder "${folder}" changed. If that was meant, write the kept drawings anew with "${WRITES_THE_DRAWINGS}" and read the difference before you commit it.`

const EXAMPLES: readonly FactoryFolderExample[] = Object.values(FACTORY_FOLDER_EXAMPLES)
const HERE = 'src/samples/openFactory'

/** The id that stands in a kept file: every making draws a new one, and the example gives each load its own. */
const keptId = (folder: string): string => `d_${folder.replaceAll('-', '_')}`

/** A folder drawn as the command draws it: read, turned into operations, and made a diagram under the example's name. */
function drawnFromTheFolder({ folder, name }: FactoryFolderExample): { doc: ArchDocument; warnings: string[] } {
  const drawing = factoryDrawing(factoryOf(fixtureFiles(folder)))
  if ('tooLarge' in drawing) throw new Error(`too large to draw: ${JSON.stringify(drawing)}`)
  return createFromOps(name, drawing.ops)
}

const asKept = (doc: ArchDocument, folder: string): string => serializeDocument({ ...flattenToRoot(doc), id: keptId(folder) })

describe('the examples of a factory folder', () => {
  for (const example of EXAMPLES) {
    const { folder, build } = example

    it(`keeps the drawing that the reader of a factory folder makes of the folder ${folder} today, but for the id of the document`, async () => {
      const { doc, warnings } = drawnFromTheFolder(example)
      expect(warnings).toEqual([])
      await expect(asKept(doc, folder), changed(folder)).toMatchFileSnapshot(`./${example.file}`)
    })

    it(`makes the same drawing of the folder ${folder} at every making, but for the id of the document`, () => {
      const [first, second] = [drawnFromTheFolder(example).doc, drawnFromTheFolder(example).doc]
      expect(first.id).not.toBe(second.id)
      expect(asKept(first, folder)).toBe(asKept(second, folder))
    })

    it(`hands out the kept drawing of the folder ${folder} as a file of it is read, with no repair, and with a new id at every load`, () => {
      const read = parseDocument(asKept(build(), folder))
      expect(read.repairs).toBe(0)
      expect(read.doc).toEqual({ ...build(), id: keptId(folder) })
      expect(build().id).not.toBe(keptId(folder))
      expect(build().id).not.toBe(build().id)
      expect(build().name).toBe(example.name)
    })
  }

  /** What a drawing's file is read with wherever it is opened: which paths a kept file of a factory folder may have, and the bounds. It reads no folder. */
  const KEPT_PATH_RULE = ['src/openFactory/keptPath.ts', 'src/openFactory/limits.ts', 'src/openFactory/tree.ts']

  it(`loads nothing of the reader of a factory folder with the examples: no operations, no reader, no YAML (${EXAMPLES.map(({ folder }) => folder).join(', ')})`, () => {
    expect([...loadedWith(`${HERE}/ticketLine.ts`).others.keys()].sort()).toEqual(EXAMPLES.map(({ file }) => `${HERE}/${file}`).sort())
    for (const from of [`${HERE}/ticketLine.ts`, 'src/samples/index.ts']) {
      expect(loadedWith(from).files.filter((file) => /^src\/(openFactory|yaml)\/|^src\/api\/ops\.ts$|^(cli|server|mcp)\//.test(file) && !KEPT_PATH_RULE.includes(file))).toEqual([])
    }
  })
})
