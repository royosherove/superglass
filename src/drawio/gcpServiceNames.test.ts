import { describe, expect, it } from 'vitest'
import { conceptById } from '../model/defaults'
import { ourShapeOf } from './ours'
import { arrow, cell, drawn, geometry, opened } from './testing/file'

/** Ten services of Google Cloud, each with the name of an icon of draw.io's Google Cloud set that says the words of its label, and the shape of the pack Google Cloud services that it opens as. */
const BY_LABEL: ReadonlyArray<[icon: string, shape: string]> = [
  ['app_engine', 'gcp-app-engine'],
  ['batch', 'gcp-batch'],
  ['hyperdisk', 'gcp-hyperdisk'],
  ['filestore', 'gcp-filestore'],
  ['spanner', 'gcp-spanner'],
  ['alloydb', 'gcp-alloydb'],
  ['bigtable', 'gcp-bigtable'],
  ['memorystore', 'gcp-memorystore'],
  ['dataflow', 'gcp-dataflow'],
  ['dataproc', 'gcp-dataproc'],
]

const gcp = (name: string): string | undefined => ourShapeOf(`mxgraph.gcp2.${name}`)

describe('an icon of draw.io’s Google Cloud set that is named by a service of the pack Google Cloud services', () => {
  it('opens as the shape of that service for each of ten labels, written with the words of its name in front too', () => {
    for (const [icon, shape] of BY_LABEL) {
      expect(conceptById(shape)?.id, shape).toBe(shape)
      expect([gcp(icon), gcp(`cloud_${icon}`), gcp(`google_cloud_${icon}`)], icon).toEqual([shape, shape, shape])
    }
  })

  it('opens as that shape whatever the order of the words, their case and the marks between them', () => {
    expect(['Engine-App', 'SPANNER.Cloud', 'bigtable cloud', 'Cloud-Memorystore'].map(gcp)).toEqual(['gcp-app-engine', 'gcp-spanner', 'gcp-bigtable', 'gcp-memorystore'])
  })

  it('opens as the general shape, as before, where an icon says one general word alone', () => {
    expect(['database', 'cache', 'storage', 'disk', 'files', 'memory', 'queue', 'sql'].map(gcp)).toEqual(['database', 'cache', 'storage', 'storage', 'storage', 'cache', 'queue', 'database'])
  })

  it('opens as the older shape of the pack that it named before', () => {
    expect(['cloud_run', 'bigquery', 'google_bigquery', 'cloud_storage', 'cloud_sql', 'firestore'].map(gcp)).toEqual(['gcp-cloud-run', 'gcp-bigquery', 'gcp-bigquery', 'gcp-cloud-storage', 'gcp-cloud-sql', 'gcp-firestore'])
  })

  it('opens as Dataflow and as Bigtable where an icon writes that name in two words', () => {
    expect(['data_flow', 'big_table'].map(gcp)).toEqual(['gcp-dataflow', 'gcp-bigtable'])
  })

  it('finds no shape of the later set by a name that the pack does not say, and none in the set of another cloud', () => {
    expect(['persistent_disk', 'alloydb_for_postgresql', 'gae'].map(gcp).filter((shape) => BY_LABEL.some(([, later]) => later === shape))).toEqual([])
    expect(['mxgraph.azure.spanner', 'mxgraph.aws4.bigtable', 'mxgraph.azure.app_engine'].map(ourShapeOf).filter((shape) => shape?.startsWith('gcp-'))).toEqual([])
  })

  it('opens a file whose icons say app_engine, cloud_spanner, cloud_bigtable and cloud_dataflow with as many shapes and lines as it has, each icon as the shape of its service', async () => {
    const icons = ['app_engine', 'cloud_spanner', 'cloud_bigtable', 'cloud_dataflow']
    const cells = icons.map((icon, at) => cell(`id="s${at}" value="Part ${at}" style="shape=mxgraph.gcp2.${icon};" vertex="1" parent="1"`, geometry(200 * at, 0, 78, 78)))
    const { nodes, edges } = await opened(drawn(...cells, arrow('l0', 's0', 's1'), arrow('l1', 's2', 's3')))
    expect([nodes.length, edges.length]).toEqual([4, 2])
    expect(nodes.map((node) => [node.label, node.concept])).toEqual([
      ['Part 0', 'gcp-app-engine'],
      ['Part 1', 'gcp-spanner'],
      ['Part 2', 'gcp-bigtable'],
      ['Part 3', 'gcp-dataflow'],
    ])
  })
})
