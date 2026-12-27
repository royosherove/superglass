import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'

/** Whether the door of the packs hands the model the table of rows and the list of resource types of AWS. */
const handed = vi.hoisted(() => ({ pack: true }))

// The examples are made and read by the model, which reads the pack of AWS through the door of the packs: here a
// row takes the table and the list away, and everything else of the packs is as it is.
vi.mock('../packs/shipped', async (original) => {
  const real = await original<typeof import('../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedResourceTypes(folder)),
  }
})

/** The examples, the reader and the writer of a drawing as they load in a copy with the pack of AWS or without it. */
async function loaded(pack: boolean) {
  handed.pack = pack
  vi.resetModules()
  return { ...(await import('./index')), ...(await import('../model/defaults')), ...(await import('../model/validate')) }
}

type Loaded = Awaited<ReturnType<typeof loaded>>

/** Every text that a file says, anywhere in it. */
function textsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(textsOf) : []
}

/** Whether a file names an id of the pack, as a concept or as the picture of one, by the rule of a copy without the pack. */
const namesThePack = (copy: Loaded, file: string): boolean => textsOf(JSON.parse(file)).some((text) => copy.isAwsIdAway(text) || copy.isAwsIdAway(text.slice(text.indexOf('/') + 1)))

/** The ids of the examples whose file this copy reads and writes again to other bytes. */
const turnedBy = (copy: Loaded, files: ReadonlyArray<readonly [id: string, file: string]>): string[] =>
  files.filter(([, file]) => copy.serializeDocument(copy.parseDocument(file).doc) !== file).map(([id]) => id)

/** The whole list is made, written, read and written again. */
const BOUND = 60_000

describe('the examples of the app as files, read by a copy that does not hold the pack of AWS', () => {
  it('are written again to the same bytes: every example by a copy with the pack, and every example that names an id of the pack by a copy without it', async () => {
    const withPack = await loaded(true)
    const files = withPack.SAMPLES.map(({ id }) => [id, withPack.serializeDocument(withPack.loadSample(id) as ArchDocument)] as const)
    expect(turnedBy(withPack, files)).toEqual([])

    const without = await loaded(false)
    const ofThePack = files.filter(([, file]) => namesThePack(without, file))
    expect(ofThePack.length).toBeGreaterThan(0)
    expect(turnedBy(without, ofThePack)).toEqual([])
  }, BOUND)
})
