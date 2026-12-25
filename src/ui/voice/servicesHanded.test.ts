import { describe, expect, it } from 'vitest'
import { MOST_SOUND_BYTES } from '../../voice/aloud/fetchedVoice'
import { createServicesHanded, idsSaid } from './servicesHanded'

const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })

/** A page and its server as a row sets them: what the server answers, and everything that was asked. */
function page(answer: () => Response | Promise<Response> = () => json({ speech: ['elevenlabs', 'cartesia'] })) {
  const world = { may: true, there: true, answer, asked: [] as { path: string; init: RequestInit }[], there_asked: [] as boolean[] }
  const handed = createServicesHanded({
    mayAskServer: () => world.may,
    serverIsThere: async (again) => (world.there_asked.push(again), world.there),
    fetch: async (path, init) => (world.asked.push({ path, init }), world.answer()),
  })
  return { world, handed, ids: () => handed.store.getState().ids }
}

describe('what an answer says of the speech services that a server was handed', () => {
  it.each<[string, unknown, string[]]>([
    ['both, in the order of the app whatever the order of the answer', { speech: ['cartesia', 'elevenlabs'] }, ['elevenlabs', 'cartesia']],
    ['one', { speech: ['cartesia'] }, ['cartesia']],
    ['none', { speech: [] }, []],
    ['both ids twice: each is kept once', { speech: ['elevenlabs', 'cartesia', 'cartesia', 'elevenlabs'] }, ['elevenlabs', 'cartesia']],
    ['an id in other capitals, a made-up id and the names of the prototype: not ids of the table', { speech: ['ElevenLabs', 'CARTESIA', 'made-up', 'constructor', '__proto__', 'toString'] }, []],
    ['numbers, objects, lists and nothing among the ids', { speech: [1, { id: 'cartesia' }, ['cartesia'], null, 'cartesia'] }, ['cartesia']],
    ['60,000 ids that are none, and one of the table after them', { speech: [...Array.from({ length: 60_000 }, (_, at) => `made-up-${at}`), 'elevenlabs'] }, ['elevenlabs']],
    ['a text in the place of the list', { speech: 'elevenlabs' }, []],
    ['a number in the place of the list', { speech: 2 }, []],
    ['an object in the place of the list', { speech: { 0: 'elevenlabs', length: 1 } }, []],
    ['a text', 'elevenlabs', []],
    ['a number', 7, []],
    ['a list', ['elevenlabs'], []],
    ['nothing', null, []],
    ['the part hear alone, as a server from before answers', { hear: { way: 'whisper' } }, []],
  ])('keeps the ids of the table alone: %s', (_what, answer, kept) => {
    expect(idsSaid(answer)).toEqual(kept)
  })

  it('reads a list that the answer bears itself, never one of a prototype', () => {
    expect(idsSaid(Object.create({ speech: ['elevenlabs'] }))).toEqual([])
  })
})

describe('what the page was told of the speech services of its server', () => {
  it('is nothing before a reading, and nothing is asked until one is called for', () => {
    const { world, handed, ids } = page()
    expect([ids(), handed.told('elevenlabs'), handed.told('cartesia'), world.asked, world.there_asked]).toEqual([[], false, false, [], []])
  })

  it('is read by one request that keeps nothing and follows no redirect, once the server says that it is there', async () => {
    const { world, handed, ids } = page()
    await handed.read()
    expect(world.asked).toEqual([{ path: '/api/voice?only=speech', init: { cache: 'no-store', redirect: 'error' } }])
    expect([ids(), handed.told('elevenlabs'), handed.told('cartesia'), world.there_asked]).toEqual([['elevenlabs', 'cartesia'], true, true, [false]])
  })

  it('asks nothing where the page may not ask a server, and nothing where no server is there', async () => {
    const { world, handed, ids } = page()
    world.may = false
    await handed.read()
    expect([ids(), world.asked, world.there_asked]).toEqual([[], [], []])
    world.may = true
    world.there = false
    await handed.read()
    expect([ids(), world.asked, world.there_asked]).toEqual([[], [], [true]])
  })

  it('is one reading where two are called for at once, and the first asks what the page knows of its server, a later one asks anew', async () => {
    const { world, handed } = page()
    await Promise.all([handed.read(), handed.read()])
    await handed.read()
    expect([world.asked.length, world.there_asked]).toEqual([2, [false, true]])
  })

  it('is read again when the server is there after a reading that got no answer, and is then told', async () => {
    const { world, handed, ids } = page(() => {
      throw new Error('no answer')
    })
    await handed.read()
    expect([ids(), world.asked.length]).toEqual([[], 1])
    world.answer = () => json({ speech: ['cartesia'] })
    await handed.read()
    expect([ids(), handed.told('cartesia'), handed.told('elevenlabs'), world.asked.length]).toEqual([['cartesia'], true, false, 2])
  })

  it('follows the server: a later reading that names no service, or gets no answer, takes back what an earlier one said', async () => {
    const { world, handed, ids } = page()
    await handed.read()
    world.answer = () => json({ speech: [] })
    await handed.read()
    expect(ids()).toEqual([])
    world.answer = () => json({ speech: ['elevenlabs'] })
    await handed.read()
    world.there = false
    await handed.read()
    expect(ids()).toEqual([])
  })

  it.each<[string, () => Response]>([
    ['refuses', () => json({ speech: ['elevenlabs'] }, 403)],
    ['has no such route', () => json({ speech: ['elevenlabs'] }, 404)],
    ['answers a page', () => new Response('<p>speech</p>', { headers: { 'content-type': 'text/html' } })],
    ['answers nothing', () => new Response(null)],
    ['says a length over the bound of a sound', () => new Response(JSON.stringify({ speech: ['elevenlabs'] }), { headers: { 'content-length': String(MOST_SOUND_BYTES + 1) } })],
  ])('is nothing where the server %s', async (_what, answer) => {
    const { handed, ids } = page(answer)
    await handed.read()
    expect(ids()).toEqual([])
  })
  it.each<[string, () => Response, boolean]>([
    ['a list of both', () => json({ speech: ['elevenlabs', 'cartesia'] }), true],
    ['an empty list', () => json({ speech: [] }), true],
    ['a list of ids that the app does not know', () => json({ speech: ['made-up'] }), true],
    ['no list', () => json({ hear: {} }), false],
    ['a text in the place of the list', () => json({ speech: 'elevenlabs' }), false],
    ['a refusal', () => json({ speech: [] }, 403), false],
  ])('says whether an answer with a list is in: none before a reading, and after %s', async (_what, answer, listed) => {
    const { handed } = page(answer)
    expect(handed.store.getState().listed).toBe(false)
    await handed.read()
    expect(handed.store.getState().listed).toBe(listed)
  })

  it('says that no answer with a list is in once a later reading finds no server', async () => {
    const { world, handed } = page()
    await handed.read()
    world.there = false
    await handed.read()
    expect(handed.store.getState()).toEqual({ ids: [], listed: false })
  })
})
