// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { marksRead } from '../model/formatMarks'
import { serializeDocument } from '../model/validate'
import { identify } from './recent'
import { diagram } from './testing/app'

describe('whose text a kept text is', () => {
  it('knows a kept text by its head with either mark, also where the text is cut short behind the head', () => {
    const kept = diagram('Checkout')
    const text = serializeDocument(kept, { compact: true })
    const whose = { id: kept.id, name: 'Checkout' }
    for (const mark of marksRead('drawing')) {
      const marked = text.replace(/^\{"format":"[^"]*"/, `{"format":"${mark}"`)
      expect(marked.startsWith(`{"format":"${mark}","version":`)).toBe(true)
      expect(identify(marked)).toEqual(whose)
      // Cut short behind the head it is no JSON any more: its head alone says whose it is.
      expect(identify(marked.slice(0, marked.indexOf('"name":"Checkout"') + '"name":"Checkout"'.length))).toEqual(whose)
      // A longer word in the mark's place is no head: such a text is known only where it can be read whole.
      expect(identify(marked.replace(`"${mark}"`, `"${mark}s"`).slice(0, 200))).toBeNull()
    }
  })
})
