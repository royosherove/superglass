import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../../../styles/testing/sheet'

/**
 * The row of a thing to try in Bottleneck's tab: its name, and beside it a button in words ("Try", "Prove it",
 * "Put this question in the chat") and the row's menu. The tab is 238 px wide inside, and the longest of those
 * buttons left the name 45 px of it: "Cover / the / closed / hours", a word a line (the look at the third block
 * of names). The tab's sheet holds the rule: the name and its button stand on one line where both are whole
 * there, else the button goes under the name. What a page paints of it is measured in the running app.
 */
const CSS = sheet('ui/factory/bottleneck/panel/panel.css')

/** The head of a row that holds a button in words: the rows the rule is for. */
const WITH_BUTTON = '.bn-tab__row-head:has(> .k-btn)'

describe('the row of a thing to try: its name whole, its button beside the name or under it', () => {
  it('lets the row wrap: a button that does not fit beside the whole name goes under it', () => {
    expect(declarations(CSS, WITH_BUTTON).get('flex-wrap')).toBe('wrap')
  })

  it('asks for the name’s own width first, so that the name does not shrink under its words while the button can go under', () => {
    expect(declarations(CSS, '.bn-tab__name').get('flex')).toBe('1 1 auto')
  })

  it('leaves the radio’s place on the line of a name that is longer than the row, so that the radio stays before it', () => {
    expect(declarations(CSS, `${WITH_BUTTON} > .bn-tab__radio ~ .bn-tab__name`).get('max-width')).toBe('calc(100% - 13px - var(--sp-1))')
  })

  it('breaks a name that is longer than its line where it must, and cuts nothing of it', () => {
    const name = declarations(CSS, '.bn-tab__name')
    expect(name.get('overflow-wrap')).toBe('anywhere')
    expect(name.has('text-overflow')).toBe(false)
    expect(name.has('white-space')).toBe(false)
  })

  it('keeps the button and the row’s menu at their own width: neither gives way to the name', () => {
    for (const control of ['.k-btn', '.k-iconbtn']) expect(declarations(CSS, `.bn-tab__row-head > ${control}`).get('flex')).toBe('none')
  })

  it('keeps the row’s menu at the end of the name’s line, as in a row with no button: it has its own room beside every line, and is never left alone on one', () => {
    const menu = declarations(CSS, `${WITH_BUTTON} > .k-iconbtn`)
    expect([menu.get('position'), menu.get('top'), menu.get('right')]).toEqual(['absolute', '0', '0'])
    const row = declarations(CSS, WITH_BUTTON)
    expect(row.get('position')).toBe('relative')
    expect(row.get('padding-right')).toBe('calc(var(--control-h-sm) + var(--sp-1))')
  })
})

describe('the dot of a finding in the list “Worth a look”', () => {
  it('is the warning’s own colour where the finding is a warning, its edge and its fill: not the accent, which a lit button wears', () => {
    const dot = declarations(CSS, ".bn-tab__dot[data-level='warn']")

    expect([dot.get('border-color'), dot.get('background')]).toEqual(['var(--warn)', 'var(--warn)'])
  })
})
