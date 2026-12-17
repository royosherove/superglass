import { describe, expect, it } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import type { Told } from '../../tutorials/running'
import { PICTURE_TROUBLE } from '../explain/words'
import type { Taken } from './pictures'
import { TUTORIAL_CHAT } from './store'
import { setup, TAKING_PICTURES, UI } from './testing/fakeAgent'
import { NO_PICTURES_HERE, NO_PICTURES_IN_TUTORIAL, PICTURE_TOO_LARGE, tooManyPictures } from './words'

/** The pictures that wait above the message box, in the chat's store: on the fake server, the door handed in. */

const file = (name: string): File => new File([name], name, { type: 'image/png' })
/** What the door makes of a file: a small JPEG whose address ends in the file's name, so that a case can tell which is which. */
const made = (name: string): Exclude<Taken, { trouble: unknown }> => ({ data: `data:image/jpeg;base64,${name}`, type: 'image/jpeg', bytes: 1000, width: 640, height: 400 })
const door = async (taken: Blob): Promise<Taken> => made((taken as File).name)

/** A chat on a server that takes pictures, the list read. */
async function taking(readPicture: (taken: Blob) => Promise<Taken> = door) {
  const world = setup({ readPicture })
  world.fake.harnessAnswer = () => TAKING_PICTURES
  await world.agent.check()
  await world.agent.openChat('checkout')
  return world
}
const waiting = (state: () => { pictures: Record<string, Array<{ data: string }>> }, chat = 'checkout'): string[] => (state().pictures[chat] ?? []).map((one) => one.data)

describe('pictures pasted into the chat on the stage', () => {
  it('wait for its next message, in order, each as the door made it', async () => {
    const { agent, state } = await taking()
    await agent.addPictures([file('one'), file('two')])
    expect(state().pictures.checkout.map(({ key: _key, ...picture }) => picture)).toEqual([made('one'), made('two')])
    expect(new Set(state().pictures.checkout.map((one) => one.key)).size).toBe(2)
    expect(state().announcement.text).toBe('2 pictures added to your next message.')
  })

  it('three at the most: a fourth is not held, and one sentence says how many were not added', async () => {
    const { agent, state } = await taking()
    await agent.addPictures([file('one'), file('two')])
    await agent.addPictures([file('three'), file('four'), file('five')])
    expect(waiting(state)).toEqual([made('one').data, made('two').data, made('three').data])
    expect(state().pictureTrouble.checkout).toBe('A message takes 3 pictures: 2 more were not added.')
    await agent.addPictures([file('six')])
    expect(waiting(state)).toHaveLength(3)
    expect(state().pictureTrouble.checkout).toBe('A message takes 3 pictures: 1 more was not added.')
  })

  it('while the door reads, the chat counts what is being read', async () => {
    let done: () => void = () => undefined
    const slow = new Promise<void>((resolve) => {
      done = resolve
    })
    const { agent, state } = await taking(async (taken) => {
      await slow
      return door(taken)
    })
    const adding = agent.addPictures([file('one'), file('two')])
    expect(state().readingPictures.checkout).toBe(2)
    expect(waiting(state)).toEqual([])
    done()
    await adding
    expect(state().readingPictures.checkout ?? 0).toBe(0)
    expect(waiting(state)).toHaveLength(2)
  })

  it('a picture the door could not read, or that stays too large, is not held and says why', async () => {
    const { agent, state } = await taking(async (taken) => ((taken as File).name === 'broken' ? { trouble: 'unreadable' } : (taken as File).name === 'huge' ? { trouble: 'too large' } : door(taken)))
    await agent.addPictures([file('broken')])
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[], PICTURE_TROUBLE.unreadable])
    await agent.addPictures([file('one'), file('huge')])
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[made('one').data], PICTURE_TOO_LARGE])
  })

  it('a picture the door is not asked for, of too many pixels or bytes, is not held and says so with both bounds', async () => {
    const { agent, state } = await taking(async () => ({ trouble: 'too heavy' }))
    await agent.addPictures([file('vast')])
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[], 'That picture is too large to read here (over 120 million pixels, or a file of over 64 MB), so it was not added. Crop it, or save it smaller, and paste again.'])
  })

  it('a trouble goes when it is put away, when the next picture comes in, and when the message is sent', async () => {
    const { agent, state } = await taking()
    agent.refusePaste('Nothing this page can read is on the clipboard. A screenshot copied to the clipboard always works.')
    expect(state().pictureTrouble.checkout).toMatch(/^Nothing this page can read/)
    agent.putPictureTroubleAway()
    expect(state().pictureTrouble.checkout).toBeUndefined()
    agent.refusePaste(PICTURE_TROUBLE.unreadable)
    await agent.addPictures([file('one')])
    expect(state().pictureTrouble.checkout).toBeUndefined()
    agent.refusePaste(PICTURE_TROUBLE.unreadable)
    await agent.send('Build this')
    expect(state().pictureTrouble.checkout).toBeUndefined()
  })

  it('a refusal goes with a picture that is taken off: what was refused has room now', async () => {
    const { agent, state } = await taking()
    await agent.addPictures([file('one'), file('two'), file('three'), file('four')])
    expect([waiting(state).length, state().pictureTrouble.checkout]).toEqual([3, tooManyPictures(1)])
    agent.removePicture(state().pictures.checkout[1].key)
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[made('one').data, made('three').data], undefined])
  })

  it('the x takes one off, and the others keep their order', async () => {
    const { agent, state } = await taking()
    await agent.addPictures([file('one'), file('two'), file('three')])
    agent.removePicture(state().pictures.checkout[1].key)
    expect(waiting(state)).toEqual([made('one').data, made('three').data])
    expect(state().announcement.text).toBe('Picture 2 removed.')
  })
})

