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

/** The four services of the third set, each with the names of icons that say the words of its label and of its name, with and without the word of the maker. */
const BY_NAME_OF_THE_THIRD_SET: ReadonlyArray<readonly [shape: string, ...icons: string[]]> = [
  ['gcp-cloud-tasks', 'cloud_tasks', 'google_cloud_tasks'],
  ['gcp-cloud-scheduler', 'cloud_scheduler', 'google_cloud_scheduler'],
  ['gcp-workflows', 'workflows', 'cloud_workflows', 'google_workflows', 'google_cloud_workflows'],
  ['gcp-apigee', 'apigee', 'cloud_apigee', 'google_cloud_apigee'],
]

const gcp = (name: string): string | undefined => ourShapeOf(`mxgraph.gcp2.${name}`)

describe('an icon of draw.io’s Google Cloud set that is named by a service of the pack Google Cloud services', () => {
  it('opens as the shape of that service for each of ten labels, written with the words of its name in front too, and for each of the four of the third set by the words of its label and of its name', () => {
    for (const [icon, shape] of BY_LABEL) {
      expect(conceptById(shape)?.id, shape).toBe(shape)
      expect([gcp(icon), gcp(`cloud_${icon}`), gcp(`google_cloud_${icon}`)], icon).toEqual([shape, shape, shape])
    }
    for (const [shape, ...icons] of BY_NAME_OF_THE_THIRD_SET) {
      expect(conceptById(shape)?.id, shape).toBe(shape)
      expect(icons.map(gcp), shape).toEqual(icons.map(() => shape))
    }
  })

  it('opens as Cloud Tasks and as Cloud Scheduler whatever the order of the words, their case and the marks between them', () => {
    expect(['Tasks-Cloud', 'SCHEDULER.cloud'].map(gcp)).toEqual(['gcp-cloud-tasks', 'gcp-cloud-scheduler'])
  })

  it('finds no shape where an icon says tasks, task, scheduler, schedule or workflow alone, and opens gateway, queue and api_gateway as the general shapes, as before', () => {
    expect(['tasks', 'task', 'scheduler', 'schedule', 'workflow'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['gateway', 'queue', 'api_gateway'].map(gcp)).toEqual(['gateway', 'queue', 'gateway'])
  })

  it('finds no shape, as before, where an icon of another set or of no set says workflows, cloud_tasks, cloud_scheduler or apigee', () => {
    const icons = ['mxgraph.aws4.workflows', 'mxgraph.azure.workflows', 'workflows', 'mxgraph.aws4.cloud_tasks', 'cloud_tasks', 'mxgraph.azure.cloud_scheduler', 'cloud_scheduler', 'mxgraph.aws4.apigee', 'apigee']
    expect(icons.map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens a file whose icons say cloud_tasks, cloud_scheduler, workflows and apigee with as many shapes and lines as it has, each icon as the shape of its service', async () => {
    const icons = ['cloud_tasks', 'cloud_scheduler', 'workflows', 'apigee']
    const cells = icons.map((icon, at) => cell(`id="s${at}" value="Quay ${at}" style="shape=mxgraph.gcp2.${icon};" vertex="1" parent="1"`, geometry(200 * at, 0, 78, 78)))
    const { nodes, edges } = await opened(drawn(...cells, arrow('l0', 's0', 's1'), arrow('l1', 's2', 's3')))
    expect([nodes.length, edges.length]).toEqual([4, 2])
    expect(nodes.map((node) => [node.label, node.concept])).toEqual([
      ['Quay 0', 'gcp-cloud-tasks'],
      ['Quay 1', 'gcp-cloud-scheduler'],
      ['Quay 2', 'gcp-workflows'],
      ['Quay 3', 'gcp-apigee'],
    ])
  })

  it('opens as Google Cloud Armor by the words of its label and of its name, whatever their order, their case and the marks between them', () => {
    expect(conceptById('gcp-cloud-armor')?.id).toBe('gcp-cloud-armor')
    expect(['cloud_armor', 'google_cloud_armor', 'Armor-Cloud'].map(gcp)).toEqual(Array(3).fill('gcp-cloud-armor'))
  })

  it('finds no shape where an icon says armor alone, and none for cloud_armor in the set of another cloud or in no set', () => {
    expect(['armor', 'firewall', 'security'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['mxgraph.aws4.cloud_armor', 'mxgraph.azure.cloud_armor', 'cloud_armor'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens a file whose icons say cloud_armor and cloud_dns with as many shapes and lines as it has, each icon as the shape of its service', async () => {
    const icons = ['cloud_armor', 'cloud_dns']
    const cells = icons.map((icon, at) => cell(`id="s${at}" value="Pier ${at}" style="shape=mxgraph.gcp2.${icon};" vertex="1" parent="1"`, geometry(200 * at, 0, 78, 78)))
    const { nodes, edges } = await opened(drawn(...cells, arrow('l0', 's0', 's1')))
    expect([nodes.length, edges.length]).toEqual([2, 1])
    expect(nodes.map((node) => [node.label, node.concept])).toEqual([
      ['Pier 0', 'gcp-cloud-armor'],
      ['Pier 1', 'gcp-cloud-dns'],
    ])
  })

  it('opens as Google Cloud Interconnect by the words of its label and of its name, whatever their order, their case and the marks between them', () => {
    expect(conceptById('gcp-cloud-interconnect')?.id).toBe('gcp-cloud-interconnect')
    expect(['cloud_interconnect', 'google_cloud_interconnect', 'INTERCONNECT.cloud'].map(gcp)).toEqual(Array(3).fill('gcp-cloud-interconnect'))
  })

  it('finds no shape where an icon says interconnect alone or with another word, and none for cloud_interconnect in the set of another cloud or in no set', () => {
    expect(['interconnect', 'dedicated_interconnect', 'partner_interconnect'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['mxgraph.aws4.cloud_interconnect', 'mxgraph.azure.cloud_interconnect', 'cloud_interconnect'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens as Google Cloud VPN by the words of its label and of its name, whatever their order, their case and the marks between them', () => {
    expect(conceptById('gcp-cloud-vpn')?.id).toBe('gcp-cloud-vpn')
    expect(['cloud_vpn', 'google_cloud_vpn', 'VPN.cloud'].map(gcp)).toEqual(Array(3).fill('gcp-cloud-vpn'))
  })

  it('finds no shape where an icon says vpn alone or with another word, and none for cloud_vpn in the set of another cloud or in no set', () => {
    expect(['vpn', 'vpn_gateway', 'ha_vpn'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['mxgraph.aws4.cloud_vpn', 'mxgraph.azure.cloud_vpn', 'cloud_vpn'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens as Google Cloud Secret Manager by the words of its label and of its name, whatever their order, their case and the marks between them', () => {
    expect(conceptById('gcp-secret-manager')?.id).toBe('gcp-secret-manager')
    expect(['secret_manager', 'google_cloud_secret_manager', 'MANAGER.secret'].map(gcp)).toEqual(Array(3).fill('gcp-secret-manager'))
  })

  it('finds no shape where an icon says secret alone or with another word, and none for secret_manager in the set of another cloud or in no set', () => {
    expect(['secret', 'secret_store', 'key_manager'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['mxgraph.aws4.secret_manager', 'mxgraph.azure.secret_manager', 'secret_manager'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens as Google Cloud KMS by the words of its label and of its name, whatever their order, their case and the marks between them', () => {
    expect(conceptById('gcp-cloud-kms')?.id).toBe('gcp-cloud-kms')
    expect(['cloud_kms', 'google_cloud_kms', 'KMS.cloud'].map(gcp)).toEqual(Array(3).fill('gcp-cloud-kms'))
  })

  it('finds no shape by a name of the catalogue where an icon says kms alone or the long name of the service, and none for cloud_kms in the set of another cloud or in no set', () => {
    expect(['kms', 'kms_key', 'key_management', 'key_management_service', 'cloud_key_management_service'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['mxgraph.aws4.cloud_kms', 'mxgraph.azure.cloud_kms', 'cloud_kms'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens as Google Cloud Security Command Center by the words of its label and of its name, whatever their order, their case and the marks between them', () => {
    expect(conceptById('gcp-security-command-center')?.id).toBe('gcp-security-command-center')
    const named = ['security_command_center', 'cloud_security_command_center', 'google_cloud_security_command_center', 'Center.Command.SECURITY']
    expect(named.map(gcp)).toEqual(named.map(() => 'gcp-security-command-center'))
  })

  it('finds no shape where an icon says security alone, command_center, security_center or cloud_security_scanner, and none for security_command_center in the set of another cloud or in no set', () => {
    expect(['security', 'command_center', 'security_center', 'cloud_security_scanner'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['mxgraph.aws4.security_command_center', 'mxgraph.azure.security_command_center', 'security_command_center'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens as Google Cloud Monitoring by the words of its label and of its name, whatever their order, their case and the marks between them', () => {
    expect(conceptById('gcp-cloud-monitoring')?.id).toBe('gcp-cloud-monitoring')
    const named = ['cloud_monitoring', 'google_cloud_monitoring', 'MONITORING.cloud']
    expect(named.map(gcp)).toEqual(named.map(() => 'gcp-cloud-monitoring'))
  })

  it('opens as Google Cloud Logging by the words of its label and of its name, whatever their order, their case and the marks between them, and as no shape in the set of another cloud or in no set', () => {
    expect(conceptById('gcp-cloud-logging')?.id).toBe('gcp-cloud-logging')
    const named = ['cloud_logging', 'google_cloud_logging', 'LOGGING.cloud']
    expect(named.map(gcp)).toEqual(named.map(() => 'gcp-cloud-logging'))
    expect(['mxgraph.aws4.cloud_logging', 'mxgraph.azure.cloud_logging', 'cloud_logging'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens as Google Cloud Gemini platform by the words of its id, of its label and of its name, whatever their order, their case and the marks between them, and as no shape in the set of another cloud or in no set', () => {
    expect(conceptById('gcp-vertex-ai')?.id).toBe('gcp-vertex-ai')
    const named = ['vertex_ai', 'google_vertex_ai', 'ai_vertex', 'VERTEX.ai', 'gemini_platform', 'google_cloud_gemini_platform', 'platform_gemini', 'PLATFORM.gemini']
    expect(named.map(gcp)).toEqual(named.map(() => 'gcp-vertex-ai'))
    const elsewhere = ['mxgraph.aws4.vertex_ai', 'mxgraph.azure.vertex_ai', 'vertex_ai', 'mxgraph.aws4.gemini_platform', 'mxgraph.azure.gemini_platform', 'gemini_platform']
    expect(elsewhere.map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens as Google Cloud VPC by the words of its id, of its label and of its name, whatever their order and their case, and vpc alone finds what it found', () => {
    const named = ['virtual_private_cloud', 'google_virtual_private_cloud', 'cloud_virtual_private', 'VIRTUAL.private.CLOUD', 'cloud_vpc', 'google_cloud_vpc']
    expect(named.map(gcp)).toEqual(named.map(() => 'gcp-virtual-private-cloud'))
    expect(gcp('vpc')).toBe('boundary')
    const elsewhere = ['mxgraph.aws4.virtual_private_cloud', 'mxgraph.azure.virtual_private_cloud', 'virtual_private_cloud']
    expect(elsewhere.map(ourShapeOf).filter((shape) => shape === 'gcp-virtual-private-cloud')).toEqual([])
  })

  it('opens as Google Cloud IAM by the words of its id, of its label and of its name, whatever their order and their case, and iam alone finds what it found', () => {
    const named = ['identity_and_access_management', 'google_identity_and_access_management', 'access_and_identity_management', 'IDENTITY.and.access.MANAGEMENT', 'cloud_iam', 'google_cloud_iam']
    expect(named.map(gcp)).toEqual(named.map(() => 'gcp-identity-and-access-management'))
    expect(gcp('iam')).toBe(undefined)
    const elsewhere = ['mxgraph.aws4.identity_and_access_management', 'mxgraph.azure.identity_and_access_management', 'identity_and_access_management']
    expect(elsewhere.map(ourShapeOf).filter((shape) => shape === 'gcp-identity-and-access-management')).toEqual([])
  })

  it('opens as Google Cloud NAT by the words of its id, of its label and of its name, whatever their order and their case, and nat alone finds what it found', () => {
    const named = ['cloud_nat', 'google_cloud_nat', 'nat_cloud', 'CLOUD.nat']
    expect(named.map(gcp)).toEqual(named.map(() => 'gcp-cloud-nat'))
    expect(gcp('nat')).toBe(undefined)
    const elsewhere = ['mxgraph.aws4.cloud_nat', 'mxgraph.azure.cloud_nat', 'cloud_nat']
    expect(elsewhere.map(ourShapeOf).filter((shape) => shape === 'gcp-cloud-nat')).toEqual([])
  })

  it('finds no shape where an icon says gemini alone, platform alone, vertex alone, ai_platform or ai_platform_unified', () => {
    expect(['gemini', 'platform', 'vertex', 'ai_platform', 'ai_platform_unified'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('finds no shape where an icon says monitoring alone, logging alone, stackdriver or operations, and none for cloud_monitoring in the set of another cloud or in no set', () => {
    expect(['monitoring', 'logging', 'stackdriver', 'operations'].map(gcp).filter((shape) => shape !== undefined)).toEqual([])
    expect(['mxgraph.aws4.cloud_monitoring', 'mxgraph.azure.cloud_monitoring', 'cloud_monitoring'].map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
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

  it('finds no shape of the later set, among the names of the catalogue, by a name that the pack does not say, and none in the set of another cloud', () => {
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
