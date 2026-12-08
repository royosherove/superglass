// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setRecentStorage } from './recent'
import { messageLeft, sayNoRoom, saysAnew } from './replace'
import { recordToasts } from './testing/app'

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  setRecentStorage(true)
  toasts = recordToasts()
})

afterEach(() => {
  // The screen closes what was said, as a person does: the next case starts anew.
  for (const message of toasts.messages()) messageLeft(message)
  toasts.stop()
})

let made = 0
/** A diagram of its own each time: it is said once of each. */
const another = (name: string): { id: string; name: string } => ({ id: `d_${made++}`, name })
/** The browser's storage had no room for a diagram of that name. */
const refused = (name: string): void => sayNoRoom('here', another(name))

const said = (names: string, one = false): string =>
  `This browser has no room left to keep ${names} once this window is closed: to keep ${one ? 'it' : 'them'}, ` +
  `open ${one ? 'it' : 'each'} (File, Recent diagrams) and save it to a file.`

describe("what is said when the browser's storage has no room for work that was never saved", () => {
  it('says nothing of a diagram the browser keeps', () => {
    sayNoRoom('stored', another('Payments'))
    sayNoRoom(null, another('Payments'))
    expect(toasts.all).toEqual([])
  })

  it('says nothing in a session that leaves the browser\'s storage alone: there the page\'s memory is where every diagram is kept', () => {
    setRecentStorage(false)
    refused('Payments')
    expect(toasts.all).toEqual([])
  })

  it('names the diagram and says what keeps it, in one sentence, as an error that stays', () => {
    refused('Payments')
    expect(toasts.all.map((toast) => [toast.message, toast.tone])).toEqual([[said('"Payments"', true), 'error']])
  })

  it('never says that a copy is gone, nor that anything had to make way', () => {
    refused('Payments')
    refused('Billing')
    for (const message of toasts.messages()) expect(message).not.toMatch(/gone|make way/)
  })

  it('says it once of a diagram, however often that diagram is put away: a switch between tabs does not say it again', () => {
    const diagram = another('Payments')
    sayNoRoom('here', diagram)
    messageLeft(toasts.messages()[0])
    sayNoRoom('here', diagram)
    expect(toasts.messages()).toHaveLength(1)
  })
})

describe('the messages about diagrams the browser has no room for fold into one', () => {
  it('names in the next message all since the last one was closed, newest first, three by name', () => {
    for (const name of ['One', 'Two', 'Three', 'Four']) refused(name)
    expect(toasts.messages()).toEqual([said('"One"', true), said('"Two" and "One"'), said('"Three", "Two" and "One"'), said('"Four", "Three", "Two" and 1 more')])
    // Each takes the place of the one before it, so that one is up at a time.
    const [first, second, third] = toasts.messages()
    expect([saysAnew(second, first), saysAnew(third, second), saysAnew(third, first)]).toEqual([true, true, true])
  })

  it('starts anew once the message has left the screen as it was last said', () => {
    refused('One')
    refused('Two')
    // The first went as the second took its place: that closes nothing.
    messageLeft(toasts.messages()[0])
    refused('Three')
    expect(toasts.messages()[2]).toBe(said('"Three", "Two" and "One"'))
    messageLeft(toasts.messages()[2])
    refused('Four')
    expect(toasts.messages()[3]).toBe(said('"Four"', true))
  })

  it('takes the place of no message of another kind, and not of itself', () => {
    refused('One')
    const [message] = toasts.messages()
    expect(saysAnew(message, message)).toBe(false)
    expect(saysAnew(message, 'broken.json is not a Superglass diagram.')).toBe(false)
    expect(saysAnew('broken.json is not a Superglass diagram.', message)).toBe(false)
  })
})