describe('a picture that came from a file', () => {
  const PHOTO = { name: 'photo.png', size: 88_000, modified: 1_700_000_000_456 }

  it('carries the name, the size and the time of its file where they are handed over beside it; a pasted one carries none', async () => {
    const { agent, state } = await taking()
    await agent.addPictures([file('one')], [PHOTO])
    await agent.addPictures([file('two')])
    expect(state().pictures.checkout.map(({ key: _key, ...picture }) => picture)).toEqual([{ ...made('one'), file: PHOTO }, made('two')])
  })

  it('goes with its message as its bytes alone: the request names no file, and the turn holds its kind, its size and its bytes', async () => {
    const { agent, fake, chat } = await taking()
    await agent.addPictures([file('one')], [PHOTO])
    await agent.send('What is this?')
    expect(fake.turns.map((turn) => turn.request)).toEqual([{ diagram: 'checkout', ui: UI, message: 'What is this?', harness: 'claude', pictures: [made('one').data] }])
    expect(chat().turns[0].pictures).toEqual([{ type: 'image/jpeg', bytes: 1000, data: made('one').data }])
  })

  it('keeps what it carries where a busy server puts it back above the box, and the turn of its message holds no name', async () => {
    const { agent, fake, state, chat } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message.', 409)
    }
    await agent.addPictures([file('one')], [PHOTO])
    await agent.send('What is this?')
    expect(state().pictures.checkout.map((one) => one.file)).toEqual([PHOTO])
    fake.startAnswer = null
    await agent.send('What is this?')
    expect(JSON.stringify(chat().turns)).not.toContain(PHOTO.name)
  })
})

