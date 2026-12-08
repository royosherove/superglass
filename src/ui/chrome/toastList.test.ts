import { describe, expect, it } from 'vitest'
import { PRESENTING } from '../../commands/present'
import type { Toast } from '../../store/uiStore'
import { PRESENTING_KEYS_MS, broughtBack, capped, dueAt, forgotten, leftToRead, letGo, noStoreTimes, noteStoreChange, saysInterfaceIsHidden, saysPresentingKeys, takeIn } from './toastList'
import type { ShownToast } from './toastList'
import { readingTime } from './toastTiming'

const LOCKED = 'Workflow is locked. Unlock it to add shapes to it.'

function toast(id: number, message: string, tone: Toast['tone'] = 'info'): Toast {
  return { id, message, tone }
}

/** What is on screen, as "key: message" (leaving ones marked), which is all most rules are about. */
function onScreen(list: ShownToast[]): string[] {
  return list.map((s) => `${s.toast.id}: ${s.toast.message}${s.leaving ? ' (leaving)' : ''}`)
}

describe('takeIn: the screen follows the store', () => {
  it('puts a new message on screen for as long as it takes to read', () => {
    const copied = toast(1, 'Copied.', 'success')
    const list = takeIn([], [copied], [copied], 1000)
    expect(list).toEqual([{ toast: copied, storeId: 1, since: 1000, saidAt: 1000, until: 5000, whileHidden: false, leaving: false }])
    // Nothing new and nothing gone: the very same list, so nothing is drawn again.
    expect(takeIn(list, [copied], [], 2000)).toBe(list)
    // The store lets go of it after its own 3.2 seconds: it stays, to be read, and stands for nothing there.
    const after = takeIn(list, [], [], 4200)
    expect(after).toEqual([{ ...list[0], storeId: 0 }])
    // And that is settled: nothing more to change when the store changes again.
    expect(takeIn(after, [], [], 4300)).toBe(after)
  })

  it('keeps an error until it is dismissed, and the one about the hidden interface until it is back', () => {
    const failed = toast(1, 'Could not save.', 'error')
    expect(takeIn([], [failed], [failed], 0)[0].until).toBeNull()
    const hidden = toast(2, 'The interface is hidden. Press Cmd+\\ to bring it back.')
    expect(takeIn([], [hidden], [hidden], 0, true)[0]).toMatchObject({ until: null, whileHidden: true })
  })

  it('tells the message about the hidden interface by what it says, not by when it came', () => {
    // Presenting hides the interface and says its keys in the same moment (the specification, 2.8): those keys
    // keep their own reading time, and go while the interface is still hidden.
    const keys = toast(1, "Presenting. PageDown or ' for the next step, PageUp or ; to go back, P plays by itself, Esc ends.")
    const [shown] = takeIn([], [keys], [keys], 1000, true)
    expect(shown.whileHidden).toBe(false)
    expect(shown.until).toBe(1000 + keys.message.length * 60)
    expect(dueAt(shown, [], 0, false)).toBe(shown.until)
    // Taken back by whoever said it while the store still holds it: it goes at once, hidden or not.
    expect(onScreen(takeIn([shown], [], [], 3900, true))).toEqual([`1: ${keys.message} (leaving)`])
    // Any other message raised in that moment is in the same case.
    const other = toast(2, 'Saved this view as View 4.', 'success')
    expect(takeIn([], [other], [other], 0, true)[0]).toMatchObject({ until: 4000, whileHidden: false })
    // And the message itself, said while the interface is showing, is a message like any other.
    const early = toast(3, 'The interface is hidden. Press Cmd+\\ to bring it back.')
    expect(takeIn([], [early], [early], 0, false)[0]).toMatchObject({ whileHidden: false })
    expect(takeIn([], [early], [early], 0, false)[0].until).not.toBeNull()
  })

  it('knows the message about the hidden interface in the words of the command that raises it', () => {
    expect(saysInterfaceIsHidden({ message: 'The interface is hidden. Press ⌘\\ to bring it back.' })).toBe(true)
    expect(saysInterfaceIsHidden({ message: ' The interface is hidden. Press the same keys to bring it back.' })).toBe(true)
    expect(saysInterfaceIsHidden({ message: 'Presenting. Esc ends.' })).toBe(false)
    expect(saysInterfaceIsHidden({ message: 'The agent hid the interface.' })).toBe(false)
  })

  it('does not show the same error twice when it is said again after the store let go of it', () => {
    // Said, left alone for ten seconds (the store forgot it after six), then said again, and again.
    let list = takeIn([], [toast(1, LOCKED, 'error')], [toast(1, LOCKED, 'error')], 0)
    list = takeIn(list, [], [], 6000)
    const second = toast(2, LOCKED, 'error')
    list = takeIn(list, [second], [second], 10_500)
    const third = toast(3, LOCKED, 'error')
    list = takeIn(takeIn(list, [], [], 16_500), [third], [third], 17_100)
    expect(onScreen(list)).toEqual([`1: ${LOCKED}`])
    // It is the store's latest copy that this one stands for now.
    expect(list[0]).toMatchObject({ storeId: 3, since: 0, saidAt: 17_100, until: null })
    // And when the store lets go of that one too, it stands for nothing there, and stays.
    list = takeIn(list, [], [], 23_100)
    expect(list[0]).toMatchObject({ storeId: 0, leaving: false })
  })

  it('shows a different error, or the same words in another tone, as a message of its own', () => {
    let list = takeIn([], [toast(1, LOCKED, 'error')], [toast(1, LOCKED, 'error')], 0)
    const other = toast(2, 'Another thing went wrong.', 'error')
    list = takeIn(list, [toast(1, LOCKED, 'error'), other], [other], 500)
    const info = toast(3, LOCKED, 'info')
    list = takeIn(list, [toast(1, LOCKED, 'error'), other, info], [info], 900)
    expect(list).toHaveLength(3)
  })

  it('keeps a message that is said again up for as long again', () => {
    const first = toast(1, 'Saved this view.', 'success')
    let list = takeIn([], [first], [first], 0)
    expect(list[0].until).toBe(4000)
    // The store let go at 3.2 s; the same thing is said again at 3.5 s, while it is still on screen.
    list = takeIn(list, [], [], 3200)
    const again = toast(2, 'Saved this view.', 'success')
    list = takeIn(list, [again], [again], 3500)
    expect(onScreen(list)).toEqual(['1: Saved this view.'])
    expect(list[0]).toMatchObject({ storeId: 2, until: 7500 })
  })

  it('shows a message again, as new, when it is said after the first one started to leave', () => {
    const first = toast(1, 'Copied.', 'success')
    let list = letGo(takeIn([], [first], [first], 0), new Set([1]))
    const again = toast(2, 'Copied.', 'success')
    list = takeIn(list, [again], [again], 4100)
    expect(onScreen(list)).toEqual(['1: Copied. (leaving)', '2: Copied.'])
  })

  it('lets go at once of a message the app took back', () => {
    const theme = toast(1, 'Shape theme: Silhouettes.')
    let list = takeIn([], [theme], [theme], 0)
    // Replaced by the next theme's message 600 ms later (dismissed, then a new one raised).
    const next = toast(2, 'Shape theme: Classic shapes.')
    list = takeIn(list, [next], [next], 600)
    expect(onScreen(list)).toEqual(['1: Shape theme: Silhouettes. (leaving)', '2: Shape theme: Classic shapes.'])
  })

  it('does not take an error for taken back when later messages pushed it out of the store', () => {
    const failed = toast(1, 'Something failed and work may be lost.', 'error')
    let list = takeIn([], [failed], [failed], 0)
    // Four more within the second: the store holds four, so the error is no longer in it.
    const later = [2, 3, 4, 5].map((id) => toast(id, `Later message ${id - 1}`))
    list = takeIn(list, later, later, 600)
    // The error stays; with five on screen the oldest message that goes by itself makes way.
    expect(onScreen(list)).toEqual([
      '1: Something failed and work may be lost.',
      '2: Later message 1 (leaving)',
      '3: Later message 2',
      '4: Later message 3',
      '5: Later message 4',
    ])
    // The store is then told to forget the message that made way on screen. That change says nothing about
    // the error, which is still younger than anything the store would have timed out: it must stay.
    list = takeIn(list, later.slice(1), [], 650)
    expect(list[0]).toMatchObject({ leaving: false, storeId: 0 })
    expect(list.filter((s) => !s.leaving).map((s) => s.toast.id)).toEqual([1, 3, 4, 5])
  })

  it('still lets go of an error the app itself took back', () => {
    const failed = toast(1, 'Could not reach the server.', 'error')
    const list = takeIn([], [failed], [failed], 0)
    expect(onScreen(takeIn(list, [], [], 900))).toEqual(['1: Could not reach the server. (leaving)'])
  })
})

