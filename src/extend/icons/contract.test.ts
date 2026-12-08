import { describe, expect, it } from 'vitest'
import { checkIconSet, SET_RULES } from '../../art/check'
import { drawableConcepts, grammarFamilies, ICON_FRAMES } from '../../art/grammar'
import { iconsContractText } from './contract'

/**
 * The contract of an icon set in words is all an agent ever reads of a set: it is held to the lists and the
 * numbers the check holds, and what it shows as a set passes the check.
 */
describe('the contract of an icon set, in words', () => {
  const text = iconsContractText()

  it('names every frame, every family and every bound the check holds', () => {
    for (const frame of ICON_FRAMES) expect(text, frame).toContain(`"${frame}"`)
    for (const family of grammarFamilies()) expect(text, family).toContain(family)
    expect(text).toContain(`${SET_RULES.maxElements} elements at most, sides of ${SET_RULES.minSide} to ${SET_RULES.maxSide} units, 12,000 characters`)
    expect(text).toContain(`every one of the ${drawableConcepts().length} concepts a set can draw`)
    expect(text).toContain('600,000 characters at most in the whole set')
    expect(text).toContain(`The ink stands ${SET_RULES.contrast} to 1 against the paper at least.`)
  })

  it('is headed by the one name the app has for a set, and says once what an operation calls it', () => {
    expect(text.startsWith('## An icon set\n')).toBe(true)
    expect(text).toContain('A drawing names its set in its setting "shapeTheme", and an operation\'s answer calls it a shape theme.')
    expect(text.match(/shape theme/gi)).toHaveLength(1)
  })

  it('tells an agent to begin with a grammar, and what a set cannot be', () => {
    expect(text).toContain('**Begin with a grammar.**')
    expect(text.indexOf('### The grammar')).toBeLessThan(text.indexOf('### A picture'))
    expect(text).toContain('### What a set cannot be')
  })

  it('ends with the one example the kind chooses, the grammar alone, as its file has it', () => {
    const printed = [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].map((match) => JSON.parse(match[1]) as { name: string; content: unknown })
    expect(printed.map((example) => example.name)).toEqual(['Blueprint grammar'])
    expect(checkIconSet(printed[0].content)).toEqual([])
    expect(text.trimEnd().endsWith('```')).toBe(true)
  })

  it('shows a grammar that passes the check as it is written', () => {
    const shown = /"grammar": +(\{[\s\S]*?"sign": "glyph" \})/.exec(text)?.[1]
    expect(shown).toBeDefined()
    expect(checkIconSet({ grammar: JSON.parse(shown!) })).toEqual([])
  })
})
