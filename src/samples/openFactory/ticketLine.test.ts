import { describe, expect, it } from 'vitest'
import { factoryDrawing } from '../../api/openFactory'
import { createFromOps } from '../../api/ops'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { factoryOf, fixtureFiles } from '../../testing/factoryFolders'
import { loadedWith } from '../../testing/imports'
import { TICKET_LINE_NAME, ticketLine } from './ticketLine'

/**
 * The example "A help desk's ticket line" is a kept drawing: the diagram file that the road of
 * `new --from-open-factory` makes of the made-up factory folder ticket-line. The file is never edited by
 * hand. A change of the folder or of the reader changes it on purpose, by the one command `WRITES_THE_DRAWING` names.
 */
const WRITES_THE_DRAWING = 'npx vitest run src/samples/openFactory/ticketLine.test.ts -u'
const CHANGED = `The drawing of the factory folder "ticket-line" changed. If that was meant, write the kept drawing anew with "${WRITES_THE_DRAWING}" and read the difference before you commit it.`

/** The folder of the example, under src/openFactory/fixtures. */
const FOLDER = 'ticket-line'
/** The id that stands in the kept file: every making draws a new one, and the example gives each load its own. */
const KEPT_ID = 'd_ticket_line'
const KEPT = './ticketLine.json'

/** The folder drawn as the command draws it: read, turned into operations, and made a diagram under the example's name. */
function drawnFromTheFolder(): { doc: ArchDocument; warnings: string[] } {
  const drawing = factoryDrawing(factoryOf(fixtureFiles(FOLDER)))
  if ('tooLarge' in drawing) throw new Error(`too large to draw: ${JSON.stringify(drawing)}`)
  return createFromOps(TICKET_LINE_NAME, drawing.ops)
}

const asKept = (doc: ArchDocument): string => serializeDocument({ ...flattenToRoot(doc), id: KEPT_ID })

describe("the example of a factory folder, a help desk's ticket line", () => {
  it('keeps the drawing that the reader of a factory folder makes of the folder today, but for the id of the document', async () => {
    const { doc, warnings } = drawnFromTheFolder()
    expect(warnings).toEqual([])
    await expect(asKept(doc), CHANGED).toMatchFileSnapshot(KEPT)
  })

  it('makes the same drawing at every making, but for the id of the document', () => {
    const [first, second] = [drawnFromTheFolder().doc, drawnFromTheFolder().doc]
    expect(first.id).not.toBe(second.id)
    expect(asKept(first)).toBe(asKept(second))
  })

  it('hands out the kept drawing as a file of it is read, with no repair, and with a new id at every load', () => {
    const read = parseDocument(asKept(ticketLine()))
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual({ ...ticketLine(), id: KEPT_ID })
    expect(ticketLine().id).not.toBe(KEPT_ID)
    expect(ticketLine().id).not.toBe(ticketLine().id)
    expect(ticketLine().name).toBe(TICKET_LINE_NAME)
  })

  it('loads nothing of the reader of a factory folder with the examples: no operations, no reader, no YAML', () => {
    expect([...loadedWith('src/samples/openFactory/ticketLine.ts').others.keys()]).toEqual(['src/samples/openFactory/ticketLine.json'])
    for (const from of ['src/samples/openFactory/ticketLine.ts', 'src/samples/index.ts']) {
      expect(loadedWith(from).files.filter((file) => /^src\/(openFactory|yaml)\/|^src\/api\/ops\.ts$|^(cli|server|mcp)\//.test(file))).toEqual([])
    }
  })
})
