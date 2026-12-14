import { describe, expect, it } from 'vitest'
import { parseDocument, serializeDocument } from '../model/validate'
import { at, clone, expectSound, full } from './testing/documents'
import type { Raw } from './testing/documents'

const step = (input: Raw): Raw => at(input, 'factory', 'scenarios', 0, 'steps', 0)
const WHERE = 'Scenario "s_main", step "st_1"'

describe('"startsAgain" on a step of a scenario in a file', () => {
  it('true is read, written in its place among the keys of the step, and read again as it was', () => {
    // The complete fixture's step travels a connector inside a shape: here it travels the one of that id in the main diagram.
    const input = full()
    step(input).hops = [{ edge: 'e_ab' }]
    step(input).startsAgain = true
    const { doc, warnings, repairs } = expectSound(input)
    expect(warnings).toEqual([])
    expect(repairs).toBe(0)
    expect(doc.factory?.scenarios[0].steps[0].startsAgain).toBe(true)
    const text = serializeDocument(doc)
    expect(text).toMatch(/"hops": \[[^\]]*\],\n\s+"startsAgain": true,\n\s+"shows"/)
    const again = parseDocument(text)
    expect(again.warnings).toEqual([])
    expect(again.doc).toEqual(doc)
    expect(serializeDocument(again.doc)).toBe(text)
  })

  it('false, and null as for every key of a file, are the same as absent: nothing is said and no key is written', () => {
    for (const value of [false, null]) {
      const input = full()
      step(input).startsAgain = value
      const { doc, warnings } = expectSound(input)
      expect(warnings).toEqual([])
      expect('startsAgain' in doc.factory!.scenarios[0].steps[0]).toBe(false)
      expect(serializeDocument(doc)).not.toContain('startsAgain')
    }
  })

  it('any other value is left out with one sentence, the step is kept, and a long value is not repeated', () => {
    const others: Array<[value: unknown, said: string]> = [
      ['true', '"true"'],
      [1, '1'],
      [0, '0'],
      [[true], 'a list'],
      [{ yes: true }, 'an object'],
    ]
    for (const [value, said] of others) {
      const input = full()
      step(input).startsAgain = value
      const { doc, warnings } = expectSound(input)
      expect(warnings).toEqual([`${WHERE}: "startsAgain" was ${said}, not true; ignored.`])
      expect(doc.factory?.scenarios[0].steps[0].id).toBe('st_1')
      expect('startsAgain' in doc.factory!.scenarios[0].steps[0]).toBe(false)
    }
    const input = full()
    step(input).startsAgain = 'x'.repeat(100_000)
    const { warnings } = expectSound(input)
    expect(warnings).toHaveLength(1)
    expect(warnings[0].length).toBeLessThan(200)
  })

  it('on a caption, a step that travels no connector, it is left out with one sentence that says where it goes', () => {
    const input = full()
    step(input).hops = []
    step(input).startsAgain = true
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([`${WHERE}: "startsAgain" was ignored: the step travels no connector. Put it on the step that leaves the shape.`])
    expect(doc.factory?.scenarios[0].steps[0]).toMatchObject({ id: 'st_1', hops: [] })
    expect('startsAgain' in doc.factory!.scenarios[0].steps[0]).toBe(false)
  })

  it('on a step inside the diagram of a shape it is left out with one sentence, as the operation refuses it there', () => {
    const input = full()
    step(input).startsAgain = true
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([`${WHERE}: "startsAgain" was ignored: the step is inside the diagram of a shape, and the work starts again only at a shape of the main diagram.`])
    expect(doc.factory?.scenarios[0].steps[0].hops).toEqual([{ edge: 'e_ab', diagram: 'g_inside', back: true, label: 'tax form' }])
    expect('startsAgain' in doc.factory!.scenarios[0].steps[0]).toBe(false)
    // Written and read again, nothing more is said and the bytes are the same.
    const text = serializeDocument(doc)
    const again = parseDocument(text)
    expect(again.warnings).toEqual([])
    expect(serializeDocument(again.doc)).toBe(text)
  })

  it('on a step of several hops it is left out with one sentence that says where it goes, and the step keeps its hops', () => {
    const input = full()
    const hop = clone(step(input).hops as unknown as Raw[])[0]
    step(input).hops = [hop, { ...hop, back: false }]
    step(input).startsAgain = true
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([`${WHERE}: "startsAgain" was ignored: the step travels 2 connectors, and the work starts again on a step that travels one. Make it a step of its own.`])
    expect(doc.factory?.scenarios[0].steps[0].hops).toHaveLength(2)
    expect('startsAgain' in doc.factory!.scenarios[0].steps[0]).toBe(false)
    // Written and read again, nothing more is said and the bytes are the same.
    const text = serializeDocument(doc)
    const again = parseDocument(text)
    expect(again.warnings).toEqual([])
    expect(serializeDocument(again.doc)).toBe(text)
  })
})