describe('the store’s own times: a screen that hears late', () => {
  const HIDDEN = 'The interface is hidden. Press Ctrl+\\ to bring it back.'
  const times = noStoreTimes

  it('notes when the store raised a message and when it let go of it, as the store changes', () => {
    const t = times()
    const a = toast(1, 'One')
    const b = toast(2, 'Two')
    noteStoreChange(t, [], [a], 1000)
    noteStoreChange(t, [a], [a, b], 1500)
    noteStoreChange(t, [a, b], [b], 4200)
    expect([...t.raised]).toEqual([[1, 1000], [2, 1500]])
    expect([...t.left]).toEqual([[1, 4200]])
    // A change that says nothing about a message leaves what is known of it alone.
    noteStoreChange(t, [b], [b], 9000)
    expect(t.raised.get(2)).toBe(1500)
  })

  it('keeps the times of the last few dozen messages and no more', () => {
    const t = times()
    for (let id = 1; id <= 200; id++) {
      noteStoreChange(t, [], [toast(id, `Message ${id}`)], id)
      noteStoreChange(t, [toast(id, `Message ${id}`)], [], id + 1)
    }
    expect(t.raised.size).toBeLessThanOrEqual(48)
    expect(t.left.size).toBeLessThanOrEqual(48)
    expect(t.raised.get(200)).toBe(200)
    expect(t.raised.has(1)).toBe(false)
  })

  it('notes of a message that leaves whether the store’s own timer let go of it', () => {
    const t = times()
    const a = toast(1, 'One')
    const b = toast(2, 'Two')
    noteStoreChange(t, [], [a, b], 1000)
    // The store's timer lets go of the first, and says so; the app takes the second back a moment later.
    noteStoreChange(t, [a, b], [b], 4200, new Set([1]))
    noteStoreChange(t, [b], [], 4300, new Set())
    expect([...t.ranOut]).toEqual([[1, true], [2, false]])
  })

  it('does not take a message whose time was up in the store for one the app took back, however late the screen heard of it', () => {
    // The store raises it at 0 and lets go of it at 3200, its own time. The screen hears 180 ms late each
    // time (a busy page): counted from when it heard, the store would seem to have held it for 3020 ms.
    const t = times()
    const said = toast(1, 'Saved to the workspace.')
    noteStoreChange(t, [], [said], 0)
    let list = takeIn([], [said], [said], 180, false, t)
    expect(list[0]).toMatchObject({ saidAt: 0, since: 180 })
    noteStoreChange(t, [said], [], 3200, new Set([1]))
    list = takeIn(list, [], [], 3200, false, t)
    expect(onScreen(list)).toEqual(['1: Saved to the workspace.'])
    // It stays for its reading time, counted from when it came on screen.
    expect(dueAt(list[0], [], 0, true)).toBe(180 + 4000)
    // Without the store's times the same sequence reads as taken back: what went wrong on a slow page.
    const blind = takeIn(takeIn([], [said], [said], 180), [], [], 3200)
    expect(onScreen(blind)).toEqual(['1: Saved to the workspace. (leaving)'])
  })

  it('keeps the message about the hidden interface for as long as the interface is hidden, on a page that hears late', () => {
    const t = times()
    const hidden = toast(1, HIDDEN)
    noteStoreChange(t, [], [hidden], 0)
    let list = takeIn([], [hidden], [hidden], 250, true, t)
    noteStoreChange(t, [hidden], [], 3200, new Set([1]))
    list = takeIn(list, [], [], 3230, true, t)
    expect(onScreen(list)).toEqual([`1: ${HIDDEN}`])
    expect(dueAt(list[0], [], 0, false)).toBe(Infinity)
    expect(dueAt(list[0], [], 0, true)).toBe(0)
  })

  it('still lets go at once of a message the app took back, by the store’s own times', () => {
    // Presenting says its keys and takes them back 2.9 s later; the screen hears of that 300 ms late.
    const t = times()
    const keys = toast(1, 'Presenting. PageDown or \' for the next step, PageUp or ; to go back, P plays by itself, Esc ends.')
    noteStoreChange(t, [], [keys], 0)
    let list = takeIn([], [keys], [keys], 40, true, t)
    noteStoreChange(t, [keys], [], 2900)
    list = takeIn(list, [], [], 3200, true, t)
    expect(list[0].leaving).toBe(true)
  })

  it('lets go at once of a message the app takes back however long it stood: the store’s own timer did not let go of it', () => {
    // The stop of a run says its sentence again for as long as the run stands there, so the store holds it for
    // more than one life; after five seconds the run plays on and the app takes the sentence back.
    const t = times()
    const stop = toast(1, 'Paused at Review agent: pull request 3.')
    noteStoreChange(t, [], [stop], 0)
    let list = takeIn([], [stop], [stop], 20, false, t)
    noteStoreChange(t, [stop], [], 5000)
    list = takeIn(list, [], [], 5020, false, t)
    expect(onScreen(list)).toEqual(['1: Paused at Review agent: pull request 3. (leaving)'])
  })

  it('counts from when the screen heard for a message the times do not know', () => {
    const t = times()
    const early = toast(1, 'Raised before anyone was listening.')
    const list = takeIn([], [early], [early], 500, false, t)
    expect(list[0].saidAt).toBe(500)
    expect(onScreen(takeIn(list, [], [], 1200, false, t))).toEqual(['1: Raised before anyone was listening. (leaving)'])
  })
})

