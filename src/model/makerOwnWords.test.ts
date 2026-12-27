import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { PackFound } from '../packs/take'
import { loadedWith } from '../testing/imports'

/** What the door of the packs hands on in place of what the folders hold, set by each row before it loads the model. */
const door = vi.hoisted(() => ({
  ownWords: (_folder: string, text: string | undefined): string | undefined => text,
  packs: <Pack extends { id: string }>(packs: Pack[]): Pack[] => packs,
}))

// The table reads the folders and the files of own words through the door of the packs: here a row can change what the door hands on.
vi.mock('../packs/shipped', async (original) => {
  const shipped = await original<typeof import('../packs/shipped')>()
  return {
    ...shipped,
    shippedOwnWords: (folder: string) => door.ownWords(folder, shipped.shippedOwnWords(folder)),
    shippedPacks: () => door.packs(shipped.shippedPacks()),
  }
})

/** The model as it loads with what the door hands on: the files of own words and the folders as they are, unless a row says otherwise. */
async function loaded(ownWords: (folder: string, text: string | undefined) => string | undefined = (_folder, text) => text, packs: (packs: PackFound[]) => PackFound[] = (all) => all) {
  door.ownWords = ownWords
  door.packs = packs as typeof door.packs
  vi.resetModules()
  return { ...(await import('./defaults')), ...(await import('./productShapes')), ...(await import('./cloudMakers')) }
}

/** The shapes that had a word of their own on 27 December 2026, each with that word, pack by pack in the order of the packs. Closed: a shape that comes after them is not counted here. */
const STOOD: ReadonlyArray<readonly [shape: string, ownWord: string]> = [
  ['cloudflare-workers', 'workers'],
  ['cloudflare-pages', 'pages'],
  ['cloudflare-r2', 'r2'],
  ['cloudflare-d1', 'd1'],
  ['cloudflare-queues', 'queues'],
  ['cloudflare-cdn', 'cdn'],
  ['cloudflare-vectorize', 'vectorize'],
  ['cloudflare-hyperdrive', 'hyperdrive'],
  ['cloudflare-argo-smart-routing', 'argo smart routing'],
  ['cloudflare-registrar', 'registrar'],
  ['cloudflare-spectrum', 'spectrum'],
  ['cloudflare-api-shield', 'api shield'],
  ['cloudflare-turnstile', 'turnstile'],
  ['cloudflare-ssl-tls', 'ssl/tls'],
  ['cloudflare-magic-transit', 'magic transit'],
  ['cloudflare-client-side-security', 'client-side security'],
  ['cloudflare-warp', 'warp'],
  ['cloudflare-browser-isolation', 'browser isolation'],
  ['cloudflare-email-security', 'email security'],
  ['azure-managed-redis', 'managed redis'],
  ['azure-event-hubs', 'event hubs'],
  ['azure-event-grid', 'event grid'],
  ['azure-logic-apps', 'logic apps'],
  ['azure-expressroute', 'expressroute'],
  ['azure-entra-id', 'entra id'],
  ['azure-managed-identities', 'managed identities'],
  ['azure-foundry', 'foundry'],
  ['gcp-firestore', 'firestore'],
  ['gcp-bigquery', 'bigquery'],
  ['gcp-hyperdisk', 'hyperdisk'],
  ['gcp-filestore', 'filestore'],
  ['gcp-spanner', 'spanner'],
  ['gcp-alloydb', 'alloydb'],
  ['gcp-bigtable', 'bigtable'],
  ['gcp-memorystore', 'memorystore'],
  ['gcp-dataflow', 'dataflow'],
  ['gcp-dataproc', 'dataproc'],
  ['gcp-cloud-scheduler', 'cloud scheduler'],
  ['gcp-apigee', 'apigee'],
]

const of = (pack: string) => (shape: string): boolean => shape.startsWith(`${pack}-`)
const stoodOf = (pack: string): string[] => STOOD.map(([shape]) => shape).filter(of(pack))
const UNREAD_SETS = (pack: string, word: string): string =>
  `The sets of the pack "${pack}" cannot be read at "${word}": each word is a shape of the pack, in the order of its shapes, and the first word is its first shape. No shape of the pack is of a set.`