describe('a message sent with pictures', () => {
  it('posts them in the message\'s own request, as their data addresses, and empties the strip', async () => {
    const { agent, fake, state, chat } = await taking()
    await agent.addPictures([file('one'), file('two')])
    await agent.send('Build this architecture')
    expect(fake.turns.map((turn) => turn.request)).toEqual([{ diagram: 'checkout', ui: UI, message: 'Build this architecture', harness: 'claude', pictures: [made('one').data, made('two').data] }])
    expect(waiting(state)).toEqual([])
    expect(chat().turns[0].pictures).toEqual([
      { type: 'image/jpeg', bytes: 1000, data: made('one').data },
      { type: 'image/jpeg', bytes: 1000, data: made('two').data },
    ])
  })

  it('a message with none posts the body it always posted, with no key more', async () => {
    const { agent, fake, chat } = await taking()
    await agent.send('  Make these red  ')
    expect(fake.turns).toEqual([{ chatId: chat().chatId, request: { diagram: 'checkout', message: 'Make these red', harness: 'claude', ui: UI } }])
    expect(Object.keys(chat().turns[0])).not.toContain('pictures')
  })

  it('a busy server puts the words back in the box and the pictures back above it, in front of a picture pasted since', async () => {
    const { agent, fake, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message.', 409)
    }
    await agent.addPictures([file('one')])
    await agent.send('Build this')
    expect([state().drafts.checkout, waiting(state)]).toEqual(['Build this', [made('one').data]])

    // Something pasted while the message was on its way stays, behind the pictures of the message.
    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    const sending = agent.send('Build this')
    await agent.addPictures([file('later')])
    refuse()
    await sending
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[made('one').data, made('later').data], undefined])
  })

  it('a busy server puts the pictures of a message back in front of more pictures pasted since than a message takes: the last of those are not added, and the line above the box says how many', async () => {
    const { agent, fake, state } = await taking()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message.', 409)
    }
    await agent.addPictures([file('one'), file('two')])
    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    const sending = agent.send('Build this')
    await agent.addPictures([file('later'), file('last')])
    refuse()
    await sending
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[made('one').data, made('two').data, made('later').data], tooManyPictures(1)])
  })

  it('a busy server puts three pictures back while a picture pasted since is still being read: that one is not added once it is read, the line above the box says so, and three at the most ever wait', async () => {
    let read: () => void = () => undefined
    const later = new Promise<void>((resolve) => {
      read = resolve
    })
    const { agent, fake, state } = await taking(async (taken) => {
      if ((taken as File).name === 'later') await later
      return door(taken)
    })
    await agent.addPictures([file('one'), file('two'), file('three')])
    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'The agent is still working on the last message.', 409)
    }
    const sending = agent.send('Build this')
    const adding = agent.addPictures([file('later')])
    refuse()
    await sending
    expect(waiting(state)).toEqual([made('one').data, made('two').data, made('three').data])
    read()
    await adding
    expect([waiting(state), state().pictureTrouble.checkout, state().readingPictures.checkout]).toEqual([[made('one').data, made('two').data, made('three').data], tooManyPictures(1), 0])
  })

  it('"Try again" posts the last message\'s pictures again; a message whose pictures the page holds no bytes of is not sent again', async () => {
    const { agent, fake, chat } = await taking()
    await agent.addPictures([file('one')])
    await agent.send('Build this')
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: false, stopped: false })
    await agent.retry(chat().turns[0].key)
    expect(fake.turns.map((turn) => turn.request.pictures)).toEqual([[made('one').data], [made('one').data]])

    fake.emit(chat().chatId, { type: 'done', turn: '2', ok: true, stopped: false })
    // The first message's pictures are cards now: the page let their bytes go as the second message began.
    await agent.retry(chat().turns[0].key)
    expect(fake.turns).toHaveLength(2)
  })

  it('the page holds the bytes of the last message\'s pictures alone: as a second message begins, the first keeps their kind and size', async () => {
    const { agent, fake, chat } = await taking()
    await agent.addPictures([file('one')])
    await agent.send('Build this')
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: true, stopped: false })
    await agent.send('And a cache')
    expect(chat().turns[0].pictures).toEqual([{ type: 'image/jpeg', bytes: 1000 }])
    expect(Object.keys(chat().turns[1])).not.toContain('pictures')
  })
})

