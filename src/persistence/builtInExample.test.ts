import { describe, expect, it } from 'vitest'
import { serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { isBuiltInExample } from './builtInExample'

const text = (doc: Parameters<typeof serializeDocument>[0]): string => serializeDocument(doc, { compact: true })

describe('what a built-in example is', () => {
  it('is every example a person can browse to, each time it is loaded: the ids differ, the diagram is the same', () => {
    for (const sample of SAMPLES.filter((candidate) => !candidate.unlisted)) {
      const loaded = loadSample(sample.id)!
      expect(loaded.id, sample.id).not.toBe(loadSample(sample.id)!.id)
      expect(isBuiltInExample(loaded.name, () => text(loaded)), sample.id).toBe(true)
    }
  })

  it('is no diagram that only goes by an example’s name, and no example that was changed', () => {
    const example = loadSample('event-pipeline')!
    const [first] = Object.values(example.nodes)
    const changed = { ...example, nodes: { ...example.nodes, [first.id]: { ...first, label: 'My own Dev' } } }
    expect(isBuiltInExample(example.name, () => text(changed))).toBe(false)
    expect(isBuiltInExample(example.name, () => text({ ...example, nodes: {}, edges: {} }))).toBe(false)
  })

  it('reads no diagram that goes by no example’s name', () => {
    const example = loadSample('event-pipeline')!
    expect(
      isBuiltInExample('Orders', () => {
        throw new Error('The text of a diagram by another name was asked for.')
      }),
    ).toBe(false)
    expect(isBuiltInExample('Orders', () => text({ ...example, name: 'Orders' }))).toBe(false)
  })
})
