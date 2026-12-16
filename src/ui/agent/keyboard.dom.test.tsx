// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import { installFocusPolicy } from '../kit/focus'
import { showLarge, useShownLarge } from '../explain/shownLarge'
import { ExplainViewer } from '../explain/Viewer'
import { agent } from './agent'
import { ChatRoot } from './AgentPanel'
import { beginTurn, chatFromRecord, emptyChat } from './chat'
import type { Chat } from './chat'
import { Composer } from './Composer'
import { Conversation } from './Conversation'
import { Waiting } from './States'
import { keyOn, LEFT, TAKEN } from './testing/keyOn'
import { eachCaseOnAPageOfItsOwn, asks, box, hint, host, JPEG, named, pasted, posted, press, root, said, send, SHOT, showComposer, strip, thumbnails, type, xs } from './testing/picturesPage'
import { PICTURE_OF_MESSAGE, sayWhatToDo } from './words'

/**
 * Who holds the keyboard in the chat, in a DOM without layout: a press where Send stands dead, Esc on a button, a
 * character typed and words pasted with the keyboard on a button of the chat's panel, a letter typed over the large
 * view of a waiting picture, a press of the pointer made while a person writes. What a real browser does with the
 * keyboard of a button that goes dead, and real keys, are seen in e2e/agent-keyboard.spec.ts.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn() }))

eachCaseOnAPageOfItsOwn()

describe('a press of the pointer on Send', () => {
  /** The press as the browser hands it to the page (a dead button takes no click: the press itself reaches the row); answers whether it was prevented. */
  function pressOnSend(): boolean {
    const event = new Event('pointerdown', { bubbles: true, cancelable: true })
    act(() => void send().dispatchEvent(event))
    return event.defaultPrevented
  }

  it('where it stands dead for want of words is prevented, so that the browser does not hand the keyboard to the page, and leaves the cursor in the message box: from the box and from a button of the foot', async () => {
    showComposer()
    await pasted()
    expect([send().disabled, hint()]).toEqual([true, sayWhatToDo(1)])
    act(() => box().focus())
    expect([pressOnSend(), document.activeElement === box()]).toEqual([true, true])
    act(() => thumbnails()[0].focus())
    expect([pressOnSend(), document.activeElement === box()]).toEqual([true, true])
    expect(posted).not.toHaveBeenCalled()
  })

  it('where it stands dead because the server takes no pictures leaves the cursor in the box as well, and says the line once', async () => {
    showComposer()
    await pasted()
    type('Build this')
    act(() => agent.store.setState({ takesPictures: false }))
    act(() => xs()[0].focus())
    const before = agent.store.getState().announcement.n
    expect([pressOnSend(), document.activeElement === box(), agent.store.getState().announcement.n - before]).toEqual([true, true, 1])
  })

  it('where it is live is the button\'s own: the row prevents nothing', () => {
    showComposer()
    type('Build this')
    expect([send().disabled, pressOnSend()]).toEqual([false, false])
  })
})

describe('Esc on a picture\'s button', () => {
  /** Esc pressed with the keyboard on a button; answers whether the button took the key for itself, and whether it still holds the keyboard. */
  function escOn(button: HTMLElement): { taken: boolean; holds: boolean } {
    installFocusPolicy()
    act(() => button.focus())
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => void button.dispatchEvent(key))
    return { taken: key.defaultPrevented, holds: document.activeElement === button }
  }

  it('on a waiting picture\'s button gives the keyboard to the message box, where a paste made next is the chat\'s: it is no key of the app\'s there', async () => {
    showComposer()
    await pasted()
    expect(escOn(thumbnails()[0])).toEqual({ taken: true, holds: false })
    expect(document.activeElement).toBe(box())
  })

  it('on the x of a waiting picture gives the keyboard to the message box too, and the picture still waits', async () => {
    showComposer()
    await pasted()
    expect(escOn(xs()[0])).toEqual({ taken: true, holds: false })
    expect([document.activeElement === box(), thumbnails().length]).toEqual([true, 1])
  })

  it('on "Put away" gives the keyboard to the message box, and the sentence stays until it is pressed', async () => {
    showComposer()
    await pasted(box(), [])
    const sentence = said()
    expect(escOn(named('Put away')!)).toEqual({ taken: true, holds: false })
    expect([document.activeElement === box(), said()]).toEqual([true, sentence])
  })

  it('on the microphone, on Send and on a thing to ask gives the keyboard to the message box as well: from every button of the foot, where the kit alone would hand it to the page', () => {
    showComposer()
    type('Build this')
    for (const button of [host.querySelector<HTMLElement>('[data-voice-mic]')!, send(), asks()[0] as HTMLElement]) {
      expect(escOn(button), button.outerHTML.slice(0, 80)).toEqual({ taken: true, holds: false })
      expect(document.activeElement, button.outerHTML.slice(0, 80)).toBe(box())
    }
  })

  it('is the button\'s own key and no mark of the kit\'s: the kit would not give the keyboard back to a button the pointer pressed when its large view closes', async () => {
    showComposer()
    await pasted()
    expect(thumbnails()[0].matches('[data-k-control]')).toBe(false)
  })

  it('only leaves the button of a message\'s picture', () => {
    const chat = beginTurn(emptyChat('c1', 'checkout'), 'Build this', 500, 'Claude Code', null, null, [{ type: 'image/jpeg', bytes: 10, data: JPEG }])
    act(() => root.render(<Conversation chat={chat} />))
    expect(escOn(host.querySelector<HTMLElement>('button.agent__said-picture')!)).toEqual({ taken: true, holds: false })
  })
})