describe('dueAt: when a message goes by itself', () => {
  const copied = toast(1, 'Copied.', 'success')
  const shown = takeIn([], [copied], [copied], 0)[0]

  it('is when its reading time is up, once the store has let go of it', () => {
    expect(dueAt(shown, [], 0, true)).toBe(4000)
    // Held under the pointer until 9 s: a moment more after that.
    expect(dueAt(shown, [], 10_500, true)).toBe(10_500)
  })

  it('is not while the store still holds it: it was said again there, so it stays up for as long again', () => {
    // "Copied." every 2.6 s: the store keeps putting its own clock back and never tells anyone.
    expect(dueAt(shown, [copied], 0, true)).toBe(Infinity)
    expect(dueAt(shown, [toast(7, 'Something else.')], 0, true)).toBe(4000)
    // Once the store has let go, its time is its own again.
    expect(dueAt(takeIn([shown], [], [], 13_600)[0], [], 0, true)).toBe(4000)
  })

  it('counts the reading time from when the message was drawn, where that is known: a busy page draws it late', () => {
    const said = toast(1, 'Saved.')
    const [shown] = takeIn([], [said], [said], 1000)
    // Taken in at 1000, on screen 300 ms later: four seconds from then.
    expect(dueAt(shown, [], 0, true, 1300)).toBe(1300 + 4000)
    // Drawn at once, or the moment not known: as before.
    expect(dueAt(shown, [], 0, true, 1000)).toBe(1000 + 4000)
    expect(dueAt(shown, [], 0, true)).toBe(1000 + 4000)
    // It changes nothing for a message that waits: for the store, to be dismissed, or for the interface.
    expect(dueAt(shown, [said], 0, true, 1300)).toBe(Infinity)
    const failed = toast(2, 'It failed.', 'error')
    expect(dueAt(takeIn([], [failed], [failed], 1000)[0], [], 0, true, 1300)).toBe(Infinity)
  })

  it('never comes for one that waits to be dismissed, and comes for the hidden-interface message when the interface is back', () => {
    const failed = takeIn([], [], [toast(2, 'No.', 'error')], 0)[0]
    expect(dueAt(failed, [], 0, true)).toBe(Infinity)
    const hidden = takeIn([], [], [toast(3, 'The interface is hidden.')], 0, true)[0]
    expect(dueAt(hidden, [], 0, false)).toBe(Infinity)
    expect(dueAt(hidden, [], 0, true)).toBe(0)
  })
})

