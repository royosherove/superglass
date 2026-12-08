import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { accept, add, checkExtension, forgetExtensions, list, offer, onNews, putBack, putNewer, setOn, takeOut } from './client'
import { EXTENSION_LIMITS } from './format'
import { registerKind } from './kinds'
import { known, takenOut } from './known'
import { MemoryShelf, ONLY_THE_PERSON, shelfFull } from './shelf'
import type { News } from './shelf'
import { forgetTaking, registerTaker, takenIds } from './taking'
import { note, noteRow, noteWork, recordingTaker, registerNoteKind } from './testKind'

/** The tab's side: a shelf of its own for the life of the page, and what follows each change. */

let takeBack = () => {}
let stopNews = () => {}
let news: News[] = []
beforeEach(async () => {
  takeBack = registerNoteKind()
  await forgetExtensions()
  news = []
  stopNews = onNews((one) => news.push(one))
})
afterEach(async () => {
  stopNews()
  await forgetExtensions()
  forgetTaking()
  takeBack()
})

describe('what an agent sends is kept as offered', () => {
  it('shows nowhere until the person adds it; then it is taken in', async () => {
    const { take, log } = recordingTaker()
    registerTaker('note', take)
    const offered = await offer(note('x-a', 'A', 'one'))
    expect(offered).toMatchObject({ ok: true, id: 'x-a', what: 'offered' })
    expect(list()).toMatchObject([{ id: 'x-a', kind: 'note', name: 'A', by: 'agent', accepted: false, on: true, shown: false, canPutBack: false }])
    expect(log).toEqual([])
    const added = await accept('x-a')
    expect(added).toMatchObject({ ok: true, what: 'accepted' })
    expect(list()).toMatchObject([{ id: 'x-a', by: 'agent', accepted: true, shown: true }])
    expect(log).toEqual(['take x-a one'])
    expect(news).toEqual([
      { id: 'x-a', kind: 'note', what: 'offered', by: 'agent' },
      { id: 'x-a', kind: 'note', what: 'accepted', by: 'person' },
    ])
  })

  it('is stamped by the shelf, whatever the caller sent', async () => {
    const sent = { ...note('x-a', 'A', 'one'), by: 'person', accepted: true, on: false, made: '2001-01-01T00:00:00Z', changed: '2001-01-01T00:00:00Z' }
    const before = Date.now()
    await offer(sent)
    const [row] = list()
    expect(row).toMatchObject({ by: 'agent', accepted: false, on: true })
    expect(Date.parse(row.made)).toBeGreaterThanOrEqual(before - 1000)
    expect(row.changed).toBe(row.made)
  })

  it('an agent cannot add: neither at once nor by the state', async () => {
    const shelf = new MemoryShelf()
    expect(shelf.put(note('x-a', 'A', 'one'), 'agent', { accept: true })).toEqual({ ok: false, status: 403, error: ONLY_THE_PERSON })
    expect(shelf.list()).toEqual([])
    shelf.put(note('x-a', 'A', 'one'), 'agent')
    expect(shelf.setState('x-a', { accepted: true }, 'agent')).toEqual({ ok: false, status: 403, error: ONLY_THE_PERSON })
    expect(shelf.read('x-a')?.accepted).toBe(false)
    // The switch is anybody's.
    expect(shelf.setState('x-a', { on: false }, 'agent')).toMatchObject({ ok: true, what: 'off' })
  })

  it('a change to an offer is an offer again; a change to what was added takes effect at once', async () => {
    const { take, log } = recordingTaker({ inPlace: true })
    registerTaker('note', take)
    await offer(note('x-a', 'A', 'one'))
    expect(await offer(note('x-a', 'A', 'two'))).toMatchObject({ ok: true, what: 'offered' })
    expect(log).toEqual([])
    await accept('x-a')
    expect(await offer(note('x-a', 'A', 'three'))).toMatchObject({ ok: true, what: 'changed' })
    expect(log).toEqual(['take x-a two', 'change x-a three'])
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: true, shown: true, canPutBack: true }])
  })
})

