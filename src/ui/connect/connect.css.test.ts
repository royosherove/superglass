import { describe, expect, it } from 'vitest'
import { blocks, declared, sheet } from '../../styles/testing/sheet'

/** What the dialog's sheet says of its sizes at its head: a room reads the prompt and the lines to copy along. */
const RULES = blocks(sheet('ui/connect/connect.css')).map((rule) => ({ finds: rule.head.replace(/\s+/g, ' '), sets: declared(rule.body) }))

const sizeOf = (finds: string) => RULES.filter((rule) => rule.finds === finds).flatMap((rule) => rule.sets.filter(([property]) => property === 'font-size').map(([, value]) => value))

describe('the sizes of the dialog "Connect your own agent"', () => {
  it.each(['.connect__prompt', '.connect__part .k-copyline__text'])('%s is the kit\'s body size', (finds) => {
    expect(sizeOf(finds)).toEqual(['var(--text-md)'])
  })

  it('the two lines a room reads first are the kit\'s large size', () => {
    expect(sizeOf('.connect__state, .connect__open')).toEqual(['var(--text-lg)'])
  })
})
