import { describe, expect, it } from 'vitest'
import { conceptById } from '../model/defaults'
import { ourShapeOf } from './ours'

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

const azure = (name: string): string | undefined => ourShapeOf(`mxgraph.azure.${name}`)

describe('an icon of draw.io’s Azure set that is named by a service of the pack Azure services', () => {
  it('opens as the shape of that service for each of eleven labels, written with the maker’s word in front too', () => {
    for (const [icon, shape] of BY_LABEL) {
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

  it('finds no shape of the pack by a label with a word left out or in another number, and none in the set of another cloud', () => {
    expect(['virtual_machine', 'scale_sets', 'static_web_app', 'container_instance', 'registry', 'postgresql', 'mysql', 'managed_disks'].map(azure).filter((shape) => shape?.startsWith('azure-'))).toEqual([])
    expect(['mxgraph.aws4.virtual_machines', 'mxgraph.gcp2.container_registry', 'mxgraph.aws4.queue_storage'].map(ourShapeOf).filter((shape) => shape?.startsWith('azure-'))).toEqual([])
  })
})