const NO_WORD = 'No shape of the pack has a word of its own.'

describe('the shapes of the cloud makers that name a product, as the table reads them from the folders', () => {
  it('are the shapes of the three folders in the order of the rows of the sets, each once, and every pack is read whole', async () => {
    const { MAKER_SETS, MAKER_SHAPES, SHIPPED_PACKS, makerSetOf, makerTableFaults } = await loaded()
    const inFolder = (pack: string): string[] => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.map((said) => said.id) ?? []
    expect(MAKER_SHAPES.map(([shape]) => shape)).toEqual(MAKER_SETS.flatMap(([pack]) => inFolder(pack)))
    expect(MAKER_SHAPES.filter(([shape]) => makerSetOf(shape) === undefined)).toEqual([])
    expect(makerTableFaults()).toEqual([])
  })

  it('give the 39 shapes that had a word of their own that word, and no shape among them another', async () => {
    const { MAKER_SETS, MAKER_SHAPES, aProductGivesWay } = await loaded()
    const table = new Map(MAKER_SHAPES)
    expect(STOOD).toHaveLength(39)
    expect(STOOD.map(([shape]) => [shape, table.get(shape)])).toEqual(STOOD.map(([shape, word]) => [shape, [word]]))
    expect(STOOD.filter(([shape, word]) => aProductGivesWay(shape, word))).toEqual([])
    for (const [pack] of MAKER_SETS) {
      const ofPack = MAKER_SHAPES.filter(([shape]) => of(pack)(shape))
      const upToTheLast = ofPack.slice(0, ofPack.findIndex(([shape]) => shape === stoodOf(pack).at(-1)) + 1)
      expect(upToTheLast.filter(([, own]) => own.length > 0).map(([shape]) => shape), pack).toEqual(stoodOf(pack))
    }
  })

  it.each([
    ['is not there', undefined, 'There is no own-words.json.'],
    ['is no JSON', '{"ownWords": ', 'own-words.json is not JSON.'],
    ['holds a fault', { ownWords: [['azure-kiln', ['Kiln']]] }, 'own-words.json: row 1 ("azure-kiln"): a word must be lower-case letters and digits, with one space, hyphen or slash between them, 40 characters at the most.'],
    ['names a shape of another folder', { ownWords: [['mill-loom', ['loom']]] }, 'own-words.json: row 1 ("mill-loom"): cell 1 must be an id of the pack: it begins with "azure-" and holds lower-case letters, digits and hyphens, 80 at the most.'],
    ['names a shape that the folder does not hold', { ownWords: [['azure-foundry', ['foundry']], ['azure-kiln', ['kiln']]] }, 'own-words.json: row 2 ("azure-kiln") names no shape of the pack.'],
  ])('give no shape of a pack a word of its own where its file %s: the model loads, a drawing is made, one sentence says why and the other packs keep their words', async (_what, said, why) => {
    const whole = await loaded()
    const products = whole.PRODUCT_SHAPES
    const sets = products.map((shape) => whole.makerSetOf(shape))
    const text = said === undefined || typeof said === 'string' ? said : JSON.stringify(said)
    const { CONCEPTS, MAKER_SHAPES, PRODUCT_SHAPES, aProductGivesWay, createDocument, createNode, makerSetOf, makerTableFaults } = await loaded((folder, as) => (folder === 'azure' ? text : as))
    const doc = createDocument('Made')
    for (const concept of [CONCEPTS[0].id, 'azure-foundry', 'azure-kiln']) {
      const node = createNode({ layerId: doc.groundLayerId, concept, theme: 'tiles' })
      doc.nodes[node.id] = node
    }
    expect(Object.keys(doc.nodes)).toHaveLength(3)
    expect([makerTableFaults(), makerTableFaults()]).toEqual([[`The pack "azure": ${why} ${NO_WORD}`], [`The pack "azure": ${why} ${NO_WORD}`]])
    expect(PRODUCT_SHAPES).toEqual(products)
    expect(PRODUCT_SHAPES.map((shape) => makerSetOf(shape))).toEqual(sets)
    expect(MAKER_SHAPES.filter(([shape, own]) => of('azure')(shape) && own.length > 0)).toEqual([])
    expect(stoodOf('azure').length).toBeGreaterThan(0)
    expect(STOOD.filter(([shape, word]) => aProductGivesWay(shape, word)).map(([shape]) => shape)).toEqual(stoodOf('azure'))
  })

  it('give the shapes of a pack no set where its folder lacks its first shape: nothing throws, the sentence names the pack, the shapes keep their words and the other packs their sets', async () => {
    const without = (packs: PackFound[]): PackFound[] => packs.map((pack) => (pack.id === 'gcp' ? { ...pack, shapes: pack.shapes.filter((file) => file.id !== 'gcp-cloud-run') } : pack))
    const { MAKER_SHAPES, aProductGivesWay, createDocument, makerSetOf, makerTableFaults } = await loaded(undefined, without)
    expect(createDocument('Made').groundLayerId).toBeTruthy()
    expect(makerTableFaults()).toEqual([UNREAD_SETS('gcp', 'gcp-cloud-run')])
    const shapes = MAKER_SHAPES.map(([shape]) => shape)
    expect(shapes).not.toContain('gcp-cloud-run')
    expect(shapes.filter(of('gcp')).length).toBeGreaterThan(0)
    expect(shapes.filter((shape) => of('gcp')(shape) && makerSetOf(shape) !== undefined)).toEqual([])
    expect(shapes.filter((shape) => !of('gcp')(shape) && makerSetOf(shape) === undefined)).toEqual([])
    expect(STOOD.filter(([shape, word]) => aProductGivesWay(shape, word))).toEqual([])
  })

  it('give a pack whose folder is away no shape, no word and no set, and say both: nothing throws', async () => {
    const { MAKER_SHAPES, createDocument, makerSetOf, makerTableFaults } = await loaded(undefined, (packs) => packs.filter((pack) => pack.id !== 'gcp'))
    expect(createDocument('Made').groundLayerId).toBeTruthy()
    expect(makerTableFaults()).toEqual([`The pack "gcp": own-words.json: row 1 ("gcp-firestore") names no shape of the pack. ${NO_WORD}`, UNREAD_SETS('gcp', 'gcp-cloud-run')])
    expect(MAKER_SHAPES.map(([shape]) => shape).filter(of('gcp'))).toEqual([])
    expect([makerSetOf('gcp-firestore'), makerSetOf('azure-app-service')]).toEqual([undefined, { pack: 'azure', set: 1 }])
  })

  it('name in the rows of the sets the packs of the cloud makers, each once', async () => {
    const { MAKER_SETS, cloudMakers } = await loaded()
    expect(MAKER_SETS.map(([pack]) => pack).sort()).toEqual(cloudMakers().map((pack) => pack.id).sort())
  })

  it('end each pack with its newest shape: the last shape of a pack by its order is the last of that pack in the kept list of names, which only gains lines at its end', async () => {
    const { MAKER_SETS, MAKER_SHAPES } = await loaded()
    const kept = readFileSync(new URL('./kept/shape-names.txt', import.meta.url), 'utf8').split('\n').filter((line) => line !== '').map((line) => line.split('\t')[1])
    for (const [pack] of MAKER_SETS) {
      const ofPack = MAKER_SHAPES.map(([shape]) => shape).filter(of(pack))
      expect(kept.findLast((id) => ofPack.includes(id)), pack).toBe(ofPack.at(-1))
    }
  })
})

describe('the table of the sets', () => {
  it('imports nothing, and the tables that a browser test reads load it without the catalogue and without the door of the packs', () => {
    expect(loadedWith('src/model/makerSets.ts').files).toEqual(['src/model/makerSets.ts'])
    for (const file of ['src/testing/namedServices.ts', 'src/testing/plainPacks.ts', 'src/testing/makerPacks.ts']) {
      const files = loadedWith(file).files
      expect(files, file).toContain('src/model/makerSets.ts')
      expect(files.filter((loads) => loads === 'src/model/defaults.ts' || loads === 'src/packs/shipped.ts'), file).toEqual([])
    }
  })
})
