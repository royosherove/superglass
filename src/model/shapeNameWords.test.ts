import { describe, expect, it } from 'vitest'
import { CONCEPTS } from './defaults'
import { isPluralOfAName, shortNamesOf } from './shapeNameWords'

describe('the names that people call a shape by for short', () => {
  it.each([
    ['the end of its name, which is an everyday word of it', 'BreadBox', 'box loaf', ['box']],
    ['the end of a joined word among others', 'The BikeShed (large)', 'garden shed', ['shed']],
    ['none without the everyday word', 'BreadBox', 'loaf', []],
    ['none where it has no everyday word', 'BreadBox', undefined, []],
    ['not the beginning of its name', 'BreadBox', 'bread', []],
    ['not a word of its name that stands by itself', 'Bread Box', 'box', []],
    ['not letters inside a plain word', 'Preview BreadBox', 'view', []],
    ['not a beginning of its end', 'BreadBox', 'bo', []],
  ])('are %s', (_, name, words, short) => {
    expect(shortNamesOf({ name, words })).toEqual(short)
  })

  it('are these, of the shapes of the app', () => {
    expect(CONCEPTS.flatMap((concept) => shortNamesOf(concept).map((short) => `${short}: ${concept.name}`))).toEqual(['gpt: ChatGPT Desktop', 'hub: GitHub', 'lab: GitLab'])
  })
})

describe('the plural of a name', () => {
  it.each([
    ['Bread basket', 'baskets', true],
    ['Bread basket (large)', 'larges', true],
    ['Bread basket', 'breads', false],
    ['Bread basket', 'basket', false],
    ['Bread basket', 's', false],
    ['', 's', false],
  ])('is that of its last word, which says what the thing is: of "%s", "%s" is %s', (name, typed, is) => {
    expect(isPluralOfAName(name, typed)).toBe(is)
  })
})
