import { describe, expect, it } from 'vitest'
import { CRUMB, brandOf, file } from '../look/testing/brandsMadeUp'
import type { Brand } from '../look/brand'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import type { Op } from './ops'
import { judgeSentArtwork } from './sentArtwork'

const LOGO = '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#4a1d3f"/><circle cx="20" cy="10" r="6" fill="#f7f1e5"/></svg>'
const SEAL = '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="#b5482a"/></svg>'
const kept = (svg: string): string => {
  const judged = judgeSentArtwork(svg)
  if ('refusal' in judged) throw new Error(judged.refusal)
  return judged.artSvg
}
const SIGNED = { ...CRUMB, start: undefined, pictures: { logo: LOGO, Seal: SEAL } }

const door = (brands: Record<string, Brand>) => ({ brands: { named: (id: string) => (Object.hasOwn(brands, id) ? { brand: brands[id] } : null), ids: () => Object.keys(brands) } })
const here = door({ crumb: brandOf(SIGNED), plain: brandOf(CRUMB), sealed: brandOf(file({ pictures: { seal: SEAL } })) })
const wearing = (id: string): ArchDocument => applyOps(createDocument('Bakery'), [{ op: 'setSettings', brand: id }], here).doc
const run = (doc: ArchDocument, ops: Op[], options = here): ArchDocument => applyOps(doc, ops, options).doc
const refusal = (doc: ArchDocument, ops: Op[], options: object = here): string => {
  try {
    applyOps(doc, ops, options)
  } catch (error) {
    return (error as Error).message
  }
  return 'nothing was refused'
}

describe('"brand:logo" in the place of a picture', () => {
  it('is the logo of the brand that the drawing wears, kept in the shape as any picture is', () => {
    const doc = run(wearing('crumb'), [{ op: 'addShape', id: 'mark', artSvg: 'brand:logo' }, { op: 'addShape', id: 'seal', artSvg: ' Brand:SEAL ' }])
    expect(doc.nodes.mark).toMatchObject({ kind: 'art', artSvg: kept(LOGO) })
    expect(doc.nodes.seal.artSvg).toBe(kept(SEAL))
    expect(JSON.stringify(doc)).not.toContain('brand:logo')
    expect(run(doc, [{ op: 'updateShape', shape: 'seal', artSvg: 'brand:logo' }]).nodes.seal.artSvg).toBe(kept(LOGO))
  })

  it('stands up as a part of a figure', () => {
    const [byName, bySvg] = ['brand:logo', LOGO].map((svg) => run(wearing('crumb'), [{ op: 'addShape', id: 'sign', parts: [{ is: 'svg', svg }] }] as unknown as Op[]).nodes.sign.parts)
    expect(byName).toBeDefined()
    expect(byName).toEqual(bySvg)
  })

  it('is there in the batch that lays the brand as an object, and after it no more', () => {
    const doc = run(createDocument('Bakery'), [{ op: 'setSettings', brand: SIGNED }, { op: 'addShape', id: 'mark', artSvg: 'brand:logo' }], {} as never)
    expect(doc.nodes.mark.artSvg).toBe(kept(LOGO))
    expect(refusal(doc, [{ op: 'addShape', artSvg: 'brand:logo' }])).toContain('The brand "Crumb & Kettle" was sent as an object, and a drawing keeps no pictures of a brand: send the picture itself as SVG')
  })

  it('is refused with the way on where there is none', () => {
    const asks: Op[] = [{ op: 'addShape', artSvg: 'brand:logo' }]
    expect(refusal(createDocument('Bakery'), asks)).toContain('"brand:logo" is a picture of the brand that the drawing wears, and it wears none. Lay the brand first: { "op": "setSettings", "brand": "<id>" }.')
    expect(refusal(wearing('plain'), asks)).toContain('The brand "Crumb & Kettle" has no picture "logo". To give it one: "pictures": { "logo": "<svg …>" } in the brand.')
    expect(refusal(wearing('sealed'), asks)).toContain('has no picture "logo". It has: "seal".')
    expect(refusal(wearing('crumb'), asks, door({}))).toContain('The brand "Crumb & Kettle" ("crumb") is not in this workspace')
    expect(refusal(run(wearing('crumb'), [{ op: 'setSettings', brand: 'none' }]), asks)).toContain('it wears none')
    for (const name of ['__proto__', 'constructor', 'toString']) expect(refusal(wearing('crumb'), [{ op: 'addShape', artSvg: `brand:${name}` }])).toContain('has no picture')
  })

  it('is refused in a part by the number of the part', () => {
    expect(refusal(createDocument('Bakery'), [{ op: 'addShape', parts: [{ is: 'svg', svg: 'brand:logo' }] }] as unknown as Op[])).toContain('part 1: "brand:logo" is a picture of the brand')
  })
})
