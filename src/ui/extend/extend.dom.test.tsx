// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { accept, add, forgetExtensions, list, offer, putBack, putNewer, setOn, takeOut } from '../../extend/client'
import { exampleFile } from '../../extend/examples'
import { registerKind } from '../../extend/kinds'
import { known, setKnown } from '../../extend/known'
import { forgetTaking, registerPreview, registerTaker } from '../../extend/taking'
import { note, noteRow, noteWork, recordingTaker, registerNoteKind } from '../../extend/testKind'
import { useUI } from '../../store/uiStore'
import { STRANGERS_NAME_SAID, strangersName } from '../../testing/strangersName'
import { EXTEND_GUIDE, EXTEND_GUIDE_TITLE, extendGuideCommands } from '../extendGuide/guideCommand'
import { ExtensionsDialog } from './ExtensionsDialog'
import { lookBegan, lookEnded, useLooks } from './look'
import { OfferCard } from './OfferCard'
import { closeExtensions, endNotice, openExtensions, say, useExtendUi } from './open'

/** File, Extensions and the card that asks, drawn in a page, on a kind made for the test. */

const realRects = HTMLElement.prototype.getClientRects
let host: HTMLDivElement
let root: Root
let takeBack = () => {}
let log: string[] = []

beforeAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The two bodies are chunks of their own, loaded with their first use: here they are at hand before a test
  // asks, so that a test waits for a drawing and never for a file to be read.
  await Promise.all([import('./OfferCardBody'), import('./ExtensionsBody')])
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  // jsdom lays nothing out: everything on the page counts as seen, as the kit's `tabbables` asks.
  HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList
  }
})

afterAll(() => {
  HTMLElement.prototype.getClientRects = realRects
})

beforeEach(async () => {
  takeBack = registerNoteKind()
  await forgetExtensions()
  const taker = recordingTaker({ inPlace: true })
  log = taker.log
  registerTaker('note', taker.take)
  endNotice()
  useExtendUi.setState({ pick: false, notNow: [] })
  useUI.setState({ dialog: null, toasts: [], showUI: true, presenting: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root.render(
      <>
        <ExtensionsDialog />
        <OfferCard />
      </>,
    )
  })
})

afterEach(async () => {
  await act(async () => closeExtensions())
  await act(async () => root.unmount())
  host.remove()
  await forgetExtensions()
  forgetTaking()
  takeBack()
})