describe('a key pressed with the keyboard on a button of the chat\'s foot', () => {
  it('that types a character lays it in the message box where its cursor stood, and the keyboard with it, from a waiting picture, its x, "Put away", the microphone, Send and a thing to ask: it is no key of the app\'s there', async () => {
    showComposer()
    await pasted()
    // A fourth picture is refused: its sentence and "Put away" stand.
    await pasted(box(), [SHOT, SHOT, SHOT])
    type('Build ')
    const buttons = [thumbnails()[0], xs()[1], named('Put away')!, host.querySelector<HTMLElement>('[data-voice-mic]')!, send(), asks()[0] as HTMLElement]
    const typed = ['a', 'G', ':', '7', 'é', 'l']
    buttons.forEach((button, at) => {
      expect(keyOn(button, typed[at]), button.outerHTML.slice(0, 80)).toEqual(TAKEN)
      expect([box().value, document.activeElement === box()]).toEqual([`Build ${typed.slice(0, at + 1).join('')}`, true])
    })
  })

  it('that types none is left as it was: Space and Return press the button, Tab and an arrow walk, a chord is the app\'s, and a word an input method puts together is its own', async () => {
    showComposer()
    await pasted()
    type('Build ')
    const keys: Array<[string, KeyboardEventInit]> = [[' ', {}], ['Enter', {}], ['Tab', {}], ['ArrowLeft', {}], ['Backspace', {}], ['F2', {}], ['a', { metaKey: true }], ['a', { ctrlKey: true }], ['a', { altKey: true }], ['a', { isComposing: true }]]
    // Whether such a key goes on to the app is the button's own rule (the kit keeps Space and Return): the foot takes none.
    for (const [key, held] of keys) expect(keyOn(send(), key, held).taken, `${key} ${JSON.stringify(held)}`).toBe(false)
    expect([box().value, document.activeElement === send()]).toEqual(['Build ', true])
  })

  it('in the message box a character is the browser\'s to type: the foot takes no key there', () => {
    showComposer()
    expect(keyOn(box(), 'a')).toEqual(LEFT)
  })
})

describe('a key pressed with the keyboard on a button of the chat\'s panel above its foot', () => {
  /** A chat whose one message went with a picture and was answered: its square and "Copy" are buttons of the conversation. */
  const answered = (): Chat => {
    const back = chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: 'Claude Code', running: null, turns: [{ turn: '1', message: 'Build this', parts: [{ type: 'text', text: 'Done.' }], error: null, done: true, ok: true, stopped: false, pictures: [{ type: 'image/jpeg', bytes: 10 }] }] }, 'checkout', 0)
    // This tab still holds the picture's bytes, so its square is a button at once.
    return { ...back, turns: back.turns.map((turn) => ({ ...turn, pictures: turn.pictures?.map((card) => ({ ...card, data: JPEG })) })) }
  }
  /** The conversation over the composer, in the panel's root, as the panel shows a chat that has begun. */
  function showChat(withBox = true): void {
    act(() =>
      root.render(
        <ChatRoot state="chat">
          <Conversation chat={answered()} />
          {withBox && <Composer diagram="checkout" working={false} blocked={null} />}
        </ChatRoot>,
      ),
    )
  }
  const square = () => host.querySelector<HTMLElement>('button.agent__said-picture')!
  const copy = () => host.querySelector<HTMLElement>('[data-agent-copy]')!

  it('that types a character lays it in the message box where its cursor stood, and the keyboard with it, from a sent picture\'s square and from "Copy": it is no key of the app\'s there', () => {
    showChat()
    type('Build ')
    expect(keyOn(square(), 'l')).toEqual(TAKEN)
    expect([box().value, document.activeElement === box()]).toEqual(['Build l', true])
    expect(keyOn(copy(), 'O')).toEqual(TAKEN)
    expect([box().value, document.activeElement === box()]).toEqual(['Build lO', true])
  })

  it('that types none is left as it was: Space and Return press the button, Esc leaves it, Tab and an arrow walk, a chord is the app\'s', () => {
    showChat()
    type('Build ')
    const keys: Array<[string, KeyboardEventInit]> = [[' ', {}], ['Enter', {}], ['Escape', { shiftKey: true }], ['Tab', {}], ['ArrowLeft', {}], ['Backspace', {}], ['a', { metaKey: true }], ['a', { ctrlKey: true }], ['a', { altKey: true }], ['a', { isComposing: true }]]
    for (const [key, held] of keys) expect(keyOn(copy(), key, held).taken, `${key} ${JSON.stringify(held)}`).toBe(false)
    expect([box().value, document.activeElement === copy()]).toEqual(['Build ', true])
  })

  it('where the panel shows no message box and none follows, a character is dropped: it is no key of the app\'s there either', () => {
    showChat(false)
    expect(keyOn(copy(), 'l')).toEqual(TAKEN)
  })
})