describe('the keys of presenting: three seconds from when they are drawn (the specification, 2.8)', () => {
  const times = noStoreTimes
  const keys = toast(1, PRESENTING)

  /**
   * The keys raised at 1000 and heard by the screen at 1010 while someone presents; the store lets go of them
   * `heldMs` after it raised them (the command's own timer, early or late), and the screen hears 10 ms later.
   */
  function said(heldMs: number): ShownToast {
    const t = times()
    noteStoreChange(t, [], [keys], 1000)
    const list = takeIn([], [keys], [keys], 1010, true, t, true)
    noteStoreChange(t, [keys], [], 1000 + heldMs)
    return takeIn(list, [], [], 1000 + heldMs + 10, true, t, true)[0]
  }

  it('knows them in the words of the command that says them, and takes nothing else for them', () => {
    expect(saysPresentingKeys({ message: PRESENTING })).toBe(true)
    expect(saysPresentingKeys({ message: `  ${PRESENTING}` })).toBe(true)
    expect(saysPresentingKeys({ message: 'Presenting is for the AI factory interface.' })).toBe(false)
    expect(saysPresentingKeys({ message: 'The interface is hidden. Press ⌘\\ to bring it back.' })).toBe(false)
    expect(saysInterfaceIsHidden({ message: PRESENTING })).toBe(false)
  })

  it('gives them three seconds where the sentence’s length would give four and a half', () => {
    expect(PRESENTING_KEYS_MS).toBe(3000)
    expect(readingTime(PRESENTING, 'info')).toBeGreaterThan(4000)
    const [shown] = takeIn([], [keys], [keys], 1010, true, times(), true)
    expect(shown).toMatchObject({ until: 1010 + 3000, whilePresenting: true, whileHidden: false })
  })

  it('counts them from the drawing, however early or late the store lets go of them', () => {
    // The command takes them back in the store after 2.9 s. That is no taking back: they stay their time.
    const early = said(2900)
    expect(early).toMatchObject({ leaving: false, storeId: 0 })
    // Drawn 660 ms after they were raised, as a busy page does: three seconds from then.
    expect(dueAt(early, [], 0, false, 1660, true)).toBe(1660 + 3000)
    // The same when that timer fires 300 ms late and the store's own clock lets go of them (they stayed 5.8 s).
    const late = said(3200)
    expect(late.leaving).toBe(false)
    expect(dueAt(late, [], 0, false, 1660, true)).toBe(1660 + 3000)
    // And while the store still holds them: their time is up when it is up, on a stage that is meant to be bare.
    const [held] = takeIn([], [keys], [keys], 1010, true, times(), true)
    expect(dueAt(held, [keys], 0, false, 1020, true)).toBe(1020 + 3000)
    // The pointer rested on them until later: a moment more, as for any message.
    expect(dueAt(held, [keys], 9000, false, 1020, true)).toBe(9000)
  })

  it('lets them go the moment presenting is over, whether or not the store has let go', () => {
    const [held] = takeIn([], [keys], [keys], 1010, true, times(), true)
    expect(dueAt(held, [keys], 0, false, 1020, false)).toBe(0)
    expect(dueAt(said(2900), [], 0, true, 1020, false)).toBe(0)
  })

  it('leaves the store nothing to hold once they have gone', () => {
    const [held] = takeIn([], [keys], [keys], 1010, true, times(), true)
    expect(forgotten(letGo([held], new Set([1])), [keys])).toEqual([1])
  })

  it('says them again as new after presenting was ended and begun again', () => {
    const again = toast(2, PRESENTING)
    const list = takeIn(letGo([said(2900)], new Set([1])), [again], [again], 5000, true, times(), true)
    expect(onScreen(list)).toEqual([`1: ${PRESENTING} (leaving)`, `2: ${PRESENTING}`])
    expect(list[1]).toMatchObject({ until: 5000 + 3000, whilePresenting: true })
  })

  it('gives the same words their reading time when nobody presents, and any other message its own while someone does', () => {
    const [idle] = takeIn([], [keys], [keys], 1010, false, times(), false)
    expect(idle.until).toBe(1010 + (readingTime(PRESENTING, 'info') as number))
    expect(idle).not.toHaveProperty('whilePresenting')
    const other = toast(3, 'Step 3 of 14.')
    const [beside] = takeIn([], [other], [other], 1010, true, times(), true)
    expect(beside.until).toBe(1010 + 4000)
    expect(beside).not.toHaveProperty('whilePresenting')
    // And such a message is still let go at once when the app takes it back.
    const t = times()
    noteStoreChange(t, [], [other], 1000)
    const up = takeIn([], [other], [other], 1010, true, t, true)
    noteStoreChange(t, [other], [], 2000)
    expect(takeIn(up, [], [], 2010, true, t, true)[0].leaving).toBe(true)
  })
})