describe('where pictures are not taken, and whose they are', () => {
  it('a server whose list says no word of pictures is sent none: the paste is refused and nothing waits', async () => {
    const { agent, fake, state } = setup({ readPicture: door })
    await agent.check()
    await agent.addPictures([file('one')])
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[], NO_PICTURES_HERE])
    await agent.send('Build this')
    expect(Object.keys(fake.turns[0].request)).not.toContain('pictures')
  })

  /** A picture that waits above the box of a chat whose server took pictures when it was pasted; `stopTaking`: another server answers on the port now, and its list says no word of pictures. */
  async function pastedBefore() {
    const world = setup({ readPicture: door })
    const withoutPictures = world.fake.harnessAnswer
    world.fake.harnessAnswer = () => TAKING_PICTURES
    await world.agent.check()
    await world.agent.openChat('checkout')
    await world.agent.addPictures([file('one')])
    const stopTaking = async (): Promise<void> => {
      world.fake.harnessAnswer = withoutPictures
      await world.agent.check()
    }
    return { ...world, stopTaking }
  }

  it('a picture that waits is not sent to a server that no longer says it takes pictures: nothing is posted, the picture stays, and a sentence says why', async () => {
    const { agent, fake, state, stopTaking } = await pastedBefore()
    await stopTaking()
    await agent.send('Build this')
    expect(fake.turns).toEqual([])
    expect([waiting(state), state().pictureTrouble.checkout]).toEqual([[made('one').data], NO_PICTURES_HERE])
  })

  it('"Try again" sends a message\'s pictures to no such server either, and says why', async () => {
    const { agent, fake, state, chat, stopTaking } = await pastedBefore()
    await agent.send('Build this')
    fake.emit(chat().chatId, { type: 'done', turn: '1', ok: false, stopped: false })
    await stopTaking()
    await agent.retry(chat().turns[0].key)
    expect(fake.turns).toHaveLength(1)
    expect(state().pictureTrouble.checkout).toBe(NO_PICTURES_HERE)
  })

  it('a chat about a tutorial refuses with its own sentence', async () => {
    const tutorial = (): Told => ({ title: 'First steps', task: { number: 1, of: 9, say: 'Zoom in.', byPerson: false }, finished: false, left: false, lines: () => ['Tutorial “First steps”.'] })
    const world = setup({ readPicture: door, tutorial })
    world.world.diagram = null
    world.fake.harnessAnswer = () => ({ ...TAKING_PICTURES, tutorials: true })
    await world.agent.check()
    await world.agent.addPictures([file('one')])
    expect([waiting(world.state, TUTORIAL_CHAT), world.state().pictureTrouble[TUTORIAL_CHAT]]).toEqual([[], NO_PICTURES_IN_TUTORIAL])
  })

  it('"New chat" keeps the pictures that wait, and another diagram\'s chat has its own', async () => {
    const { agent, state, world } = await taking()
    await agent.addPictures([file('one')])
    agent.newChat()
    expect(waiting(state)).toEqual([made('one').data])
    world.diagram = 'billing'
    expect(waiting(state, 'billing')).toEqual([])
    await agent.addPictures([file('two')])
    expect([waiting(state), waiting(state, 'billing')]).toEqual([[made('one').data], [made('two').data]])
  })

  it('a picture the door finishes after another diagram took the stage is its own chat\'s', async () => {
    let done: () => void = () => undefined
    const slow = new Promise<void>((resolve) => {
      done = resolve
    })
    const { agent, state, world } = await taking(async (taken) => {
      await slow
      return door(taken)
    })
    const adding = agent.addPictures([file('one')])
    world.diagram = 'billing'
    done()
    await adding
    expect([waiting(state), waiting(state, 'billing')]).toEqual([[made('one').data], []])
  })

  it('with no door handed in, no picture is ever taken', async () => {
    const world = setup()
    world.fake.harnessAnswer = () => TAKING_PICTURES
    await world.agent.check()
    await world.agent.addPictures([file('one')])
    expect([waiting(world.state), world.state().pictureTrouble.checkout]).toEqual([[], undefined])
  })
})
