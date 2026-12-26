import { describe, expect, it } from 'vitest'
import { SHIPPED_PACKS } from '../../model/defaults'
import { MAKER_SHAPES } from '../../testing/makerPacks'
import { cameAfterSet, LATER_SETS } from './makerPacksWalks'

/**
 * The twelve sets of shapes of the makers' packs that came after the first twelve shapes of Cloudflare services, in the order in which they came:
 * the first and the last shape of each in the table of twins, and how many shapes it holds, as they stood when this list was closed. A set that
 * another set of its pack came after keeps all three. The last set of a pack begins with them and ends at the last shape that the folder of the
 * pack holds. A set that came after the twelve has no line here: `LATER_SETS` says it.
 */
const TWELVE: readonly (readonly [first: string, last: string, count: number])[] = [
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
  ['gcp-cloud-armor', 'gcp-secret-manager', 4],
]
const IDS = MAKER_SHAPES.map((shape) => shape.id)
const between = ([first, last]: (typeof TWELVE)[number]): string[] => IDS.slice(IDS.indexOf(first), IDS.indexOf(last) + 1)
const SETS = LATER_SETS.map((set) => [...set])
/** The folder of the pack of a shape of a maker: what stands before the first hyphen of its id. */
const packOf = (shape: string): string => shape.slice(0, shape.indexOf('-'))
/** The shapes of a pack as its folder holds them, in the order of the pack. */
const inFolder = (pack: string): string[] => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.map((said) => said.id) ?? []
/** A set of the twelve from its first shape to the last shape of the folder of its pack. */
const toTheLast = ([first]: (typeof TWELVE)[number]): string[] => inFolder(packOf(first)).slice(inFolder(packOf(first)).indexOf(first))
/** True for a set that no set of its pack came after. */
const isLastOfItsPack = (at: number): boolean => !SETS.slice(at + 1).some((set) => packOf(set[0]) === packOf(SETS[at][0]))
/** Every set as it must stand: one of the twelve as its line says, to the last shape of its folder where it is the last set of its pack; a later set as `LATER_SETS` says it. */
const STAND = SETS.map((set, at) => (at >= TWELVE.length ? set : isLastOfItsPack(at) ? toTheLast(TWELVE[at]) : between(TWELVE[at])))

describe('the sets in which the shapes of the makers’ packs came', () => {
  it('are the twelve in the order in which they came, each from its first shape to its last in the table of twins, with as many shapes as its line says', () => {
    expect(SETS.slice(0, TWELVE.length).map((set, at) => set.slice(0, TWELVE[at][2]))).toEqual(TWELVE.map(between))
    expect(TWELVE.map((set) => between(set).length)).toEqual(TWELVE.map(([, , count]) => count))
  })

  it('end where the line of a set says, but for the last set of a pack, which ends at the last shape of the folder of the pack', () => {
    expect(SETS).toEqual(STAND)
  })

  it('hold every shape of the folders of the three packs but the first twelve of Cloudflare services, each once', () => {
    const inASet = LATER_SETS.flatMap((set) => [...set])
    expect(new Set(inASet).size).toBe(inASet.length)
    expect(IDS.filter((id) => !inASet.includes(id))).toEqual(IDS.slice(0, 12))
    expect([...IDS.slice(0, 12), ...inASet].sort()).toEqual([...new Set(IDS.map(packOf))].flatMap(inFolder).sort())
  })

  it('say of each place the shapes of the sets that came after it, and no other shape', () => {
    const asked = [...IDS, 'database', 'azure-devops', 'aws-lambda']
    const after = (at: number): string[] => STAND.slice(at + 1).flat()
    expect(STAND.map((_set, at) => asked.filter(cameAfterSet(at)))).toEqual(STAND.map((_set, at) => IDS.filter((id) => after(at).includes(id))))
  })
})
