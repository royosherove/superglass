import { describe, expect, it } from 'vitest'
import { conceptById } from '../model/defaults'
import { ourShapeOf } from './ours'
import { arrow, cell, drawn, geometry, opened } from './testing/file'

/** Eleven services of Azure, each with the name of an icon of draw.io's Azure set that says the words of its label, and the shape of the pack Azure services that it opens as. */
const BY_LABEL: ReadonlyArray<[icon: string, shape: string]> = [
  ['virtual_machines', 'azure-virtual-machines'],
  ['virtual_machine_scale_sets', 'azure-virtual-machine-scale-sets'],
  ['static_web_apps', 'azure-static-web-apps'],
  ['container_instances', 'azure-container-instances'],
  ['container_registry', 'azure-container-registry'],
  ['batch', 'azure-batch'],
  ['files', 'azure-files'],
  ['queue_storage', 'azure-queue-storage'],
  ['disk_storage', 'azure-disk-storage'],
  ['database_for_postgresql', 'azure-database-for-postgresql'],
  ['database_for_mysql', 'azure-database-for-mysql'],
]

/** The eleven services that came to the pack after those, each with the name of an icon that says the words of its label. */
const BY_LABEL_OF_THE_LATER_SET: ReadonlyArray<[icon: string, shape: string]> = [
  ['managed_redis', 'azure-managed-redis'],
  ['event_hubs', 'azure-event-hubs'],
  ['event_grid', 'azure-event-grid'],
  ['logic_apps', 'azure-logic-apps'],
  ['virtual_network', 'azure-virtual-network'],
  ['application_gateway', 'azure-application-gateway'],
  ['dns', 'azure-dns'],
  ['firewall', 'azure-firewall'],
  ['vpn_gateway', 'azure-vpn-gateway'],
  ['expressroute', 'azure-expressroute'],
  ['private_link', 'azure-private-link'],
]

/** The seven services of the fourth set, each with the name of an icon that says the words of its label. */
const BY_LABEL_OF_THE_FOURTH_SET: ReadonlyArray<[icon: string, shape: string]> = [
  ['entra_id', 'azure-entra-id'],
  ['managed_identities', 'azure-managed-identities'],
  ['monitor', 'azure-monitor'],
  ['application_insights', 'azure-application-insights'],
  ['log_analytics', 'azure-log-analytics'],
  ['foundry', 'azure-foundry'],
  ['machine_learning', 'azure-machine-learning'],
]

const azure = (name: string): string | undefined => ourShapeOf(`mxgraph.azure.${name}`)