describe('forgotten: what the store must let go of', () => {
  it('is every message that is leaving the screen while the store still holds it', () => {
    const a = toast(1, 'Downloaded Checkout.superglass.json.', 'success')
    const b = toast(2, 'Copied.', 'success')
    const list = takeIn([], [a, b], [a, b], 0)
    expect(forgotten(list, [a, b])).toEqual([])
    // Dismissed with a click while the store still has it: said again, the store must hand out a new id.
    expect(forgotten(letGo(list, new Set([1])), [a, b])).toEqual([1])
    // Already gone from the store: nothing to do.
    expect(forgotten(letGo(list, new Set([1])), [b])).toEqual([])
  })

  it('goes by the copy the store holds now, not the one the message first came from', () => {
    let list = takeIn([], [toast(1, LOCKED, 'error')], [toast(1, LOCKED, 'error')], 0)
    const again = toast(4, LOCKED, 'error')
    list = takeIn(takeIn(list, [], [], 6000), [again], [again], 9000)
    expect(forgotten(letGo(list, new Set([1])), [again])).toEqual([4])
  })
})

describe('capped and broughtBack: reading messages again', () => {
  it('keeps an error among the messages brought back, however many came after it', () => {
    const past = [toast(1, 'Something failed and work may be lost.', 'error'), ...[2, 3, 4, 5].map((id) => toast(id, `Later message ${id - 1}`))]
    const list = capped(past.map((t, index) => broughtBack(t, -1 - index, 0)))
    expect(list.filter((s) => !s.leaving).map((s) => s.toast.message)).toEqual([
      'Something failed and work may be lost.',
      'Later message 2',
      'Later message 3',
      'Later message 4',
    ])
    // Brought back, they wait to be dismissed and stand for nothing in the store.
    expect(list.every((s) => s.until === null && s.storeId === 0 && s.toast.id < 0)).toBe(true)
  })
})

