import { describe, expect, it } from 'vitest'
import { arrivalOf, CAME_LATER, cameSinceASet, leadsOnlyTypedWhole, leavesEverydayWords, OLDER_LEAD_SINCE, olderLeadInSearch, packLettersCountLeast } from './arrivals'
import { CONCEPTS, SHIPPED_PACKS } from './defaults'
import { MAKER_SETS, MAKER_SHAPES, makerSetOf, setsOfMakers } from './productShapes'

describe('when a shape came', () => {
  const place = new Map(CONCEPTS.map((concept, at) => [concept.id, at]))
  const places = (pack: string): number[] => (SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes ?? []).map((shape) => place.get(shape.id) ?? -1)
  const withTheFirst = CONCEPTS.filter((concept) => arrivalOf(concept.id) === 0).map((concept) => place.get(concept.id) ?? -1)

  it('names packs that come with the app and bring shapes, each once', () => {
    expect(CAME_LATER.filter((pack) => places(pack).length === 0)).toEqual([])
    expect(new Set(CAME_LATER).size).toBe(CAME_LATER.length)
  })

  // A pack that is new and not named would count with the first catalogue, and its shapes stand last: this row then names every pack before it.
  it('names every pack whose shapes stand in the catalogue after the first catalogue', () => {
    const lastOfTheFirst = Math.max(...withTheFirst)
    expect(CAME_LATER.filter((pack) => Math.min(...places(pack)) < lastOfTheFirst)).toEqual([])
  })

  it('is 0 for a shape of the first catalogue and the place of its pack for a later one', () => {
    expect(['ephemeral-agent', 'agent-loop', 'audit-log', 'database'].map(arrivalOf)).toEqual([0, 0, 0, 0])
    expect(arrivalOf('c4-container')).toBe(1)
    expect(arrivalOf('programs-log-file')).toBe(CAME_LATER.indexOf('programs') + 1)
    expect(arrivalOf('data-catalog')).toBe(CAME_LATER.indexOf('data-platforms') + 1)
    expect(arrivalOf('threat-step')).toBe(CAME_LATER.indexOf('threat') + 1)
    expect(arrivalOf('incident-evidence')).toBe(CAME_LATER.indexOf('incident') + 1)
    expect(arrivalOf('data-parts-pointer')).toBe(CAME_LATER.indexOf('data-parts') + 1)
    expect(arrivalOf('identity-parts-group')).toBe(CAME_LATER.indexOf('identity-parts') + 1)
    expect(arrivalOf('text-blocks-title')).toBe(CAME_LATER.indexOf('text-blocks') + 1)
    expect(arrivalOf('everyday-shop')).toBe(CAME_LATER.indexOf('everyday') + 1)
    expect(arrivalOf('business-apps-crm')).toBe(CAME_LATER.length)
  })

  it('is nothing for a shape that no pack of the app brings', () => {
    expect(arrivalOf('no-such-shape')).toBeUndefined()
  })

  it('holds to whole words the shapes of the pack “Data platforms” and of the packs after it, and no shape before', () => {
    const held = CAME_LATER.filter((pack) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.every((shape) => leadsOnlyTypedWhole(arrivalOf(shape.id) ?? 0)))
    expect(held).toEqual(CAME_LATER.slice(CAME_LATER.indexOf('data-platforms')))
    expect([0, CAME_LATER.indexOf('programs') + 1].map(leadsOnlyTypedWhole)).toEqual([false, false])
  })

  it('leaves everyday words to older shapes from the pack “Threat modelling” on, and with no shape before', () => {
    const leaving = CAME_LATER.filter((pack) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.every((shape) => leavesEverydayWords(arrivalOf(shape.id) ?? 0)))
    expect(leaving).toEqual(CAME_LATER.slice(CAME_LATER.indexOf('threat')))
    expect([0, CAME_LATER.indexOf('data-platforms') + 1].map(leavesEverydayWords)).toEqual([false, false])
  })

  it('counts a word that only the letters of the id of a pack hold least from the pack “Text blocks” on, and for no shape before', () => {
    const least = CAME_LATER.filter((pack) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.every((shape) => packLettersCountLeast(arrivalOf(shape.id) ?? 0)))
    expect(least).toEqual(CAME_LATER.slice(CAME_LATER.indexOf('text-blocks')))
    expect([0, CAME_LATER.indexOf('identity-parts') + 1].map(packLettersCountLeast)).toEqual([false, false])
  })

  it('is nothing for a service of AWS and for a shape of a copied pack, which no rule of an arrival holds', () => {
    expect(['aws-lambda', 'aws-s3', 'x-text-blocks.title'].map(arrivalOf)).toEqual([undefined, undefined, undefined])
  })
})

