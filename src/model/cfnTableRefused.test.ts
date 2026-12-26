import { describe, expect, it, vi } from 'vitest'

/** The text of the list of resource types that the model is handed, set by each row before it loads the model. */
const list = vi.hoisted(() => ({ text: undefined as string | undefined }))

// The model reads the list through the door of the packs: here the door hands on what a row lays, and everything else of the packs is as it is.
vi.mock('../packs/shipped', async (original) => ({
  ...(await original<typeof import('../packs/shipped')>()),
  shippedResourceTypes: (folder: string) => (folder === 'aws' ? list.text : undefined),
}))

/** The model as it loads with this list: a text as it is, anything else as JSON, undefined for no file. */
async function loaded(said: unknown) {
  list.text = said === undefined || typeof said === 'string' ? said : JSON.stringify(said)
  vi.resetModules()
  return { ...(await import('./defaults')), ...(await import('./cfn')) }
}

/** A made list of a maker that does not exist: one service with no concept and two types. */
const MADE = { read: '2031-04-07', source: 'https://mill.invalid/types.html', services: [['Mill::Loom', 'Loom', '']], typeConcepts: [], pictures: [], types: [['Mill::Loom', 'Heddle Shuttle']] }

describe('the list of resource types, as the model reads it from the pack', () => {
  it('answers the types of the list that it is handed, with no sentence', async () => {
    const { cfnTableFault, cfnType, cfnTypes } = await loaded(MADE)
    expect(cfnTypes()).toEqual([
      { type: 'Mill::Loom::Heddle', label: 'Loom Heddle', concept: null, picture: null },
      { type: 'Mill::Loom::Shuttle', label: 'Loom Shuttle', concept: null, picture: null },
    ])
    expect(cfnType('Mill::Loom::Shuttle')).toBe(cfnTypes()[1])
    expect(cfnType('AWS::S3::Bucket')).toBeUndefined()
    expect(cfnTableFault()).toBeUndefined()
  })

  it.each([
    ['is not there', undefined, 'There is no resource-types.json.'],
    ['is no JSON', '{"read": ', 'resource-types.json is not JSON.'],
    ['holds a fault', { ...MADE, types: [['Mill::Wharf', 'Crane']] }, 'resource-types.json: row 1 of "types" ("Mill::Wharf"): "services" has no row of this namespace.'],
  ])('holds no type where the file %s: the model loads, a drawing is made, one sentence says why and nothing throws', async (_what, said, sentence) => {
    const { CONCEPTS, cfnTableFault, cfnType, cfnTypes, conceptById, createDocument, createNode } = await loaded(said)
    const doc = createDocument('Made')
    for (const concept of [CONCEPTS[0].id, 'AWS::S3::Bucket', 'Mill::Wharf::Crane']) {
      const node = createNode({ layerId: doc.groundLayerId, concept, theme: 'tiles' })
      doc.nodes[node.id] = node
    }
    expect(Object.keys(doc.nodes)).toHaveLength(3)
    expect(['AWS::S3::Bucket', 'Mill::Loom::Heddle', 'Mill::Wharf::Crane', '__proto__::a::b'].map((name) => [cfnType(name), conceptById(name)])).toEqual(Array.from({ length: 4 }, () => [undefined, undefined]))
    expect(cfnTypes()).toEqual([])
    expect([cfnTableFault(), cfnTableFault()]).toEqual([sentence, sentence])
  })

  it('says the sentence to whoever asks first, before any name was asked', async () => {
    const { cfnTableFault } = await loaded(undefined)
    expect(cfnTableFault()).toBe('There is no resource-types.json.')
  })
})