describe('a paste with the keyboard on a button of the chat\'s panel above its foot', () => {
  /** An answered chat over the composer in the panel's root, with a field and a select of the chat's head standing in it. */
  function showChat(): void {
    const answered = chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: 'Claude Code', running: null, turns: [{ turn: '1', message: 'Build this', parts: [{ type: 'text', text: 'Done.' }], error: null, done: true, ok: true, stopped: false }] }, 'checkout', 0)
    act(() =>
      root.render(
        <ChatRoot state="chat">
          <input aria-label="Start folder" />
          <button type="button" role="combobox" aria-label="Agent" />
          <Conversation chat={answered} />
          <Composer diagram="checkout" working={false} blocked={null} />
        </ChatRoot>,
      ),
    )
  }
  const copy = () => host.querySelector<HTMLElement>('[data-agent-copy]')!

  it('of words lays them in the message box where its cursor stood and gives it the keyboard, and of a picture lays it above the box: the drawing is left neither', async () => {
    showChat()
    type('Build ')
    act(() => copy().focus())
    expect(await pasted(copy(), [], 'a gate')).toBe(true)
    expect([box().value, document.activeElement === box()]).toEqual(['Build a gate', true])
    act(() => copy().focus())
    expect(await pasted(copy())).toBe(true)
    expect(thumbnails()).toHaveLength(1)
  })

  it('in a field of the panel that is not the message box, and on a select, is left to them: nothing is prevented, nothing waits and the box holds what it held', async () => {
    showChat()
    type('Build ')
    for (const theirs of [host.querySelector<HTMLElement>('input[aria-label="Start folder"]')!, host.querySelector<HTMLElement>('[role="combobox"]')!]) {
      expect(await pasted(theirs, [], 'a gate'), theirs.outerHTML).toBe(false)
      expect(await pasted(theirs), theirs.outerHTML).toBe(false)
    }
    expect([box().value, thumbnails().length, strip()]).toEqual(['Build ', 0, null])
  })
})

describe('a key pressed while the large view of a waiting picture stands open', () => {
  /** The composer in the panel's root beside the page's one large viewer, as the app holds them; a picture waits and the box holds a word. */
  async function showWithTheViewer(): Promise<void> {
    act(() =>
      root.render(
        <>
          <ChatRoot state="chat">
            <Composer diagram="checkout" working={false} blocked={null} />
          </ChatRoot>
          <ExplainViewer />
        </>,
      ),
    )
    await pasted()
    type('Build ')
  }
  const close = () => document.querySelector<HTMLElement>('.explain-viewer__close')!
  const open = () => useShownLarge.getState().shown !== null

  it('that types a character closes the view and is the message\'s: it is laid in the box where its cursor stood, the keyboard with it, and the app hears nothing of it', async () => {
    await showWithTheViewer()
    await press(thumbnails()[0])
    expect([open(), document.activeElement === close()]).toEqual([true, true])
    expect(keyOn(close(), 'a')).toEqual(TAKEN)
    expect([open(), box().value, document.activeElement === box()]).toEqual([false, 'Build a', true])
  })

  it('that types none is the view\'s as it was: Space and Return are "Close"\'s, an arrow steps, a chord is no letter', async () => {
    await showWithTheViewer()
    await press(thumbnails()[0])
    for (const [key, held] of [[' ', {}], ['Enter', {}], ['ArrowRight', {}], ['Tab', {}], ['a', { metaKey: true }], ['a', { isComposing: true }]] as Array<[string, KeyboardEventInit]>) {
      act(() => void close().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held })))
      expect([open(), box().value], `${key} ${JSON.stringify(held)}`).toEqual([true, 'Build '])
    }
  })

  it('while the view shows other pictures than the waiting ones a letter is left where it was: the view stays and the box holds what it held', async () => {
    await showWithTheViewer()
    act(() => showLarge([{ src: JPEG, alt: PICTURE_OF_MESSAGE }]))
    act(() => void close().dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })))
    expect([open(), box().value]).toEqual([true, 'Build '])
  })
})