/** Lets what is loaded late arrive and be drawn: the bodies are chunks of their own, the kind's sentence a promise. */
async function drawn(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
  }
}
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)
const text = (selector: string) => $(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null
const button = (within: string, words: string) => [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find((b) => b.textContent?.trim() === words)
const press = async (within: string, words: string) => {
  const found = button(within, words)
  if (!found) throw new Error(`no button "${words}" in ${within}`)
  await act(async () => found.click())
  await drawn()
}
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

describe('the card that asks', () => {
  it('is not there while nothing is offered, and nothing of it is loaded', async () => {
    await drawn()
    expect($('[data-extend-offer]')).toBe(null)
    await act(async () => void (await add(note('x-mine', 'Mine', 'my own'))))
    await drawn()
    // A person's own is added with no card.
    expect($('[data-extend-offer]')).toBe(null)
    expect(list()).toMatchObject([{ id: 'x-mine', accepted: true, shown: true }])
  })

  it('names what is offered, its kind, who made it and what it adds; "Add to my app" adds it and says where to take it out', async () => {
    await act(async () => void (await offer(note('x-a', 'First note', 'one'))))
    await drawn()
    expect(text('[data-extend-offer-head]')).toBe('A note, made by the agent just now')
    expect(text('.xt-card__name')).toBe('First note')
    expect(text('.xt-card__about')).toBe('A note for the tests.')
    expect(text('[data-extend-offer-says]')).toBe('It adds a note that says 3 characters.')
    expect([...document.querySelectorAll('[data-extend-offer] button')].map((b) => b.textContent)).toEqual(['Not now', 'Add to my app'])
    // It does not take the keyboard, and Esc does not close it.
    expect($('[data-extend-offer]')!.contains(document.activeElement)).toBe(false)
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect($('[data-extend-offer]')).not.toBe(null)
    expect(log).toEqual([])
    await press('[data-extend-offer]', 'Add to my app')
    expect($('[data-extend-offer]')).toBe(null)
    expect(list()).toMatchObject([{ id: 'x-a', by: 'agent', accepted: true, shown: true }])
    expect(log).toEqual(['take x-a one'])
    expect(toasts()).toEqual(['First note is added. File, Extensions switches it off or takes it out.'])
  })

  it('shows one at a time; "Not now" takes the card away and leaves the offer; a change to the offer brings the card back', async () => {
    await act(async () => {
      await offer(note('x-a', 'First note', 'one'))
      await offer(note('x-b', 'Second note', 'two'))
    })
    await drawn()
    expect(document.querySelectorAll('[data-extend-offer]')).toHaveLength(1)
    expect(text('.xt-card__count')).toBe('1 of 2')
    await press('[data-extend-offer="x-a"]', 'Not now')
    expect($('[data-extend-offer]')!.dataset.extendOffer).toBe('x-b')
    expect(text('.xt-card__count')).toBe(null)
    await press('[data-extend-offer="x-b"]', 'Not now')
    expect($('[data-extend-offer]')).toBe(null)
    expect(list().map((row) => [row.id, row.accepted])).toEqual([['x-a', false], ['x-b', false]])
    await act(async () => void (await offer(note('x-a', 'First note', 'one, changed'))))
    await drawn()
    expect($('[data-extend-offer]')!.dataset.extendOffer).toBe('x-a')
    expect(text('[data-extend-offer-says]')).toBe('It adds a note that says 12 characters.')
  })

  it('offers "Look first" where the kind gave a look, and is not drawn while presenting or with the interface hidden', async () => {
    const looked: string[] = []
    registerPreview('note', (extension) => {
      looked.push(extension.id)
      return () => {}
    })
    await act(async () => void (await offer(note('x-a', 'First note', 'one'))))
    await drawn()
    await press('[data-extend-offer]', 'Look first')
    expect(looked).toEqual(['x-a'])
    expect(list()).toMatchObject([{ id: 'x-a', accepted: false, shown: false }])
    await act(async () => useUI.setState({ presenting: true }))
    expect($('[data-extend-offer]')).toBe(null)
    await act(async () => useUI.setState({ presenting: false, showUI: false }))
    expect($('[data-extend-offer]')).toBe(null)
    await act(async () => useUI.setState({ showUI: true }))
    await drawn()
    expect($('[data-extend-offer]')).not.toBe(null)
  })
})

describe('"Look first" shows one state of an offer, and ends with it', () => {
  /** A look that writes down when it began and when it was ended, as a kind's seat gives one. */
  let looks: string[] = []
  const look = async () => {
    await press('[data-extend-offer="x-a"]', 'Look first')
  }
  beforeEach(async () => {
    looks = []
    registerPreview('note', (extension) => {
      looks.push(`look ${extension.id} ${(extension.content as { words: string }).words}`)
      return () => looks.push(`end ${extension.id}`)
    })
    await act(async () => void (await offer(note('x-a', 'First note', 'one'))))
    await drawn()
  })

  it('"Not now" on the card ends the look, and the offer stays offered', async () => {
    await look()
    await press('[data-extend-offer="x-a"]', 'Not now')
    expect(looks).toEqual(['look x-a one', 'end x-a'])
    expect(list()).toMatchObject([{ id: 'x-a', accepted: false }])
    // Ended once: nothing is ended again when the offer goes later.
    await act(async () => void (await takeOut('x-a', 'agent')))
    expect(looks).toEqual(['look x-a one', 'end x-a'])
  })

  it('a change to the offer ends the look of what it was: the card says the change, and the next look shows it', async () => {
    await look()
    await act(async () => void (await offer(note('x-a', 'First note', 'two'))))
    await drawn()
    expect(looks).toEqual(['look x-a one', 'end x-a'])
    expect(text('[data-extend-offer-says]')).toBe('It adds a note that says 3 characters.')
    await look()
    expect(looks).toEqual(['look x-a one', 'end x-a', 'look x-a two'])
    await press('[data-extend-offer="x-a"]', 'Not now')
    expect(looks).toEqual(['look x-a one', 'end x-a', 'look x-a two', 'end x-a'])
  })

  /** A look that carries the two answers itself, as a view's band does: it says when it begins and when it ends. */
  const lookThatSaysSo = () =>
    registerPreview('note', (extension) => {
      looks.push(`look ${extension.id} ${(extension.content as { words: string }).words}`)
      lookBegan(extension.id)
      return () => {
        lookEnded(extension.id)
        looks.push(`end ${extension.id}`)
      }
    })

  it('a change to the offer is shown in a look the person is in: it ends and begins again with the new state', async () => {
    lookThatSaysSo()
    await look()
    await act(async () => void (await offer(note('x-a', 'First note', 'two'))))
    await drawn()
    expect(looks).toEqual(['look x-a one', 'end x-a', 'look x-a two'])
    // The look that began again has the two answers: the card stays back.
    expect(useLooks.getState().answering).toEqual(['x-a'])
    expect($('[data-extend-offer]')).toBe(null)
    // When the person leaves that look, the card stands again and says the change.
    await act(async () => lookEnded('x-a'))
    expect(text('[data-extend-offer-says]')).toBe('It adds a note that says 3 characters.')
  })

  it('a look the person has left is over: a change to the offer opens nothing, and its card says the change', async () => {
    lookThatSaysSo()
    await look()
    // The person goes elsewhere: the kind ends its look by itself, and says so.
    await act(async () => lookEnded('x-a'))
    await act(async () => void (await offer(note('x-a', 'First note', 'two'))))
    await drawn()
    expect(looks).toEqual(['look x-a one'])
    expect(text('[data-extend-offer-says]')).toBe('It adds a note that says 3 characters.')
  })

  it('an offer that is added while it is switched off is taken in nowhere, so its look ends', async () => {
    await act(async () => void (await setOn('x-a', false, 'agent')))
    await look()
    await press('[data-extend-offer="x-a"]', 'Add to my app')
    expect(looks).toEqual(['look x-a one', 'end x-a'])
    expect(log).toEqual([])
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: false, shown: false }])
  })

  it('an offer that is taken out ends its look, and nothing is said of it: it was never added', async () => {
    await look()
    await act(async () => void (await takeOut('x-a', 'agent')))
    await drawn()
    expect(looks).toEqual(['look x-a one', 'end x-a'])
    expect($('[data-extend-notice]')).toBe(null)
    expect(useExtendUi.getState().notice).toBe(null)
  })

  it('"Add to my app" ends no look: what is looked at is taken in where it stands', async () => {
    await look()
    await press('[data-extend-offer="x-a"]', 'Add to my app')
    expect(looks).toEqual(['look x-a one'])
    expect(log).toEqual(['take x-a one'])
    // And what an agent does to it afterwards ends nothing either.
    await act(async () => void (await takeOut('x-a', 'agent')))
    expect(looks).toEqual(['look x-a one'])
  })

  it('a look that arrives after its offer changed is ended at once: it would show what is no longer offered', async () => {
    let arrive = () => {}
    registerPreview('note', (extension) => new Promise<() => void>((resolve) => (arrive = () => resolve(() => looks.push(`end ${extension.id}`)))))
    await look()
    await act(async () => void (await offer(note('x-a', 'First note', 'two'))))
    await act(async () => arrive())
    await drawn()
    expect(looks).toEqual(['end x-a'])
  })

  it('from File, Extensions the dialog closes for the look, and "Not now" on the card ends it as well', async () => {
    await act(async () => openExtensions())
    await drawn()
    await press('[data-extend-offered] [data-extend-row="x-a"]', 'Look first')
    expect($('[role="dialog"]')).toBe(null)
    expect(looks).toEqual(['look x-a one'])
    await press('[data-extend-offer="x-a"]', 'Not now')
    expect(looks).toEqual(['look x-a one', 'end x-a'])
  })

  it('steps back while a look has the two answers itself, and stands again when that look ends without one', async () => {
    registerPreview('note', (extension) => {
      lookBegan(extension.id)
      return () => lookEnded(extension.id)
    })
    await act(async () => void (await offer(note('x-b', 'Second note', 'two'))))
    await drawn()
    expect(text('.xt-card__count')).toBe('1 of 2')
    await look()
    // The next offer has the card meanwhile.
    expect($('[data-extend-offer]')!.dataset.extendOffer).toBe('x-b')
    expect(text('.xt-card__count')).toBe(null)
    // The person goes elsewhere: the kind ends its look by itself, and says so.
    await act(async () => lookEnded('x-a'))
    expect($('[data-extend-offer]')!.dataset.extendOffer).toBe('x-a')
    // Added from the look: the card of that offer is gone for good, and so is the look.
    await look()
    await act(async () => void (await accept('x-a')))
    await drawn()
    expect($('[data-extend-offer]')!.dataset.extendOffer).toBe('x-b')
    expect(useLooks.getState().answering).toEqual([])
  })

  it('says so where the look fails', async () => {
    registerPreview('note', () => {
      throw new Error('no room')
    })
    await look()
    expect(toasts()).toEqual(['First note could not be shown.'])
  })
})