describe('an icon of draw.io’s Azure set that is named by a service of the pack Azure services', () => {
  it('opens as the shape of that service for each of twenty-nine labels, eleven of each of two sets and seven of the fourth, written with the maker’s word in front too', () => {
    for (const [icon, shape] of [...BY_LABEL, ...BY_LABEL_OF_THE_LATER_SET, ...BY_LABEL_OF_THE_FOURTH_SET]) {
      expect(conceptById(shape)?.id, shape).toBe(shape)
      expect([azure(icon), azure(`azure_${icon}`)], icon).toEqual([shape, shape])
    }
  })

  it('opens as that shape whatever the order of the words, their case and the marks between them', () => {
    expect(['Scale-Sets_Virtual_Machine', 'registry container', 'Storage.Queue', 'PostgreSQL_for_Database', 'apps-web-static'].map(azure)).toEqual([
      'azure-virtual-machine-scale-sets',
      'azure-container-registry',
      'azure-queue-storage',
      'azure-database-for-postgresql',
      'azure-static-web-apps',
    ])
  })

  it('opens as the scale sets by the short word that people say for them', () => {
    expect(azure('vmss')).toBe('azure-virtual-machine-scale-sets')
  })

  it('opens as the general shape, as before, where an icon says one general word alone', () => {
    expect(['database', 'queue', 'storage', 'disk', 'service', 'postgres'].map(azure)).toEqual(['database', 'queue', 'storage', 'storage', 'service', 'database'])
  })

  it('opens as the older shape of the pack that it named before', () => {
    expect(['storage_blob', 'sql_database', 'service_bus', 'key_vault', 'aks'].map(azure)).toEqual(['azure-blob-storage', 'azure-sql-database', 'azure-service-bus', 'azure-key-vault', 'azure-kubernetes-service'])
  })

  it('opens as the general Cache, as before, where an icon says redis alone', () => {
    expect(azure('redis')).toBe('cache')
  })

  it('opens as ExpressRoute where an icon writes that name in two words', () => {
    expect(azure('express_route')).toBe('azure-expressroute')
  })

  it('finds no shape of the later set, among the names of the catalogue, by a short word or by a label that is spelled otherwise', () => {
    expect(['vnet', 'event_hub', 'logic_app', 'app_gateway', 'vpn'].map(azure).filter((shape) => shape?.startsWith('azure-'))).toEqual([])
  })

  it('opens a file whose icons say dns, firewall, virtual_network and vpn_gateway with as many shapes and lines as it has, each icon as the shape of its service', async () => {
    const icons = ['dns', 'firewall', 'virtual_network', 'vpn_gateway']
    const cells = icons.map((icon, at) => cell(`id="s${at}" value="Part ${at}" style="shape=mxgraph.azure.${icon};" vertex="1" parent="1"`, geometry(200 * at, 0, 78, 78)))
    const { nodes, edges } = await opened(drawn(...cells, arrow('l0', 's0', 's1'), arrow('l1', 's2', 's3')))
    expect([nodes.length, edges.length]).toEqual([4, 2])
    expect(nodes.map((node) => [node.label, node.concept])).toEqual([
      ['Part 0', 'azure-dns'],
      ['Part 1', 'azure-firewall'],
      ['Part 2', 'azure-virtual-network'],
      ['Part 3', 'azure-vpn-gateway'],
    ])
  })

  it('opens as Entra ID and as Foundry where an icon writes the word Microsoft in front', () => {
    expect(['microsoft_entra_id', 'microsoft_foundry'].map(azure)).toEqual(['azure-entra-id', 'azure-foundry'])
  })

  it('opens as Data Factory by the words of its label and of its name, whatever their order and their case, and by its plural as no shape', () => {
    const named = ['data_factory', 'azure_data_factory', 'factory_data', 'DATA.factory']
    expect(named.map(azure)).toEqual(named.map(() => 'azure-data-factory'))
    expect(['data_factories', 'factory'].map(azure)).toEqual([undefined, undefined])
    expect(['mxgraph.aws4.data_factory', 'mxgraph.gcp2.data_factory', 'data_factory'].map(ourShapeOf)).toEqual([undefined, undefined, undefined])
  })

  it('finds no shape, as before, where an icon of another set or of no set says monitor, foundry or machine_learning', () => {
    const icons = ['mxgraph.aws4.monitor', 'mxgraph.gcp2.monitor', 'monitor', 'mxgraph.aws4.foundry', 'mxgraph.gcp2.machine_learning', 'machine_learning']
    expect(icons.map(ourShapeOf).filter((shape) => shape !== undefined)).toEqual([])
  })

  it('opens a file whose icons say monitor, log_analytics and machine_learning with as many shapes and lines as it has, each icon as the shape of its service', async () => {
    const icons = ['monitor', 'log_analytics', 'machine_learning']
    const cells = icons.map((icon, at) => cell(`id="s${at}" value="Harbour ${at}" style="shape=mxgraph.azure.${icon};" vertex="1" parent="1"`, geometry(200 * at, 0, 78, 78)))
    const { nodes, edges } = await opened(drawn(...cells, arrow('l0', 's0', 's1'), arrow('l1', 's1', 's2')))
    expect([nodes.length, edges.length]).toEqual([3, 2])
    expect(nodes.map((node) => [node.label, node.concept])).toEqual([
      ['Harbour 0', 'azure-monitor'],
      ['Harbour 1', 'azure-log-analytics'],
      ['Harbour 2', 'azure-machine-learning'],
    ])
  })

  it('finds no shape of the pack, among the names of the catalogue, by a label with a word left out or in another number, and none in the set of another cloud', () => {
    expect(['virtual_machine', 'scale_sets', 'static_web_app', 'container_instance', 'registry', 'postgresql', 'mysql', 'managed_disks'].map(azure).filter((shape) => shape?.startsWith('azure-'))).toEqual([])
    expect(['mxgraph.aws4.virtual_machines', 'mxgraph.gcp2.container_registry', 'mxgraph.aws4.queue_storage'].map(ourShapeOf).filter((shape) => shape?.startsWith('azure-'))).toEqual([])
  })
})
