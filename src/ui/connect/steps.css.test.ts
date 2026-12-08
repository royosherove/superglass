import { describe, expect, it } from 'vitest'
import { blocks, declared, sheet } from '../../styles/testing/sheet'

/**
 * The status on the top bar takes only the room the bar leaves free and is the first to give way,
 * as the two sheets say it (a test's page lays nothing out: the places a window paints are
 * measured in the running app, against main's build). The bar's sheet gives up nothing for the status; the
 * status' own sheet draws the three forms the room is marked with.
 */
const rulesOf = (file: string) => blocks(sheet(file)).map((rule) => ({ finds: rule.head.replace(/\s+/g, ' '), sets: declared(rule.body), body: rule.body }))

const BAR = rulesOf('ui/chrome/chrome.css')
const STATUS = rulesOf('ui/connect/connect.css')

const set = (rules: typeof BAR, finds: string) => Object.fromEntries(rules.filter((rule) => rule.finds === finds).flatMap((rule) => rule.sets))

describe('the room the top bar leaves free', () => {
  it('is as wide as what the left side has to spare, and adds nothing to the bar: no width of its own, no gap', () => {
    expect(set(BAR, '.chrome-top__free')).toMatchObject({ flex: '1 1 0', 'min-width': '0', contain: 'inline-size', 'margin-left': 'calc(-1 * var(--sp-1))' })
    // The gap it takes back is the left side's own.
    expect(set(BAR, '.chrome-top__side--left')).toMatchObject({ gap: 'var(--sp-1)' })
  })

  it('costs the bar no word and no button: no rule of the bar\'s sheet names the status', () => {
    expect(sheet('ui/chrome/chrome.css')).not.toContain('chrome-connect')
    expect(sheet('ui/chrome/chrome.css')).not.toContain('help.shortcuts')
  })
})

describe('the status in that room', () => {
  it('says its long words in the form "long" alone and its short ones in "short" alone', () => {
    expect(set(STATUS, ".chrome-top__room:not([data-form='long']) .chrome-connect__label, .chrome-top__room:not([data-form='short']) .chrome-connect__short")).toEqual({ display: 'none' })
  })

  it('is its plug alone in the form "picture": as wide as the room and the gap before the name hold, never under that gap nor over a control\'s height', () => {
    const plug = ".chrome-top__room[data-form='picture'] > button.chrome-connect"
    expect(set(STATUS, plug)).toEqual({ width: 'calc(100% + var(--sp-3))', 'min-width': 'var(--sp-3)', 'max-width': 'var(--control-h)', 'padding-inline': '0' })
    expect(set(STATUS, `${plug} > :not([aria-hidden='true'])`)).toEqual({ display: 'none' })
    // The gap it may stand in is the bar's own.
    expect(set(BAR, '.chrome-top')).toMatchObject({ gap: 'var(--sp-3)' })
  })

  it('writes no width as a number: the room and the bar\'s own measures say every one', () => {
    const widths = STATUS.filter((rule) => rule.finds.includes('chrome-connect')).flatMap((rule) => rule.sets.filter(([property]) => /^(min-|max-)?width$/.test(property)).map(([, value]) => value))
    expect(widths.filter((value) => /\d+px/.test(value))).toEqual([])
  })

  it('tells no state by a colour of its own: the plug that is in wears the bar\'s ink, the pulled plug is quieter, and no rule of the status names the green', () => {
    const plugOf = (state: string) => `button.chrome-connect[data-state='${state}'] > [aria-hidden='true']:first-child`
    // The plug that is in has no rule: it is drawn in the button's ink, which is the ink of the bar's words.
    expect(set(STATUS, plugOf('can'))).toEqual({})
    expect(set(STATUS, 'button.chrome-connect')).toMatchObject({ color: 'var(--text)' })
    expect(set(STATUS, plugOf('cannot'))).toEqual({ color: 'var(--text-muted)' })
    expect(STATUS.filter((rule) => `${rule.finds} ${rule.body}`.includes('chrome-connect') && rule.body.includes('var(--ok)')).map((rule) => rule.finds)).toEqual([])
  })
})
