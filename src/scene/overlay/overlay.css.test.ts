import { describe, expect, it } from 'vitest'
import { declarations, declared, followed, rules, sheet } from '../../styles/testing/sheet'

/**
 * The field in which a text is typed takes what it stands on from the editor as a custom property. Such a
 * property can hold any text, so the sheet lays it as a colour alone: the shorthand would take a picture too.
 */
describe('the style sheet of the field in which a text is typed', () => {
  const HANDED = /var\(--so-(backing|tag)\s*[,)]/
  const laid = rules(sheet('scene/overlay/overlay.css')).flatMap((rule) =>
    declared(rule.body)
      .filter(([, value]) => HANDED.test(value))
      .map(([property]) => `${rule.head} { ${property} }`),
  )

  it('lays the backing of a backed field, of the small field, of a tag and of the unit beside an amount as a colour and nothing more', () => {
    expect(laid).toEqual(['.so-editor[data-backed] { background-color }', '.so-editor[data-cramped] { background-color }', '.so-editor[data-tag] { background-color }', '.so-editor__unit { background-color }'])
  })
})

/**
 * The box of the field is as wide as its text needs: the room of the name, or a word that stays whole where that
 * word is wider, as the stage draws it. Whether the words of a text stay whole is the editor's to say, by the
 * rule of the stage (`--so-break`).
 */
describe('the style sheet of the field in which a text is typed, where a word is wider than the room of the name', () => {
  const overlay = sheet('scene/overlay/overlay.css')
  const copy = declarations(overlay, '.so-editor::after')

  it('makes the box never narrower than its least content: a word that stays whole, and 3.5em for an empty field, held by an empty thing in the cell so that the copy keeps the least width of its words', () => {
    expect(declarations(overlay, '.so-editor').get('min-width')).toBe('min-content')
    expect([...declarations(overlay, '.so-editor::before')]).toEqual([
      ['content', "''"],
      ['grid-area', '1 / 1'],
      ['width', '3.5em'],
    ])
    expect(copy.has('min-width')).toBe(false)
  })

  it('breaks inside a word only where the editor says so, in the way that the least content of the box counts: a text that is cut never widens the box', () => {
    expect(declarations(overlay, '.so-editor__input').get('overflow-wrap')).toBe('var(--so-break, anywhere)')
    expect(copy.get('overflow-wrap')).toBe('var(--so-break, anywhere)')
  })

  it('breaks the lines at the room that the editor says, where a whole word has made the box wider: the field and its copy pad the end of their lines by what the box is wider than that room', () => {
    const atTheEnd = 'max(var(--so-pad-x, 0px), calc(100% - var(--so-room, 100%) + var(--so-pad-x, 0px)))'
    expect(declarations(overlay, '.so-editor__input').get('padding-inline-end')).toBe(atTheEnd)
    expect(copy.get('padding-inline-end')).toBe(atTheEnd)
  })

  // words of the stage. A box narrower than a line that is not broken does the same, so the least content stays.
  it('gives a field of the monospace font no empty thing in its cell, so that the box is as wide as its words, and leaves the least width of the box as the one rule says it', () => {
    const mono = sheet('assets/fonts/dejavu-sans-mono/mono.css')
    expect([...declarations(mono, ".so-editor[data-font='mono']::before")]).toEqual([['content', 'none']])
    expect(rules(mono).filter((rule) => declared(rule.body).some(([property]) => property === 'min-width'))).toEqual([])
  })
})

/**
 * The bar of a file that is being converted stands where the hint of a held file stands, and its words are read
 * as that hint is: the sheet gives them the hint's size and colour, and leaves the rest of the bar to the kit.
 */
describe('the style sheet of the bar of a file that is being converted', () => {
  const overlay = sheet('scene/overlay/overlay.css')
  const tokens = declarations(sheet('styles/tokens.css'), ':root')
  const hint = declarations(overlay, '.so-drop__note')
  const words = declarations(overlay, '.so-converting .k-progress__head')

  it('lays the words of the bar, and the per cent with them, in the size and the colour of the hint of a held file, by the variables of that hint', () => {
    expect([words.get('color'), words.get('font-size')]).toEqual([hint.get('color'), hint.get('font-size')])
    // The hint's own: the full colour of text and the size of the interface's words, where the kit's bar is a size smaller and muted.
    expect([words.get('color'), followed(words.get('font-size')!, tokens)]).toEqual(['var(--text)', '13px'])
    const kit = declarations(sheet('styles/kit.css'), '.k-progress__head')
    expect([kit.get('color'), followed(kit.get('font-size')!, tokens)]).toEqual(['var(--text-muted)', '12px'])
    // The per cent takes its size from the words: no rule gives it one of its own.
    expect(rules(`${overlay}${sheet('styles/kit.css')}`).filter(({ head, body }) => head.includes('k-progress__value') && declared(body).some(([property]) => property === 'font-size' || property === 'font'))).toEqual([])
  })

  it('breaks a name that has no place to break, as the hints of an empty page break one, so that the words and the per cent stay inside the bar; the per cent itself is never broken', () => {
    expect([...declarations(overlay, '.so-converting .k-progress__label')]).toEqual([['overflow-wrap', declarations(overlay, '.so-hints').get('overflow-wrap')]])
    expect(declarations(overlay, '.so-hints').get('overflow-wrap')).toBe('anywhere')
    // What a rule gives the words and the per cent together breaks neither.
    expect(words.has('overflow-wrap')).toBe(false)
  })

  it('types no figure for the words and names no other part of the bar: the track and its fill are the kit’s', () => {
    expect([...words]).toEqual([
      ['color', 'var(--text)'],
      ['font-size', 'var(--text-md)'],
    ])
    expect(rules(overlay).filter(({ head }) => /k-progress/.test(head)).map(({ head }) => head)).toEqual(['.so-converting .k-progress__head', '.so-converting .k-progress__label'])
  })
})
