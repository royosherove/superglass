import { describe, expect, it } from 'vitest'
import { setup } from './testing/fakeAgent'

describe('the end of a turn, told to the app', () => {
  it('is told once for each turn of the chat that ends, however it ended, and never while the turn still works', async () => {
    let told = 0
    const { agent, fake, state } = setup({
      afterTurn: () => {
        told += 1
      },
    })
    await agent.check()
    await agent.openChat('checkout')
    const chatId = (): string => state().chats.checkout.chatId

    await agent.send('Add a queue')
    fake.emit(chatId(), { type: 'activity', turn: '1', line: 'Added 1 shape', kind: 'add' })
    expect(told).toBe(0)
    fake.emit(chatId(), { type: 'done', turn: '1', ok: true, stopped: false })
    expect(told).toBe(1)

    await agent.send('And another')
    fake.emit(chatId(), { type: 'done', turn: '2', ok: false, stopped: true })
    expect(told).toBe(2)

    await agent.send('Once more')
    fake.emit(chatId(), { type: 'error', turn: '3', message: 'It broke.' }, { type: 'done', turn: '3', ok: false, stopped: false })
    expect(told).toBe(3)
  })
})
