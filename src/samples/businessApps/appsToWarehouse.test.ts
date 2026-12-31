import { describe, expect, it } from 'vitest'
import { createFromOps } from '../../api/ops'
import { conceptById, SHIPPED_PACKS } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadedWith } from '../../testing/imports'
import { SAMPLES } from '../index'
import { APPS_TO_WAREHOUSE_CARD_NAME, appsToWarehouse } from './appsToWarehouse'
import { APPS_TO_WAREHOUSE_NAME, APPS_TO_WAREHOUSE_OPS } from './appsToWarehouseOps'

/**
 * "From business apps to a warehouse" is a kept drawing: the diagram file that the app writes of the operations of appsToWarehouseOps.ts. The
 * file is never edited by hand. A change of the operations or of what the app makes of them changes it on purpose, by the one command below.
 */
const WRITES_THE_DRAWING = 'npx vitest run src/samples/businessApps/appsToWarehouse.test.ts -u'
const CHANGED = `The drawing that the operations make changed. If that was meant, write the kept drawing anew with "${WRITES_THE_DRAWING}" and read the difference before you commit it.`

const HERE = 'src/samples/businessApps'

/** The id that stands in the kept file: every making draws a new one, and the example gives each load its own. */
const KEPT_ID = 'd_apps_to_warehouse'

const made = () => createFromOps(APPS_TO_WAREHOUSE_NAME, APPS_TO_WAREHOUSE_OPS)
const asKept = (doc: ArchDocument): string => serializeDocument({ ...doc, id: KEPT_ID })

/** What each line says, between the names of its two shapes. */
const linesOf = (doc: ArchDocument): string[] =>
  Object.values(doc.edges).map((edge) => `${doc.nodes[edge.source.nodeId].label} -> ${doc.nodes[edge.target.nodeId].label}: ${edge.label}`)

describe('the example "From business apps to a warehouse"', () => {
  it('keeps the drawing that its operations make today, with no warning, but for the id of the document', async () => {
    const { doc, warnings } = made()
    expect(warnings).toEqual([])
    await expect(asKept(doc), CHANGED).toMatchFileSnapshot('./appsToWarehouse.json')
  })

  it('hands out the kept drawing as a file of it is read, with no repair, under its name and with a new id at every load', () => {
    const read = parseDocument(asKept(appsToWarehouse()))
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual({ ...appsToWarehouse(), id: KEPT_ID })
    expect(appsToWarehouse().id).not.toBe(appsToWarehouse().id)
    expect([appsToWarehouse().name, APPS_TO_WAREHOUSE_CARD_NAME]).toEqual([APPS_TO_WAREHOUSE_NAME, APPS_TO_WAREHOUSE_NAME])
  })

  it('loads nothing of the operations with the examples: the kept file alone', () => {
    expect([...loadedWith(`${HERE}/appsToWarehouse.ts`).others.keys()]).toEqual([`${HERE}/appsToWarehouse.json`])
    expect(loadedWith('src/samples/index.ts').files).not.toContain(`${HERE}/appsToWarehouseOps.ts`)
  })

  it('stands last on the tab Data', () => {
    expect(SAMPLES.filter((sample) => sample.category === 'data').at(-1)).toMatchObject({ id: 'apps-to-warehouse', name: APPS_TO_WAREHOUSE_NAME })
  })

  it('leads three apps through one data connector into the warehouse, which a dashboard and an agent read', () => {
    expect(linesOf(appsToWarehouse())).toEqual([
      'CRM -> Data connector: customers and deals',
      'Help desk -> Data connector: questions',
      'Online shop -> Data connector: orders',
      'Data connector -> Data warehouse: each night',
      'Data warehouse -> Sales dashboard: sales by week',
      'Data warehouse -> AI agent: what it looks up',
    ])
  })

  it('names no product: each shape of Business apps in it is a general one', () => {
    const general = ['business-apps-crm', 'business-apps-help-desk', 'business-apps-web-shop', 'business-apps-data-connector']
    const ofThePack = SHIPPED_PACKS.find((pack) => pack.id === 'business-apps')?.shapes.map((shape) => shape.id) ?? []
    const drawn = Object.values(appsToWarehouse().nodes).map((node) => node.concept ?? '')
    expect(drawn.filter((concept) => ofThePack.includes(concept))).toEqual(general)
    expect(drawn.filter((concept) => conceptById(concept) === undefined)).toEqual([])
  })
})
