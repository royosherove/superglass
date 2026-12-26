import { describe, expect, it } from 'vitest'
import { MAKER_SHAPES } from '../../testing/makerPacks'
import { cameAfterSet, LATER_SETS } from './makerPacksWalks'

/**
 * The eleven sets of shapes of the makers' packs that came after the first twelve shapes of Cloudflare services, in the order in which they came:
 * the first and the last shape of each in the table of twins, and how many shapes it holds.
 */
const ELEVEN: readonly (readonly [first: string, last: string, count: number])[] = [
  ['cloudflare-containers', 'cloudflare-network-interconnect', 12],
  ['azure-app-service', 'azure-key-vault', 12],
  ['gcp-cloud-run', 'gcp-cloud-dns', 12],
  ['cloudflare-registrar', 'cloudflare-network-firewall', 8],
  ['cloudflare-workflows', 'cloudflare-ai-gateway', 3],
  ['cloudflare-client-side-security', 'cloudflare-email-security', 4],
  ['azure-virtual-machines', 'azure-database-for-mysql', 11],
  ['azure-managed-redis', 'azure-private-link', 11],
  ['gcp-app-engine', 'gcp-dataproc', 10],
  ['azure-entra-id', 'azure-machine-learning', 7],
  ['gcp-cloud-tasks', 'gcp-apigee', 4],
]
const IDS = MAKER_SHAPES.map((shape) => shape.id)
const between = ([first, last]: (typeof ELEVEN)[number]): string[] => IDS.slice(IDS.indexOf(first), IDS.indexOf(last) + 1)

describe('the sets in which the shapes of the makers’ packs came', () => {
  it('are eleven in the order in which they came, each from its first shape to its last in the table of twins', () => {
    expect(LATER_SETS.map((set) => [...set])).toEqual(ELEVEN.map(between))
    expect(LATER_SETS.map((set) => set.size)).toEqual(ELEVEN.map(([, , count]) => count))
  })

  it('hold 94 shapes, each once, and none of the first twelve of Cloudflare services', () => {
    const inASet = LATER_SETS.flatMap((set) => [...set])
    expect(inASet).toHaveLength(94)
    expect(IDS.filter((id) => !inASet.includes(id))).toEqual(IDS.slice(0, 12))
  })

  it('say of each place the shapes of the sets that came after it, and no other shape', () => {
    const asked = [...IDS, 'database', 'azure-devops', 'aws-lambda']
    const after = (at: number): string[] => ELEVEN.slice(at + 1).flatMap(between)
    expect(ELEVEN.map((_set, at) => asked.filter(cameAfterSet(at)))).toEqual(ELEVEN.map((_set, at) => IDS.filter((id) => after(at).includes(id))))
    expect(ELEVEN.map((_set, at) => after(at).length)).toEqual([82, 70, 58, 50, 47, 43, 32, 21, 11, 4, 0])
  })
})
