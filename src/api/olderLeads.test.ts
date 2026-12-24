import { describe, expect, it } from 'vitest'
import { findConcepts } from './catalogue'

const firstTwo = (typed: string): string[] =>
  findConcepts(typed)
    .slice(0, 2)
    .map((concept) => concept.id)

/**
 * Fourteen typings that find one of the eleven shapes that came later to the pack "Azure services", each with what the search listed first
 * before those shapes came and the shape that now stands right under it.
 */
const LED_BEFORE: readonly (readonly [typed: string, first: string, under: string])[] = [
  // A general shape, found by an everyday word, by its hint or by the word that it stands for.
  ['machine', 'computer', 'azure-virtual-machines'],
  ['postgres', 'database', 'azure-database-for-postgresql'],
  ['disk', 'shared-filesystem', 'azure-disk-storage'],
  ['disk storage', 'storage', 'azure-disk-storage'],
  ['static', 'lint', 'azure-static-web-apps'],
  // A service of AWS.
  ['instance', 'aws-reserved-instance-reporting', 'azure-container-instances'],
  ['instances', 'aws-elastic-inference', 'azure-container-instances'],
  ['virtual machines', 'aws-ec2', 'azure-virtual-machines'],
  ['container registry', 'aws-elastic-container-registry', 'azure-container-registry'],
  ['postgresql', 'aws-aurora', 'azure-database-for-postgresql'],
  ['mysql', 'aws-aurora', 'azure-database-for-mysql'],
  // A service of a maker that was there before, found by its hint.
  ['virtual machine', 'gcp-compute-engine', 'azure-virtual-machines'],
  ['scale', 'azure-container-apps', 'azure-virtual-machine-scale-sets'],
  // No older shape holds both words: the shape whose hint says them leads, and what was listed first for one of the two stands under it.
  ['managed disks', 'azure-disk-storage', 'databricks-managed-table'],
]

/**
 * Sixteen typings that find one of the eleven shapes that came to the pack after those, at least one for each, with what the search listed first
 * before they came and the shape that now stands right under it.
 */
const LED_BEFORE_THE_LATER_SET: readonly (readonly [typed: string, first: string, under: string])[] = [
  // A general shape or a shape of another pack, found by an everyday word, by its name or by its hint.
  ['redis', 'cache', 'azure-managed-redis'],
  ['in-memory cache', 'cache', 'azure-managed-redis'],
  ['virtual network', 'cloud-virtual-network', 'azure-virtual-network'],
  ['firewall traffic', 'net-firewall', 'azure-firewall'],
  ['private', 'cloud-private-subnet', 'azure-private-link'],
  // A service of AWS.
  ['readers', 'aws-kinesis-data-streams', 'azure-event-hubs'],
  ['listens', 'aws-eventbridge', 'azure-event-grid'],
  ['application gateway', 'aws-storage-gateway', 'azure-application-gateway'],
  ['managed firewall', 'aws-network-firewall', 'azure-firewall'],
  ['vpn', 'aws-client-vpn', 'azure-vpn-gateway'],
  ['tunnels', 'aws-site-to-site-vpn', 'azure-vpn-gateway'],
  ['express', 'aws-express-workflows', 'azure-expressroute'],
  ['private line', 'aws-direct-connect', 'azure-expressroute'],
  // A service of a maker that was there before.
  ['steps in order', 'cloudflare-workflows', 'azure-logic-apps'],
  ['addresses', 'gcp-cloud-dns', 'azure-dns'],
  ['domain names', 'gcp-cloud-dns', 'azure-dns'],
]

describe('a search of the catalogue that finds a shape of a maker that came later', () => {
  it('lists first what it listed first before the shape came, and the shape right under it', () => {
    expect(LED_BEFORE.map(([typed]) => [typed, ...firstTwo(typed)])).toEqual(LED_BEFORE)
    expect(LED_BEFORE_THE_LATER_SET.map(([typed]) => [typed, ...firstTwo(typed)])).toEqual(LED_BEFORE_THE_LATER_SET)
  })

  it('leads with the shape where the typing begins with the name of its maker', () => {
    expect(firstTwo('azure disk')[0]).toBe('azure-disk-storage')
    expect(firstTwo('azure virtual machines')).toEqual(['azure-virtual-machines', 'azure-virtual-machine-scale-sets'])
    expect(firstTwo('azure-files')[0]).toBe('azure-files')
    expect(['azure dns', 'azure firewall', 'azure virtual network', 'azure expressroute'].map((typed) => firstTwo(typed)[0])).toEqual(['azure-dns', 'azure-firewall', 'azure-virtual-network', 'azure-expressroute'])
  })

  it('leads with the shape where nothing older holds every word', () => {
    expect(firstTwo('queue storage')[0]).toBe('azure-queue-storage')
    expect(firstTwo('database for mysql')[0]).toBe('azure-database-for-mysql')
    expect(firstTwo('vmss')).toEqual(['azure-virtual-machine-scale-sets'])
    expect(['managed redis', 'event hubs', 'event grid', 'logic apps'].map((typed) => firstTwo(typed)[0])).toEqual(['azure-managed-redis', 'azure-event-hubs', 'azure-event-grid', 'azure-logic-apps'])
    expect(firstTwo('expressroute')).toEqual(['azure-expressroute'])
  })

  it('leaves a typing that leads with an older shape of a maker as it was', () => {
    expect(firstTwo('azure')).toEqual(['azure-devops', 'azure-pipelines'])
    expect(firstTwo('storage')).toEqual(['storage', 'azure-blob-storage'])
    // The typing begins with the maker's name and names neither gateway that came later: the older shape that every word finds leads.
    expect(firstTwo('azure api gateway')).toEqual(['azure-api-management', 'azure-application-gateway'])
  })
})