describe('a press of the pointer on a control of the chat\'s panel', () => {
  /** An answered chat over the composer in the panel's root, with a select of the chat's head standing in it. */
  function showChat(): void {
    const answered = chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: 'Claude Code', running: null, turns: [{ turn: '1', message: 'Build this', parts: [{ type: 'text', text: 'Done.' }], error: null, done: true, ok: true, stopped: false }] }, 'checkout', 0)
    act(() =>
      root.render(
        <ChatRoot state="chat">
          <button type="button" role="combobox" aria-haspopup="listbox" aria-label="Agent" data-k-control="" />
          <Conversation chat={answered} />
          <Composer diagram="checkout" working={false} blocked={null} />
        </ChatRoot>,
      ),
    )
  }
  /** A press as a browser makes it: the pointer goes down, the button takes the keyboard, the click comes; `byKey`: the click of Space or Return, which counts no press. */
  function pressOn(button: HTMLElement, byKey = false): void {
    act(() => {
      if (!byKey) button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
      button.focus()
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: byKey ? 0 : 1 }))
    })
  }
  const copy = () => host.querySelector<HTMLElement>('[data-agent-copy]')!
  const microphone = () => host.querySelector<HTMLElement>('[data-voice-mic]')!
  const select = () => host.querySelector<HTMLElement>('[role="combobox"]')!

  it('made while the keyboard was in the chat hands it to the message box, where the kit would let it fall to the page: on the microphone and on "Copy", from the box and from a button', async () => {
    showChat()
    await pasted()
    for (const [from, button] of [[box(), microphone()], [box(), copy()], [thumbnails()[0], copy()]] as const) {
      act(() => from.focus())
      pressOn(button)
      expect(document.activeElement, button.outerHTML.slice(0, 80)).toBe(box())
    }
  })

  it('made at a wait, where no box stands yet, hands it to the wait: what is typed next is kept for the box', () => {
    act(() =>
      root.render(
        <ChatRoot state="chat">
          <button type="button" aria-label="History" data-k-control="" />
          <Waiting>Bringing back this diagram's chat</Waiting>
        </ChatRoot>,
      ),
    )
    const wait = host.querySelector<HTMLElement>('[data-agent-wait]')!
    act(() => wait.focus())
    pressOn(host.querySelector<HTMLElement>('button')!)
    expect(document.activeElement).toBe(wait)
  })

  it('made while the keyboard was on the drawing hands nothing to the box: the kit lets go of the button as it does everywhere', () => {
    showChat()
    act(() => (document.activeElement as HTMLElement).blur())
    pressOn(copy())
    expect(document.activeElement).not.toBe(box())
  })

  it('on a select, whose open list is worked from it, on a picture\'s button, which the kit does not let go, and on a message, whose words a press may be selecting, takes the keyboard from none of them; nor does a key that presses a button', async () => {
    showChat()
    await pasted()
    const message = host.querySelector<HTMLElement>('[data-agent-turn] [data-k-control][tabindex]')!
    for (const [button, byKey] of [[select(), false], [thumbnails()[0], false], [message, false], [copy(), true]] as const) {
      act(() => box().focus())
      pressOn(button, byKey)
      expect(document.activeElement, button.outerHTML.slice(0, 80)).toBe(button)
    }
  })
})

describe('a message that comes back to the box in front of what a person typed since', () => {
  it.each([
    ['at the end of their words', 12, 12],
    ['in the middle of their words', 4, 4],
    ['with several letters selected', 4, 7],
  ])('leaves the caret %s, moved on by the length of what came in front', async (_where, start, end) => {
    let refuse: (why: Error) => void = () => undefined
    posted.mockImplementation(() => new Promise((_taken, refused) => (refuse = refused)))
    showComposer()
    type('Draw the shop')
    await act(async () => void box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    type('and the plan')
    box().setSelectionRange(start, end)
    // The server did not take the message: the agent still works on an earlier one.
    await act(async () => refuse(new AgentApiError('busy', 'The agent is still working on the last message in this chat.', 409)))
    const front = 'Draw the shop\n'.length
    expect([box().value, box().selectionStart, box().selectionEnd]).toEqual(['Draw the shop\nand the plan', start + front, end + front])
  })
})