describe('a person\'s own', () => {
  it('is added at once, with no card', async () => {
    const { take, log } = recordingTaker()
    registerTaker('note', take)
    expect(await add(note('x-a', 'A', 'one'))).toMatchObject({ ok: true, what: 'accepted' })
    expect(list()).toMatchObject([{ id: 'x-a', by: 'person', accepted: true, shown: true }])
    expect(log).toEqual(['take x-a one'])
  })

  it('a file that fails the door adds nothing and says every fault', async () => {
    const answer = await add({ ...note('costs', 'A', 'one'), name: '' })
    expect(answer).toEqual({
      ok: false,
      status: 422,
      error: 'This extension was not taken: it has 2 faults.',
      problems: [
        '"id" must begin with "x-" and go on with lower-case letters, digits and hyphens, 32 characters at most in all (like "x-costs"); it is "costs".',
        '"name" must be its name, a text of 1 to 24 characters; it has 0.',
      ],
    })
    expect(list()).toEqual([])
    expect(news).toEqual([])
  })
})

describe('off, on, taken out, put back', () => {
  it('each takes in or gives back at once, and "Put back" brings back what was there before', async () => {
    const { take, log, standing } = recordingTaker()
    registerTaker('note', take)
    await add(note('x-a', 'A', 'one'))
    expect(await setOn('x-a', false)).toMatchObject({ ok: true, what: 'off' })
    expect(takenIds()).toEqual([])
    expect(await setOn('x-a', true)).toMatchObject({ ok: true, what: 'on' })
    expect(takenIds()).toEqual(['x-a'])
    expect(await takeOut('x-a')).toMatchObject({ ok: true, what: 'removed' })
    expect(list()).toEqual([])
    expect(takenIds()).toEqual([])
    expect(takenOut()).toEqual([{ id: 'x-a', kind: 'note', name: 'A', accepted: true }])
    // Back as it was: added, on.
    expect(await putBack('x-a')).toMatchObject({ ok: true, what: 'back' })
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, on: true, shown: true }])
    expect(standing.get('x-a')).toBe('one')
    expect(takenOut()).toEqual([])
    // Then the states before it, one each time: switched off, and switched on as it was added.
    expect(await putBack('x-a')).toMatchObject({ ok: true })
    expect(list()).toMatchObject([{ on: false, shown: false }])
    expect(await putBack('x-a')).toMatchObject({ ok: true })
    expect(list()).toMatchObject([{ on: true, shown: true, canPutBack: false, canPutNewer: true }])
    expect(await putBack('x-a')).toEqual({ ok: false, status: 409, error: 'Nothing to put back for "x-a".' })
    expect(log).toEqual(['take x-a one', 'giveBack x-a', 'take x-a one', 'giveBack x-a', 'take x-a one', 'giveBack x-a', 'take x-a one'])
  })

  it('an agent\'s "put back" never adds: what is not added now comes back as an offer, and the person is asked', async () => {
    const { take, log } = recordingTaker()
    registerTaker('note', take)
    // What a person added and took out.
    await add(note('x-a', 'A', 'one'))
    await takeOut('x-a')
    expect(await putBack('x-a', 'agent')).toMatchObject({ ok: true, what: 'offered', extension: { accepted: false } })
    expect(list()).toMatchObject([{ id: 'x-a', accepted: false, shown: false }])
    expect(takenIds()).toEqual([])
    expect(news[news.length - 1]).toEqual({ id: 'x-a', kind: 'note', what: 'offered', by: 'agent' })
    // The person's own button adds it again.
    await accept('x-a')
    expect(takenIds()).toEqual(['x-a'])
    // What an agent offers anew after a person took it out is not added by way of the state that was added.
    await takeOut('x-a')
    await offer(note('x-a', 'A', 'two'))
    expect(await putBack('x-a', 'agent')).toMatchObject({ ok: true, what: 'offered', extension: { accepted: false, content: { words: 'one' } } })
    expect(takenIds()).toEqual([])
    expect(log).toEqual(['take x-a one', 'giveBack x-a', 'take x-a one', 'giveBack x-a'])
  })

  it('an agent puts back an earlier state of what is added now, and a person puts back an offer as an offer', async () => {
    registerTaker('note', recordingTaker({ inPlace: true }).take)
    await add(note('x-a', 'A', 'one'))
    await offer(note('x-a', 'A', 'two'))
    expect(await putBack('x-a', 'agent')).toMatchObject({ ok: true, what: 'back', extension: { accepted: true, content: { words: 'one' } } })
    expect(takenIds()).toEqual(['x-a'])
    // An offer that its agent withdrew: put back by a person it is offered again, and the card asks.
    await offer(note('x-b', 'B', 'one'))
    await takeOut('x-b', 'agent')
    expect(takenOut()).toEqual([{ id: 'x-b', kind: 'note', name: 'B', accepted: false }])
    expect(await putBack('x-b')).toMatchObject({ ok: true, what: 'offered', extension: { accepted: false } })
    expect(takenIds()).toEqual(['x-a'])
  })

  it('whoever hears the news reads the state it left', async () => {
    const seen: string[] = []
    const stop = onNews((one) => seen.push(`${one.what}: ${list().map((row) => `${row.id} ${row.accepted ? 'added' : 'offered'}`).join(', ') || 'nothing'}; out: ${takenOut().map((one) => one.id).join(', ') || 'nothing'}`))
    await offer(note('x-a', 'A', 'one'))
    await accept('x-a')
    await takeOut('x-a')
    await putBack('x-a')
    stop()
    expect(seen).toEqual(['offered: x-a offered; out: nothing', 'accepted: x-a added; out: nothing', 'removed: nothing; out: x-a', 'back: x-a added; out: nothing'])
  })

  it('a put back walks back a state each time, and what it replaces is kept ahead: "newer" brings it back', async () => {
    const { take, standing } = recordingTaker({ inPlace: true })
    registerTaker('note', take)
    await add(note('x-a', 'A', 'one'))
    for (const words of ['two', 'three', 'four']) await offer(note('x-a', 'A', words))
    // After three changes by an agent the first state is three presses away.
    expect(await putBack('x-a')).toMatchObject({ ok: true, what: 'back', extension: { content: { words: 'three' } } })
    expect(await putBack('x-a')).toMatchObject({ ok: true, what: 'back', extension: { content: { words: 'two' } } })
    expect(await putBack('x-a')).toMatchObject({ ok: true, what: 'back', extension: { accepted: true, content: { words: 'one' } } })
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, shown: true, canPutBack: false, canPutNewer: true }])
    // And forward again if that was a step too far, a state each time, whoever asks.
    expect(await putNewer('x-a', 'agent')).toMatchObject({ ok: true, what: 'newer', extension: { accepted: true, content: { words: 'two' } } })
    expect(await putNewer('x-a')).toMatchObject({ ok: true, what: 'newer', extension: { content: { words: 'three' } } })
    expect(standing.get('x-a')).toBe('three')
    expect(list()).toMatchObject([{ canPutBack: true, canPutNewer: true }])
    expect(await putNewer('x-a')).toMatchObject({ ok: true, extension: { content: { words: 'four' } } })
    expect(await putNewer('x-a')).toEqual({ ok: false, status: 409, error: 'Nothing newer to bring back for "x-a".' })
  })

  it('a new change empties what is ahead, as any undo does; adding what was offered does not', async () => {
    registerTaker('note', recordingTaker({ inPlace: true }).take)
    await offer(note('x-a', 'A', 'one'))
    await offer(note('x-a', 'A', 'two'))
    expect(await putBack('x-a', 'agent')).toMatchObject({ ok: true, what: 'offered', extension: { content: { words: 'one' } } })
    // The person adds the earlier offer: the newer one is still a press away, and comes as added.
    await accept('x-a')
    expect(list()).toMatchObject([{ accepted: true, canPutNewer: true }])
    expect(await putNewer('x-a')).toMatchObject({ ok: true, what: 'newer', extension: { accepted: true, content: { words: 'two' } } })
    await putBack('x-a')
    for (const change of [() => offer(note('x-a', 'A', 'three')), () => setOn('x-a', false), () => takeOut('x-a')]) {
      expect(list()).toMatchObject([{ canPutNewer: true }])
      expect(await change()).toMatchObject({ ok: true })
      expect(await putNewer('x-a')).toMatchObject({ ok: false, status: 409 })
      await putBack('x-a')
      await putBack('x-a')
    }
  })

  it('keeps as many states ahead as the kind keeps behind', async () => {
    await add(note('x-a', 'A', 'w0'))
    for (let i = 1; i <= 5; i += 1) await add(note('x-a', 'A', `w${i}`))
    // A note keeps three: w2, w3, w4 are behind w5.
    const back: string[] = []
    for (let i = 0; i < 4; i += 1) back.push(((await putBack('x-a')) as { extension?: { content: { words: string } } }).extension?.content.words ?? 'no more')
    expect(back).toEqual(['w4', 'w3', 'w2', 'no more'])
    const forward: string[] = []
    for (let i = 0; i < 4; i += 1) forward.push(((await putNewer('x-a')) as { extension?: { content: { words: string } } }).extension?.content.words ?? 'no more')
    expect(forward).toEqual(['w3', 'w4', 'w5', 'no more'])
  })

  it('keeps what was taken out of ten ids to be put back, the ten that went last', async () => {
    for (let i = 0; i < 12; i += 1) {
      await offer(note(`x-n${i}`, `N${i}`, 'w'))
      await takeOut(`x-n${i}`, 'agent')
    }
    expect(takenOut().map((one) => one.id)).toEqual(['x-n2', 'x-n3', 'x-n4', 'x-n5', 'x-n6', 'x-n7', 'x-n8', 'x-n9', 'x-n10', 'x-n11'])
    expect(await putBack('x-n0')).toEqual({ ok: false, status: 409, error: 'Nothing to put back for "x-n0".' })
    expect(await putBack('x-n11')).toMatchObject({ ok: true, what: 'offered' })
  })

  it('refuses an id that is not there, in a sentence that lists what is', async () => {
    await add(note('x-costs', 'Costs', 'one'))
    expect(await setOn('x-cost', false)).toEqual({ ok: false, status: 404, error: 'There is no extension "x-cost". Extensions: x-costs.' })
    expect(await takeOut('x-cost')).toMatchObject({ ok: false, status: 404 })
    expect(await accept('../agent')).toMatchObject({ ok: false, status: 404, error: 'There is no extension "../agent". Extensions: x-costs.' })
    expect(await putBack('x-none')).toEqual({ ok: false, status: 409, error: 'Nothing to put back for "x-none".' })
  })

  it('holds forty and refuses the forty-first, and an id keeps its kind', async () => {
    for (let i = 0; i < EXTENSION_LIMITS.extensions; i += 1) expect((await offer(note(`x-n${i}`, `N${i}`, 'w'))).ok).toBe(true)
    // The tab's own shelf is the page's: no workspace is behind it, and its refusal names none.
    expect(await offer(note('x-one-more', 'More', 'w'))).toEqual({ ok: false, status: 409, error: 'This page holds 40 extensions, the most there can be. Take one out first.' })
    expect(shelfFull('workspace')).toBe('This workspace holds 40 extensions, the most there can be. Take one out first.')
    // A change of one that is there is no forty-first.
    expect((await offer(note('x-n0', 'N0', 'again'))).ok).toBe(true)
    expect(known()).toHaveLength(40)
    const back = registerKind({ ...noteRow, id: 'memo', name: 'Memo', plural: 'Memos' }, noteWork)
    expect(await offer({ ...note('x-n0', 'N0', 'w'), kind: 'memo' })).toMatchObject({
      ok: false,
      status: 422,
      problems: ['"x-n0" is a note on this shelf, and an extension keeps its kind. Take it out first, or give this one another id.'],
    })
    back()
  })
})

describe('checkExtension', () => {
  it('loads the kind\'s work first, keeps nothing, and answers what the door answers', async () => {
    takeBack()
    let loads = 0
    takeBack = registerKind(noteRow, async () => ((loads += 1), noteWork))
    const read = await checkExtension(JSON.stringify(note('x-a', 'A', 'one')))
    expect(read.ok).toBe(true)
    expect(loads).toBe(1)
    expect(list()).toEqual([])
    expect(await checkExtension({ ...note('x-a', 'A', 'one'), kind: 'widget' })).toEqual({ ok: false, problems: ['"kind" must be a kind this app reads (note); it is "widget".'] })
  })
})
