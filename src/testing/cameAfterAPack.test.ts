import { describe, expect, it } from 'vitest'
import { CAME_LATER, FIRST_SETS } from '../model/arrivals'
import { CONCEPTS, SHIPPED_PACKS } from '../model/defaults'
import { cameAfterEveryPack, ofAPackAfter } from './cameAfterAPack'

describe('ofAPackAfter: whether a shape came with a pack that came after this one', () => {
  it('says yes of each shape of a pack exactly where the pack stands after the folder in the order of arrival, and no of every shape of the first catalogue', () => {
    const answers = { yes: 0, no: 0 }
    for (const [at, folder] of CAME_LATER.entries()) {
      const cameAfter = ofAPackAfter(folder)
      for (const pack of SHIPPED_PACKS) {
        // A pack of the first catalogue stands nowhere in the order: its place is before every folder of it.
        const after = CAME_LATER.indexOf(pack.id) > at
        for (const shape of pack.shapes) expect(cameAfter(shape.id), `${shape.id} after ${folder}`).toBe(after)
        answers[after ? 'yes' : 'no'] += pack.shapes.length
      }
    }
    expect(answers.yes).toBeGreaterThan(0)
    expect(answers.no).toBeGreaterThan(0)
  })

  it('says no of every shape for the folder that came last, and for every folder no of an id that no pack brings, also where the id only begins as the ids of a later pack begin', () => {
    const afterTheLast = ofAPackAfter(CAME_LATER.at(-1)!)
    expect(CONCEPTS.filter((concept) => afterTheLast(concept.id)).map((concept) => concept.id)).toEqual([])

    const begunAsALaterPack = CAME_LATER.map((folder) => `${SHIPPED_PACKS.find((pack) => pack.id === folder)!.shapes[0].id}-of-no-pack-at-all`)
    const ofNoPack = ['aws-lambda', '', ...begunAsALaterPack]
    const brought = new Set(SHIPPED_PACKS.flatMap((pack) => pack.shapes.map((shape) => shape.id)))
    expect(ofNoPack.filter((id) => brought.has(id))).toEqual([])
    expect(begunAsALaterPack).toHaveLength(CAME_LATER.length)
    for (const folder of CAME_LATER) expect(ofNoPack.filter(ofAPackAfter(folder)), folder).toEqual([])
  })

  it('throws for a folder that the order of arrival does not name, and its sentence says the folder: a slip of the pen, the empty text, a pack of the first catalogue', () => {
    const ofTheFirstCatalogue = SHIPPED_PACKS.map((pack) => pack.id).filter((folder) => !CAME_LATER.includes(folder))
    expect(ofTheFirstCatalogue.length).toBeGreaterThan(0)
    for (const folder of [`${CAME_LATER[0]}s-and-more`, '', ...ofTheFirstCatalogue]) {
      expect(() => ofAPackAfter(folder), folder).toThrow(`"${folder}" is no pack that came later`)
    }
  })
})

describe('cameAfterEveryPack: whether a shape came to a pack after the first set of that pack', () => {
  it('says yes of each shape that stands in its pack after the last shape of the first set or in a pack that has no first set, and no of every other shape of a pack and of an id that no pack brings', () => {
    const later: string[] = []
    for (const pack of SHIPPED_PACKS) {
      const set = FIRST_SETS.find((one) => one.pack === pack.id)
      const end = pack.shapes.findIndex((shape) => shape.id === set?.ends)
      for (const [at, shape] of pack.shapes.entries()) {
        const past = set !== undefined && (set.ends === undefined || (end >= 0 && at > end))
        expect(cameAfterEveryPack(shape.id), shape.id).toBe(past)
        if (past) later.push(shape.id)
      }
    }
    expect(later.length).toBeGreaterThan(0)
    expect(['aws-lambda', '', ...later.map((shape) => `${shape}-of-no-pack-at-all`)].filter(cameAfterEveryPack)).toEqual([])
  })

  it('is asked beside the order of arrival, which reads such a shape with its pack: for the folder of a pack that came after that pack, ofAPackAfter says no of it', () => {
    const asked = FIRST_SETS.flatMap((set) => {
      const pack = SHIPPED_PACKS.find((taken) => taken.id === set.pack)!
      const after = CAME_LATER.slice(CAME_LATER.indexOf(set.pack) + 1)
      return after.flatMap((folder) => pack.shapes.filter((shape) => cameAfterEveryPack(shape.id)).map((shape) => ofAPackAfter(folder)(shape.id)))
    })
    expect(asked.length).toBeGreaterThan(0)
    expect(asked.filter(Boolean)).toEqual([])
  })
})