describe('leftToRead: what a taking back by its words finds on screen and not in the store', () => {
  const SIZE = 'Text size: large.'

  it('is the message of those words that the store let go of and the screen still shows', () => {
    const said = toast(1, SIZE)
    const other = toast(2, 'Copied.')
    const list = takeIn(takeIn([], [said, other], [said, other], 0), [], [], 3200)
    expect(onScreen(list)).toEqual([`1: ${SIZE}`, '2: Copied.'])
    expect([...leftToRead(list, SIZE)]).toEqual([1])
  })

  it('is not one the store still holds, which is taken back there, nor one brought back to be read again', () => {
    const said = toast(1, SIZE)
    expect([...leftToRead(takeIn([], [said], [said], 0), SIZE)]).toEqual([])
    expect([...leftToRead([broughtBack(said, -1, 9000)], SIZE)]).toEqual([])
  })

  it('is not the keys of presenting, which have their three seconds whatever the app does with them', () => {
    const keys = toast(1, 'Presenting. Right click or → for the next step, Esc ends.')
    const list = takeIn(takeIn([], [keys], [keys], 0, true, noStoreTimes(), true), [], [], 2900, true, noStoreTimes(), true)
    expect(list[0]).toMatchObject({ storeId: 0, whilePresenting: true, leaving: false })
    expect([...leftToRead(list, keys.message)]).toEqual([])
  })
})
