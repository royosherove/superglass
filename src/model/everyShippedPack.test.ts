import { describe, expect, it } from 'vitest'
import { shippedPacks, shippedTable } from '../packs/shipped'
import { barPacks, cloudMakerPacks, packGroups } from '../ui/rail/packGroups'
import { arrivalOf } from './arrivals'
import { AWS_FOLDER } from './awsRowsRead'
import { cloudMakers } from './cloudMakers'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, conceptById, CONCEPTS, createDocument, createNode, EVERY_SHIPPED_PACK, SHIPPED_PACKS, SHIPPED_ROW_PACKS } from './defaults'
import { packFacts } from './packFacts'
import { kindsFor } from './putIn'

/**
 * The folder of rows as a pack among the packs of the app: it holds the shapes of its rows, and one list names
 * every pack for whoever lists what comes with the app. The catalogue, and every rule that reads the packs whose
 * shapes are files, stand as they did.
 */
const ofRows = () => SHIPPED_ROW_PACKS.find((pack) => pack.id === AWS_FOLDER)
const idOf = ({ id }: { id: string }): string => id

describe('the folder of rows among the packs that come with the app', () => {
  it('holds the shapes of its rows, the services and then the parts: each is the very object of its list, and its id finds it', () => {
    const lists = [...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS]
    const held = ofRows()?.shapes ?? []
    expect(lists.length).toBeGreaterThan(0)
    expect(held).toHaveLength(lists.length)
    expect(lists.flatMap((shape, at) => (held[at] === shape && conceptById(shape.id) === shape ? [] : [shape.id]))).toEqual([])
  })

  it('stands in one list with every other folder of the app: each once, in the order of the folders, as the very objects of the two lists', () => {
    const ofTheTwo = [...SHIPPED_PACKS, ...SHIPPED_ROW_PACKS]
    expect(EVERY_SHIPPED_PACK.map(idOf)).toEqual(shippedPacks().map(idOf))
    expect(EVERY_SHIPPED_PACK).toHaveLength(ofTheTwo.length)
    expect(EVERY_SHIPPED_PACK.filter((pack) => !ofTheTwo.includes(pack))).toEqual([])
  })

  it('is made once as the model loads: a second reading answers the same list, and the folder the same shapes', async () => {
    const again = await import('./defaults')
    expect(again.EVERY_SHIPPED_PACK).toBe(EVERY_SHIPPED_PACK)
    expect(again.EVERY_SHIPPED_PACK.find((pack) => pack.id === AWS_FOLDER)?.shapes).toBe(ofRows()?.shapes)
  })
})

describe('what rules by the catalogue, beside a folder of rows that holds its shapes', () => {
  const files = shippedPacks().filter(({ id }) => shippedTable(id) === undefined)

  it('SHIPPED_PACKS is the folders whose shapes are files, and the catalogue is the shapes of those files alone', () => {
    expect(SHIPPED_PACKS.map(idOf)).toEqual(files.map(idOf))
    expect(SHIPPED_PACKS.map(idOf)).not.toContain(AWS_FOLDER)
    expect(CONCEPTS).toHaveLength(files.reduce((sum, folder) => sum + folder.shapes.length, 0))
    expect(CONCEPTS.filter((concept) => ofRows()?.shapes.includes(concept))).toEqual([])
  })

  it('three shapes of the catalogue say where AWS shelves them, and one more bears the word in its id', () => {
    expect(CONCEPTS.filter((concept) => concept.aws !== undefined).map(idOf).sort()).toEqual(['bedrock', 'codepipeline', 'sagemaker-endpoint'])
    expect(CONCEPTS.filter((concept) => concept.id.includes(AWS_FOLDER)).map(idOf)).toEqual(['aws-context'])
  })

  it('a service and a part of a service came with no pack: neither has an arrival', () => {
    expect([AWS_CONCEPTS[0], AWS_RESOURCE_CONCEPTS[0]].map((shape) => arrivalOf(shape.id))).toEqual([undefined, undefined])
  })

  it('the makers of cloud services are packs of files, and no list of the Library, of the left bar or of the facts of the packs names the folder', () => {
    expect(cloudMakers().filter((pack) => !SHIPPED_PACKS.includes(pack))).toEqual([])
    expect([...cloudMakers(), ...packFacts()].map(idOf)).not.toContain(AWS_FOLDER)
    expect([...packGroups(), ...barPacks(), ...cloudMakerPacks()].map((group) => group.pack)).not.toContain(AWS_FOLDER)
  })

  it.each(['aws-account', 'aws-lambda'])('Put in offers round %s the first kinds that it offers round a shape of no pack', (concept) => {
    const doc = createDocument()
    const shape = createNode({ concept, layerId: doc.layers[0].id, x: 0, z: 0, size: { width: 104, depth: 110 } })
    doc.nodes[shape.id] = shape
    expect(conceptById(concept)).toBeDefined()
    expect(kindsFor(doc, [shape.id]).first.map((row) => row.kind.label)).toEqual(['Boundary', 'Tenant', 'Stage'])
  })
})
