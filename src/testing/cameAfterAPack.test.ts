import { describe, expect, it } from 'vitest'
import { CAME_LATER } from '../model/arrivals'
import { CONCEPTS, SHIPPED_PACKS } from '../model/defaults'
import { ofAPackAfter } from './cameAfterAPack'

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
