import { describe, expect, it } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import { fromTheBoxItself } from './appsWords'
import { keptRecord, setup } from './testing/fakeAgent'

/**
 * Which words of a message the page names as the app's own (docs/agent.md, "The style guide"): what was
 * written into the message box for the person (`setDraft` with the stretch, as `putInMessageBox` calls it),
 * for as long as the person has not changed it. On a fake server that records every request.
 */

/** A question the Bottleneck card writes into the message box, about a shape that somebody named "Style checker". */
const QUESTION = 'Give Style checker computers of its own'

/** A store whose list of agents is read: `send` sends what the box holds and ends the turn; `named` is what each message named as the app's words. */
async function chatting() {
  const world = setup()
  await world.agent.check()
  const send = async (): Promise<void> => {
    await world.agent.send(world.agent.currentDraft())
    const turn = world.chat().turns.at(-1)
    if (turn?.id) world.fake.emit(world.chat().chatId, { type: 'done', turn: turn.id, ok: true, stopped: false })
  }
  return { ...world, send, named: () => world.fake.turns.map((turn) => turn.request.suggested) }
}

describe('the words of a message that the app wrote into the box', () => {
  it('go with the message, named as the app\'s, when the person sends them as they stand', async () => {
    const { agent, fake, send, named } = await chatting()
    agent.setDraft(QUESTION, QUESTION)
    await send()
    expect(fake.turns[0].request.message).toBe(QUESTION)
    expect(named()).toEqual([[QUESTION]])
  })

  it('stay the app\'s with the person\'s own words after them, or before them', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(`${QUESTION} change the style guide: short labels`)
    await send()
    agent.setDraft('Look at the second layer.')
    agent.setDraft(`Look at the second layer. ${QUESTION}`, QUESTION)
    await send()
    expect(named()).toEqual([[QUESTION], [QUESTION]])
  })

  it('one key inside them names the whole message as the app\'s, also when the key is taken back', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft('Give Style checker two computers of its own')
    await send()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(QUESTION.slice(0, -1))
    agent.setDraft(QUESTION)
    await send()
    expect(named()).toEqual([['Give Style checker two computers of its own'], [QUESTION]])
  })

  it('once they were changed, what is typed after them in that box is named with them', async () => {
    const { agent, send, named } = await chatting()
    const asked = `${QUESTION.slice(0, -1)} change the style guide: short labels`
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(QUESTION.slice(0, -1))
    agent.setDraft(asked)
    await send()
    expect(named()).toEqual([[asked]])
  })

  it('taken out of a box that keeps other words, they leave its whole message named as the app\'s', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft(`Look at the second layer. ${QUESTION}`, QUESTION)
    agent.setDraft('Look at the second layer. ')
    agent.setDraft('Look at the second layer. Change the style guide: short labels')
    await send()
    expect(named()).toEqual([['Look at the second layer. Change the style guide: short labels']])
  })

  it('a box is the person\'s again once its message is sent or the app writes it whole anew, and not when it is emptied by hand', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(QUESTION.slice(0, -1))
    agent.setDraft('')
    agent.setDraft('Change the style guide: short labels')
    await send()
    agent.setDraft('Change the style guide: shorter labels')
    await send()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(QUESTION.slice(0, -1))
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(`${QUESTION} change the style guide: short labels`)
    await send()
    expect(named()).toEqual([['Change the style guide: short labels'], undefined, [QUESTION]])
  })

  it('emptied by hand and brought back by the box\'s own undo, whole or in part, they are named as the app\'s: nobody typed them', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft('')
    agent.setDraft(QUESTION)
    await send()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft('')
    agent.setDraft('Give Style checker')
    await send()
    expect(named()).toEqual([[QUESTION], ['Give Style checker']])
  })

  it('emptied and brought back after a busy server put them back in the box, they are named as the app\'s', async () => {
    const { agent, fake, send, named } = await chatting()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'A turn is already running in this chat.', 409)
    }
    agent.setDraft(QUESTION, QUESTION)
    await send()
    fake.startAnswer = null
    agent.setDraft('')
    agent.setDraft(QUESTION)
    await send()
    expect(named()).toEqual([[QUESTION], [QUESTION]])
  })

  it('emptied and brought back in the box of a drawing that was saved with them, they are named as the app\'s', async () => {
    const { agent, world, send, named } = await chatting()
    world.diagram = null
    agent.setDraft(QUESTION, QUESTION)
    await agent.save()
    agent.setDraft('')
    agent.setDraft(QUESTION)
    await send()
    expect(named()).toEqual([[QUESTION]])
  })

  it('what the box\'s own undo brings back names its message whole: after a message went from the box, and beside what the app wrote anew', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft('')
    agent.setDraft('hi')
    await send()
    agent.broughtBack(QUESTION)
    await send()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft('')
    agent.setDraft('What if the work doubles?', 'What if the work doubles?')
    agent.broughtBack(`What if the work doubles?${QUESTION}`)
    await send()
    expect(named()).toEqual([['hi'], [QUESTION], [`What if the work doubles?${QUESTION}`]])
  })

  it('an undo that leaves the box empty marks nothing: what is typed there next is the person\'s', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft('Change the style giude')
    agent.broughtBack('')
    agent.setDraft('Change the style guide: short labels')
    await send()
    expect(named()).toEqual([undefined])
  })

  it('a box\'s own undo, redo and yank are told from typing, from a paste and from a browser that says nothing', () => {
    expect(['historyUndo', 'historyRedo', 'insertFromYank', 'insertText', 'insertFromPaste', 'deleteContentBackward', undefined].map(fromTheBoxItself)).toEqual([true, true, true, false, false, false, false])
  })

  it('written twice into one box, a copy that is changed names the whole message as the app\'s though the other copy stands', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(`${QUESTION} and ${QUESTION}`, QUESTION)
    agent.setDraft(`${QUESTION} and ${QUESTION.slice(0, -1)}`)
    await send()
    expect(named()).toEqual([[`${QUESTION} and ${QUESTION.slice(0, -1)}`]])
  })

  it('kept for a box that already ends with them, they are not written into it a second time', async () => {
    const { agent, world, send, named } = await chatting()
    world.diagram = null
    agent.setDraft(QUESTION, QUESTION)
    world.diagram = 'checkout'
    agent.setDraft(QUESTION, QUESTION)
    agent.handKept()
    expect(agent.currentDraft()).toBe(QUESTION)
    await send()
    expect(named()).toEqual([[QUESTION]])
  })

  it('asking a message again leaves what is being typed in the box, with the app\'s words in it', async () => {
    const { agent, fake, chat, send, named } = await chatting()
    agent.setDraft('Look at the second layer.')
    await agent.send(agent.currentDraft())
    fake.emit(chat().chatId, { type: 'error', turn: '1', message: 'Claude Code exited with code 1.' }, { type: 'done', turn: '1', ok: false, stopped: false })
    agent.setDraft(`${QUESTION} and say why`, QUESTION)
    await agent.retry(chat().turns[0].key)
    expect(agent.currentDraft()).toBe(`${QUESTION} and say why`)
    fake.emit(chat().chatId, { type: 'done', turn: '2', ok: true, stopped: false })
    await send()
    expect(named()).toEqual([undefined, undefined, [QUESTION]])
  })

  it('a drawing whose id is a name that every object carries ("constructor") has a message box and a chat like any other', async () => {
    const { agent, world, fake, send, named } = await chatting()
    world.diagram = 'constructor'
    expect(agent.currentDraft()).toBe('')
    agent.setDraft(QUESTION, QUESTION)
    await send()
    expect(fake.turns.map((turn) => turn.request.message)).toEqual([QUESTION])
    expect(named()).toEqual([[QUESTION]])
  })

  it('a message the person typed whole names none, and neither does the message after one that did', async () => {
    const { agent, fake, send } = await chatting()
    agent.setDraft('Change the style guide: short labels')
    await send()
    agent.setDraft(QUESTION, QUESTION)
    await send()
    agent.setDraft(`Thank you. ${QUESTION}`)
    await send()
    expect(fake.turns.map((turn) => 'suggested' in turn.request)).toEqual([false, true, false])
  })

  it('several stand in one box, each named, and one that ends in a space is named without it', async () => {
    const { agent, send, named } = await chatting()
    agent.setDraft('What if the work doubles?', 'What if the work doubles?')
    agent.setDraft(`What if the work doubles? ${QUESTION}`, QUESTION)
    await send()
    agent.setDraft('Draw a factory for: ', 'Draw a factory for: ')
    agent.setDraft('Draw a factory for: invoices')
    await send()
    expect(named()).toEqual([['What if the work doubles?', QUESTION], ['Draw a factory for:']])
  })

  it('go back into the box with a message that a busy server did not take', async () => {
    const { agent, fake, state, send, named } = await chatting()
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'A turn is already running in this chat.', 409)
    }
    agent.setDraft(QUESTION, QUESTION)
    await send()
    expect(state().drafts.checkout).toBe(QUESTION)
    fake.startAnswer = null
    await send()
    expect(named()).toEqual([[QUESTION], [QUESTION]])
  })

  it('stay the app\'s in a message that a busy server did not take and that comes back in front of words typed since, and so do the app\'s words among those', async () => {
    const { agent, fake, state, send, named } = await chatting()
    const second = 'What if the work doubles?'
    fake.startAnswer = () => {
      throw new AgentApiError('busy', 'A turn is already running in this chat.', 409)
    }
    let refuse: () => void = () => undefined
    fake.slow = new Promise<void>((resolve) => {
      refuse = resolve
    })
    agent.setDraft(QUESTION, QUESTION)
    const sending = send()
    agent.setDraft(second, second)
    refuse()
    await sending
    expect(state().drafts.checkout).toBe(`${QUESTION}\n${second}`)
    fake.startAnswer = null
    fake.slow = null
    await send()
    expect(fake.turns.map((turn) => turn.request.message)).toEqual([QUESTION, `${QUESTION}\n${second}`])
    expect(named()).toEqual([[QUESTION], [QUESTION, second]])
  })

  it('are named again when the message is asked again', async () => {
    const { agent, fake, chat, named } = await chatting()
    agent.setDraft(`${QUESTION} and say why`, QUESTION)
    await agent.send(agent.currentDraft())
    fake.emit(chat().chatId, { type: 'error', turn: '1', message: 'Claude Code exited with code 1.' }, { type: 'done', turn: '1', ok: false, stopped: false })
    await agent.retry(chat().turns[0].key)
    expect(fake.turns.map((turn) => turn.request.message)).toEqual([`${QUESTION} and say why`, `${QUESTION} and say why`])
    expect(named()).toEqual([[QUESTION], [QUESTION]])
  })

  it('a message of a chat that came back from the server is named whole when it is asked again: nobody knows any more which of its words the person typed', async () => {
    const { agent, fake, chat, named } = await chatting()
    fake.records.set('kept-1', keptRecord('kept-1', { turns: [{ ...keptRecord('kept-1').turns[0], message: QUESTION, ok: false, error: 'Claude Code exited with code 1.' }] }))
    expect(await agent.takeUp('kept-1')).toBe(true)
    await agent.retry(chat().turns[0].key)
    expect(named()).toEqual([[QUESTION]])
  })

  it('go with the words when a drawing kept in this browser alone is saved to the workspace and the words are handed to its box', async () => {
    const { agent, world, send, named } = await chatting()
    world.diagram = null
    agent.setDraft(QUESTION, QUESTION)
    await agent.save()
    await send()
    expect(named()).toEqual([[QUESTION]])
  })

  it('changed before the drawing was saved, they name the whole message in the saved drawing\'s box as well', async () => {
    const { agent, world, send, named } = await chatting()
    world.diagram = null
    agent.setDraft(QUESTION, QUESTION)
    agent.setDraft(QUESTION.slice(0, -1))
    agent.setDraft(QUESTION)
    await agent.save()
    await send()
    expect(named()).toEqual([[QUESTION]])
  })

  it('handed to a box that holds words of the app\'s already, both are named', async () => {
    const { agent, world, send, named } = await chatting()
    agent.setDraft('What if the work doubles? ', 'What if the work doubles?')
    world.diagram = null
    agent.setDraft(QUESTION, QUESTION)
    world.diagram = 'checkout'
    agent.handKept()
    await send()
    expect(named()).toEqual([['What if the work doubles?', QUESTION]])
  })

  it('dropped where no box can follow, they are kept as the app\'s no longer', async () => {
    const { agent, world, state } = await chatting()
    world.diagram = null
    agent.setDraft(QUESTION, QUESTION)
    agent.keep(() => '')
    expect(state().suggested).toEqual({})
  })
})