describe('the shapes of a cloud maker that stand under what was there before them in a search of the catalogue', () => {
  const SHAPES = MAKER_SHAPES.map(([shape]) => shape)
  const waiting = SHAPES.filter((shape) => olderLeadInSearch(shape))
  const from = (first: string, last: string): string[] => SHAPES.slice(SHAPES.indexOf(first), SHAPES.indexOf(last) + 1)
  /** The shapes of a pack from one of them to the last shape that the folder of the pack holds. */
  const toTheLast = (pack: string, first: string): string[] => {
    const held = SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.map((said) => said.id) ?? []
    return held.slice(held.indexOf(first))
  }

  it('are the shapes of Azure services from Virtual Machines to the last of its folder, then those of Google Cloud services from App Engine to the last of its folder', () => {
    expect(waiting).toEqual([...toTheLast('azure', 'azure-virtual-machines'), ...toTheLast('gcp', 'gcp-app-engine')])
  })

  it('hold what they held when the two ranges were last counted: the 29 from Virtual Machines to Machine Learning and the 18 from App Engine to Secret Manager', () => {
    const [azure, gcp] = [from('azure-virtual-machines', 'azure-machine-learning'), from('gcp-app-engine', 'gcp-secret-manager')]
    expect([azure.length, gcp.length]).toEqual([29, 18])
    expect([...azure, ...gcp].filter((shape) => !waiting.includes(shape))).toEqual([])
  })

  it('are no shape of Cloudflare services and no shape of the first set of a pack', () => {
    expect(waiting.filter((shape) => shape.startsWith('cloudflare-') || makerSetOf(shape)?.set === 1)).toEqual([])
  })

  it('are named from the first shape of a set, once for a pack', () => {
    const firsts = MAKER_SETS.flatMap(([, words]) => words)
    expect(OLDER_LEAD_SINCE.filter((since) => !firsts.includes(since))).toEqual([])
    expect(OLDER_LEAD_SINCE.map((since) => makerSetOf(since))).toEqual([
      { pack: 'azure', set: 2 },
      { pack: 'gcp', set: 2 },
    ])
  })

  it('are no shape of another pack whose id begins with the folder of a maker, and no id that the tables do not hold', () => {
    const outside = ['azure-devops', 'azure-pipelines', 'azure-data-explorer', 'x-azure.azure-files', 'azure-files-2', 'database', 'aws-ec2', '', '__proto__', 'constructor']
    expect(outside.filter((shape) => olderLeadInSearch(shape))).toEqual([])
  })

  describe('for two made packs', () => {
    const shapesOf = (pack: string, names: string): typeof MAKER_SHAPES => [...names].map((name) => [`${pack}-${name}`, []] as const)
    const waitingOf = (sets: typeof MAKER_SETS, shapes: typeof MAKER_SHAPES, since: readonly string[]): string[] => {
      const setOf = setsOfMakers(sets, shapes)
      return shapes.map(([shape]) => shape).filter((shape) => cameSinceASet(shape, since, (asked) => setOf.get(asked)))
    }
    const NORTH: (typeof MAKER_SETS)[number] = ['north', ['north-a', 'north-c']]
    const SOUTH: (typeof MAKER_SETS)[number] = ['south', ['south-a', 'south-c']]

    it('hold the set that a since names and no set before it, in the pack of that since alone', () => {
      const shapes = [...shapesOf('north', 'abcde'), ...shapesOf('south', 'abcd')]
      expect(waitingOf([NORTH, SOUTH], shapes, ['north-c'])).toEqual(['north-c', 'north-d', 'north-e'])
      expect(waitingOf([NORTH, SOUTH], shapes, [])).toEqual([])
    })

    it('stay the same in one pack where the other gains a set, and take in a new set of their own pack without a word more', () => {
      const shapes = [...shapesOf('north', 'abcdefg'), ...shapesOf('south', 'abcdef')]
      const grownSouth: (typeof MAKER_SETS)[number] = ['south', ['south-a', 'south-c', 'south-e']]
      const grownNorth: (typeof MAKER_SETS)[number] = ['north', ['north-a', 'north-c', 'north-f']]
      expect(waitingOf([NORTH, grownSouth], shapes, ['north-c'])).toEqual(['north-c', 'north-d', 'north-e', 'north-f', 'north-g'])
      expect(waitingOf([grownNorth, grownSouth], shapes, ['north-c'])).toEqual(['north-c', 'north-d', 'north-e', 'north-f', 'north-g'])
      expect(waitingOf([grownSouth, grownNorth], shapes, ['north-c', 'south-c'])).toEqual(['north-c', 'north-d', 'north-e', 'north-f', 'north-g', 'south-c', 'south-d', 'south-e', 'south-f'])
    })
  })
})