describe('what an agent did to something that was added', () => {
  it('a change takes effect at once and is said once, with "Put it back", which brings the state before', async () => {
    await act(async () => void (await add(note('x-a', 'First note', 'one'))))
    await drawn()
    expect($('[data-extend-notice]')).toBe(null)
    await act(async () => void (await offer(note('x-a', 'First note, new', 'two'))))
    await drawn()
    // By the name it has now.
    expect(text('.xt-notice__words')).toBe('Updated by an agent: First note, new.')
    expect(log).toEqual(['take x-a one', 'change x-a two'])
    await press('[data-extend-notice="x-a"]', 'Put it back')
    expect($('[data-extend-notice]')).toBe(null)
    expect(log).toEqual(['take x-a one', 'change x-a two', 'change x-a one'])
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: true, shown: true }])
  })

  it('whatever an agent does stays one button away: its put back is taken back by the step forward, its step forward by a put back', async () => {
    await act(async () => void (await add(note('x-a', 'First note', 'one'))))
    await act(async () => void (await add(note('x-a', 'First note', 'two'))))
    await act(async () => void (await add(note('x-a', 'First note', 'three'))))
    // An agent puts the state before back: said as a change, and the button brings back what it replaced.
    await act(async () => void (await putBack('x-a', 'agent')))
    await drawn()
    expect(text('.xt-notice__words')).toBe('Updated by an agent: First note.')
    expect(log.at(-1)).toBe('change x-a two')
    await press('[data-extend-notice="x-a"]', 'Put it back')
    expect(log.at(-1)).toBe('change x-a three')
    expect(list()).toMatchObject([{ id: 'x-a', canPutBack: true, canPutNewer: false }])
    // An agent steps forward after the person went back: the button goes back again.
    await act(async () => void (await putBack('x-a')))
    await act(async () => void (await putNewer('x-a', 'agent')))
    await drawn()
    expect(text('.xt-notice__words')).toBe('Updated by an agent: First note.')
    expect(log.at(-1)).toBe('change x-a three')
    await press('[data-extend-notice="x-a"]', 'Put it back')
    expect(log.at(-1)).toBe('change x-a two')
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, shown: true, canPutNewer: true }])
  })

  it('a taking out is said the same way, and "Put it back" brings it back as it was', async () => {
    await act(async () => void (await add(note('x-a', 'First note', 'one'))))
    await act(async () => void (await takeOut('x-a', 'agent')))
    await drawn()
    expect(text('.xt-notice__words')).toBe('Taken out by an agent: First note.')
    expect(list()).toEqual([])
    await press('[data-extend-notice="x-a"]', 'Put it back')
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: true, shown: true }])
    expect($('[data-extend-notice]')).toBe(null)
  })

  it('a switch off by an agent is said the same way, and "Put it back" switches it on again', async () => {
    await act(async () => void (await add(note('x-a', 'First note', 'one'))))
    await act(async () => void (await setOn('x-a', false, 'agent')))
    await drawn()
    expect(text('.xt-notice__words')).toBe('Switched off by an agent: First note.')
    expect(list()).toMatchObject([{ id: 'x-a', on: false, shown: false }])
    await press('[data-extend-notice="x-a"]', 'Put it back')
    expect($('[data-extend-notice]')).toBe(null)
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: true, shown: true }])
  })

  it('a switch on by an agent of what the person switched off is said too, and "Put it back" switches it off again', async () => {
    await act(async () => void (await add(note('x-a', 'First note', 'one'))))
    await act(async () => void (await setOn('x-a', false)))
    await act(async () => void (await setOn('x-a', true, 'agent')))
    await drawn()
    expect(text('.xt-notice__words')).toBe('Switched on by an agent: First note.')
    await press('[data-extend-notice="x-a"]', 'Put it back')
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: false, shown: false }])
  })

  it('nothing is said of a person\'s own change or switch, or of an offer that an agent changes, switches or withdraws', async () => {
    await act(async () => {
      await add(note('x-a', 'First note', 'one'))
      await add(note('x-a', 'First note', 'mine again'))
      await setOn('x-a', false)
      await takeOut('x-a')
      await offer(note('x-b', 'Second note', 'two'))
      await offer(note('x-b', 'Second note', 'two, changed'))
      await setOn('x-b', false, 'agent')
      await takeOut('x-b', 'agent')
    })
    await drawn()
    expect($('[data-extend-notice]')).toBe(null)
    expect(useExtendUi.getState().notice).toBe(null)
  })

  it('stands for twelve seconds, then goes by itself', async () => {
    vi.useFakeTimers()
    try {
      say({ id: 'x-a', name: 'First note', what: 'changed' })
      vi.advanceTimersByTime(11_999)
      expect(useExtendUi.getState().notice).not.toBe(null)
      vi.advanceTimersByTime(1)
      expect(useExtendUi.getState().notice).toBe(null)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('File, Extensions', () => {
  const open = async () => {
    await act(async () => openExtensions())
    await drawn()
  }
  const sections = () => [...document.querySelectorAll('.xt__section')].map((section) => [section.querySelector('.xt__title')?.textContent, section.querySelectorAll('.xt__row').length])

  it('is mounted only while it is open, and says what the app is made of from the registered kinds', async () => {
    expect($('[role="dialog"]')).toBe(null)
    await open()
    expect(text('[role="dialog"] h2')).toBe('Extensions')
    expect(text('.k-dialog__desc')).toBe(`What this app is made of, and what you added. Ask the agent for more: "add a note that ...". Make your own: ${EXTEND_GUIDE_TITLE}`)
    expect(sections()).toEqual([['Notes', 1]])
    expect(text('[data-extend-built-in]')).toBe('First noteBuilt in')
    expect(text('[data-extend-page-only]')).toBe('Kept until this page closes: there is no workspace here.')
    expect(button('.k-dialog__foot', 'Add from a file…')).toBeDefined()
    expect(button('.k-dialog__foot', 'Try an example: Hello')).toBeDefined()
    await press('.k-dialog__foot', 'Close')
    expect($('[role="dialog"]')).toBe(null)
    expect(useUI.getState().dialog).toBe(null)
  })

  it('ends its head with a button named as the command that says how the app is extended: a press runs it, and that dialog stands in place of this one', async () => {
    registerCommands(splitDefs(extendGuideCommands()))
    try {
      await open()
      await press('.k-dialog__desc', EXTEND_GUIDE_TITLE)
      expect(useUI.getState().dialog).toBe('extendGuide')
      expect($('[data-extend-dialog]')).toBe(null)
    } finally {
      unregisterCommands([EXTEND_GUIDE])
    }
  })

  it('shows what is built in one name a thing: a name with a comma in it is not read as two', async () => {
    const builtIn = [{ id: 'read', name: 'Never read' }, { id: 'inside', name: 'Starts inside, holds nothing' }]
    const takeMemosBack = registerKind({ ...noteRow, id: 'memo', name: 'Memo', plural: 'Memos', builtIn: () => builtIn }, noteWork)
    try {
      await open()
      expect(text('[data-extend-kind="memo"] .xt__title')).toBe('Memos')
      const things = [...document.querySelectorAll('[data-extend-kind="memo"] [data-extend-built-in] li')].map((thing) => thing.textContent)
      expect(things).toEqual(['Never read', 'Starts inside, holds nothing'])
    } finally {
      takeMemosBack()
    }
  })

  it('lists what was added with its switch, "Put back", "Newer" and "Take out", and what is offered last with "Add"', async () => {
    await act(async () => {
      await offer(note('x-a', 'First note', 'one'))
      await accept('x-a')
      await offer(note('x-b', 'Second note', 'two'))
    })
    useExtendUi.setState({ notNow: ['x-b'] })
    await open()
    expect(sections()).toEqual([['Notes', 2], ['Offered', 1]])
    expect(text('[data-extend-kind="note"] [data-extend-row="x-a"]')).toBe('First noteA note for the tests.the agent, just nowPut backNewerTake out')
    expect(text('[data-extend-offered] [data-extend-row="x-b"]')).toBe('Second noteA note, made by the agent.Add')
    // Both stand in the row, greyed while there is nothing that way, and within reach: their tooltip says why.
    const greyed = (words: string) => button('[data-extend-row="x-a"]', words)!.getAttribute('aria-disabled') === 'true'
    expect([greyed('Put back'), greyed('Newer'), greyed('Take out')]).toEqual([true, true, false])
    expect(button('[data-extend-row="x-a"]', 'Put back')!.disabled).toBe(false)
    // Pressed all the same, a greyed one does nothing.
    await press('[data-extend-row="x-a"]', 'Put back')
    expect(list().find((row) => row.id === 'x-a')).toMatchObject({ on: true, canPutBack: false, canPutNewer: false })
    expect($('[data-extend-faults]')).toBe(null)
    // The switch.
    const toggle = $('[data-extend-row="x-a"] input[role="switch"]') as HTMLInputElement
    expect(toggle.checked).toBe(true)
    await act(async () => toggle.click())
    await drawn()
    expect(list().find((row) => row.id === 'x-a')).toMatchObject({ on: false, shown: false })
    expect(greyed('Put back')).toBe(false)
    await press('[data-extend-row="x-a"]', 'Put back')
    expect(list().find((row) => row.id === 'x-a')).toMatchObject({ on: true, shown: true })
    // "Put back" went as far back as there is; "Newer" brings back what it replaced, and then has nothing more.
    expect([greyed('Put back'), greyed('Newer')]).toEqual([true, false])
    await press('[data-extend-row="x-a"]', 'Newer')
    expect(list().find((row) => row.id === 'x-a')).toMatchObject({ on: false, shown: false })
    expect([greyed('Put back'), greyed('Newer')]).toEqual([false, true])
    await press('[data-extend-row="x-a"]', 'Put back')
    expect(list().find((row) => row.id === 'x-a')).toMatchObject({ on: true, shown: true })
    // Add, from the list.
    await press('[data-extend-offered] [data-extend-row="x-b"]', 'Add')
    expect(sections()).toEqual([['Notes', 3]])
    expect(toasts()).toContain('Second note is added. File, Extensions switches it off or takes it out.')
    // Take out, and back.
    await press('[data-extend-row="x-a"]', 'Take out')
    expect(sections()).toEqual([['Notes', 2], ['Taken out', 1]])
    expect(log[log.length - 1]).toBe('giveBack x-a')
    await press('[data-extend-taken-out] [data-extend-row="x-a"]', 'Put back')
    expect(sections()).toEqual([['Notes', 3]])
    expect(list().find((row) => row.id === 'x-a')).toMatchObject({ accepted: true, on: true, shown: true })
  })

  it('keeps the keyboard in the dialog when a row moves with its button: on the row where it now stands', async () => {
    const stands = () => (document.activeElement as HTMLElement | null)?.closest('[data-extend-row]')?.parentElement?.querySelector('.xt__title')?.textContent ?? null
    const on = () => `${document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent}, under ${stands()}`
    const pressed = async (within: string, words: string) => {
      button(within, words)!.focus()
      await press(within, words)
    }
    await act(async () => void (await offer(note('x-a', 'First note', 'one'))))
    useExtendUi.setState({ notNow: ['x-a'] })
    await open()
    await pressed('[data-extend-offered] [data-extend-row="x-a"]', 'Add')
    expect(on()).toBe('First note: on, under Notes')
    await pressed('[data-extend-row="x-a"]', 'Take out')
    expect(on()).toBe('Put back, under Taken out')
    await pressed('[data-extend-taken-out] [data-extend-row="x-a"]', 'Put back')
    expect(on()).toBe('First note: on, under Notes')
    // A switch stays where it is, and so does the keyboard.
    const toggle = $('[data-extend-row="x-a"] input[role="switch"]') as HTMLInputElement
    await act(async () => toggle.click())
    await drawn()
    expect(document.activeElement).toBe(toggle)
    // "Put back" that took the last state behind greys and keeps the keyboard: a greyed one is within reach.
    await pressed('[data-extend-row="x-a"]', 'Put back')
    expect(on()).toBe('Put back, under Notes')
    expect(document.activeElement?.getAttribute('aria-disabled')).toBe('true')
    expect((document.activeElement as HTMLButtonElement).disabled).toBe(false)
  })

  it('leaves no button of an added row out of reach once a change is in: the browser would take the keyboard from it a frame later', async () => {
    await act(async () => void (await add(note('x-a', 'First note', 'one'))))
    await open()
    const outOfReach = () => [...document.querySelectorAll<HTMLButtonElement | HTMLInputElement>('[data-extend-row="x-a"] button, [data-extend-row="x-a"] input')].filter((control) => control.disabled)
    expect(outOfReach()).toEqual([])
    // At both ends of the walk, where one of the two is greyed.
    await act(async () => ($('[data-extend-row="x-a"] input[role="switch"]') as HTMLInputElement).click())
    await drawn()
    await press('[data-extend-row="x-a"]', 'Put back')
    expect(outOfReach()).toEqual([])
    await press('[data-extend-row="x-a"]', 'Newer')
    expect(outOfReach()).toEqual([])
  })

  it('keeps the keyboard on a button that was greyed while its change was on its way: the first add of a page loads its kind late', async () => {
    let arrive = () => {}
    const back = registerKind(noteRow, () => new Promise<typeof noteWork>((resolve) => (arrive = () => resolve(noteWork))))
    await open()
    const example = button('.k-dialog__foot', 'Try an example: Hello')!
    example.focus()
    await act(async () => example.click())
    await drawn()
    expect(example.disabled).toBe(true)
    // What a browser does with a greyed button that has the keyboard.
    example.blur()
    expect(document.activeElement).toBe(document.body)
    await act(async () => arrive())
    await drawn()
    expect(list()).toMatchObject([{ id: 'x-hello', shown: true }])
    expect(document.activeElement).toBe(example)
    back()
  })

  it('says of an offer that was withdrawn that it was one, and of what was added that it was taken out of this app', async () => {
    await act(async () => {
      await offer(note('x-a', 'First note', 'one'))
      await takeOut('x-a', 'agent')
      await add(note('x-b', 'Second note', 'two'))
      await takeOut('x-b')
    })
    await open()
    expect([...document.querySelectorAll('[data-extend-taken-out] .xt__row')].map((row) => row.querySelector('.xt__about')?.textContent)).toEqual(['An offer that was withdrawn.', 'Taken out of this app.'])
  })

  it('says in the list why a member does not show: a taker that threw, and a kept file that did not pass the door', async () => {
    forgetTaking()
    registerTaker('note', () => {
      throw new Error('no room on the strip')
    })
    await act(async () => void (await add(note('x-a', 'First note', 'one'))))
    await open()
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: true, shown: false, fault: 'could not be shown: no room on the strip' }])
    expect(text('[data-extend-row="x-a"] .xt__about')).toBe('A note for the tests. First note could not be shown: no room on the strip.')
    // A taker that throws a whole sentence: said with its one full stop.
    forgetTaking()
    registerTaker('note', () => {
      throw new Error('There is no room for it.')
    })
    await act(async () => void (await add(note('x-b', 'Second note', 'two'))))
    await drawn()
    expect(text('[data-extend-row="x-b"] .xt__about')).toBe('A note for the tests. Second note could not be shown: There is no room for it.')
    await act(async () => void (await takeOut('x-b')))
    // A file of the shelf that did not pass the door (a shelf in a folder can hold one): listed with its fault, with no switch.
    await act(async () => setKnown([...known(), { id: 'x-broken', extension: null, fault: 'This is not an extension: the text is not JSON.' }]))
    await drawn()
    expect(sections()).toEqual([['Notes', 2], ['Files that could not be read', 1]])
    expect(text('[data-extend-faulty] .xt__row')).toBe('x-brokenThis is not an extension: the text is not JSON.')
    expect($('[data-extend-faulty] input')).toBe(null)
    await act(async () => setKnown(known().filter((entry) => entry.id !== 'x-broken')))
  })

  it('shows the row of a file that was copied into the folder with its sentence whole, and no switch or button', async () => {
    const copied = 'This file was copied here and is not added. A person can move it out of this folder and add it with "Add from a file".'
    await open()
    await act(async () => setKnown([...known(), { id: 'x-ledger', extension: null, fault: copied }]))
    await drawn()
    expect(text('[data-extend-faulty] .xt__row')).toBe(`x-ledger${copied}`)
    expect($('[data-extend-faulty] input, [data-extend-faulty] button')).toBe(null)
    await act(async () => setKnown(known().filter((entry) => entry.id !== 'x-ledger')))
  })

  it('adds the example by its name as a person\'s own, and shows the faults of a file that fails the door', async () => {
    await open()
    await press('.k-dialog__foot', 'Try an example: Hello')
    expect(list()).toMatchObject([{ id: 'x-hello', by: 'person', accepted: true, shown: true }])
    expect(toasts()).toEqual(['Hello is added. File, Extensions switches it off or takes it out.'])
    expect($('[data-extend-offer]')).toBe(null)
    // A file that fails: its faults in the dialog, nothing added.
    const input = $('[data-extend-file]') as HTMLInputElement
    const file = new File([JSON.stringify({ ...note('costs', 'A', 'one'), about: '<b>bold</b>' })], 'bad.superglass-ext.json', { type: 'application/json' })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
    await drawn()
    expect(text('.xt__faults-head')).toBe('“bad.superglass-ext.json” was not added:')
    expect([...document.querySelectorAll('[data-extend-faults] li')].map((li) => li.textContent)).toEqual([
      '"id" must begin with "x-" and go on with lower-case letters, digits and hyphens, 32 characters at most in all (like "x-costs"); it is "costs".',
      '"about" must be plain words, with no "<" and no ">": it is shown as text, never as markup.',
    ])
    expect(list()).toHaveLength(1)
  })

  it('takes the saved file of an example that was tried as a change of that one, in its one row, and "Put back" brings the example back; the same file under another id stands beside it', async () => {
    const [example] = await noteRow.examples!()
    const saved = exampleFile(example)!
    const first = JSON.parse(saved.text) as { id: string; content: { words: string } }
    const addChanged = async (words: string, id = first.id) => {
      const input = $('[data-extend-file]') as HTMLInputElement
      Object.defineProperty(input, 'files', { configurable: true, value: [new File([JSON.stringify({ ...first, id, content: { words } })], saved.fileName, { type: 'application/json' })] })
      await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
      await drawn()
    }
    const rowsSay = () => known().map((row) => [row.id, (row.extension?.content as { words: string }).words]).sort()
    const rowsDrawn = () => document.querySelectorAll('[data-extend-row]').length
    await open()
    await press('.k-dialog__foot', `Try an example: ${example.name}`)
    await addChanged('hello again')
    expect($('[data-extend-faults]')).toBe(null)
    expect([rowsSay(), rowsDrawn()]).toEqual([[[first.id, 'hello again']], 1])
    await press(`[data-extend-row="${first.id}"]`, 'Put back')
    expect([rowsSay(), rowsDrawn()]).toEqual([[[first.id, first.content.words]], 1])
    await addChanged('hello beside', `${first.id}-mine`)
    expect([rowsSay(), rowsDrawn()]).toEqual([[[first.id, first.content.words], [`${first.id}-mine`, 'hello beside']], 2])
  })

  it('names a chosen file that was not added as a sentence says a file: on one line, cut, between marks, and “That file” where its name shows nothing', async () => {
    await open()
    const choose = async (name: string, size?: number) => {
      const input = $('[data-extend-file]') as HTMLInputElement
      const file = new File(['no extension'], name, { type: 'application/json' })
      if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
      Object.defineProperty(input, 'files', { configurable: true, value: [file] })
      await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
      await drawn()
    }
    await choose(strangersName('.superglass-ext.json'))
    expect($('.xt__faults-head')?.textContent).toBe(`${STRANGERS_NAME_SAID} was not added:`)
    // A file that is too long to read is refused before it is read, and named in the same way.
    await choose(strangersName('.superglass-ext.json'), Number.MAX_SAFE_INTEGER)
    expect($('.xt__faults-head')?.textContent).toBe(`${STRANGERS_NAME_SAID} was not added:`)
    expect($('[data-extend-faults] li')?.textContent).toMatch(/^This is .+ bytes long, more than this app reads\./)
    await choose('\u202e \u2028')
    expect($('.xt__faults-head')?.textContent).toBe('That file was not added:')
  })
})
