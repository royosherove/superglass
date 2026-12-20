// @vitest-environment jsdom
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { jpegHead } from '../../art/testing/madePhotos'
import { encode } from '../../commands/images'
import { agentApi } from '../../remote/agent'
import { useUI } from '../../store/uiStore'
import { useShownLarge } from '../explain/shownLarge'
import { PICTURE_TROUBLE, showLarger } from '../explain/words'
import { agent } from './agent'
import { folderInUse } from './store'
import { beginTurn, chatFromRecord, emptyChat, turnAccepted } from './chat'
import type { Chat } from './chat'
import { Conversation } from './Conversation'
import { keptPictures } from './keptPictures'
import { Suggestions } from './States'
import { picturesLoadAs } from './testing/loadedPictures'
import { sendWay } from '../voice/sendWay'
import { voice } from '../voice/voice'
import { LISTENING_HINT } from '../voice/words'
import { eachCaseOnAPageOfItsOwn, arrived, asks, beingRead, box, composer, GEMINI, hint, host, JPEG, named, paste, pasted, posted, press, pressReturn, root, said, send, SHOT, showComposer, strip, thumbnails, type, xs } from './testing/picturesPage'
import { asFileNotPicture, NO_FILES_HERE, NO_PICTURES_HERE, NOTHING_TO_PASTE, PICTURE_OF_MESSAGE, PICTURE_TO_SEND, PICTURES_WAIT, pasteToAskAgain, picturesGone, picturesNotShown, readingPictures, removePicture, sayWhatToDo, sentLargeName, sentName, takeOffToSend, tooManyPictures, waitingName, USE_ITS_PATH, useItsPathOf } from './words'

/**
 * A picture pasted into the chat, in a DOM without layout: what stands above the message box and when, who hears
 * a paste, where the keyboard is after a press, what a message shows of its pictures. The door is stood in for
 * (no canvas here): that it lays a see-through picture on white, and every px, is seen in a browser.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn() }))

eachCaseOnAPageOfItsOwn()

describe('a paste in the chat\'s foot', () => {
  it('that carries a picture into the box is prevented, and the picture stands above the box as a thumbnail with its x', async () => {
    showComposer()
    expect(await pasted()).toBe(true)
    expect(composer().firstElementChild).toBe(strip())
    expect(strip()?.querySelector('ul')?.getAttribute('aria-label')).toBe(PICTURES_WAIT)
    expect(thumbnails().map((button) => [button.getAttribute('aria-label'), button.querySelector('img')?.getAttribute('src')])).toEqual([[showLarger(waitingName(1, 1)), JPEG]])
    expect(xs().map((button) => button.getAttribute('aria-label'))).toEqual([removePicture(1)])
    expect(box().value).toBe('')
    expect(vi.mocked(encode)).toHaveBeenCalledWith(SHOT, false, 2576, true)
  })

  it('of words is not prevented, and nothing stands above the box', async () => {
    showComposer()
    expect(await pasted(box(), [], 'Add a cache in front of the database')).toBe(false)
    expect(strip()).toBeNull()
  })

  it('with no picture and no trouble the composer holds the children it held, by class, in order', () => {
    showComposer()
    expect([...composer().children].map((child) => child.className.split(' ')[0])).toEqual(['k-textarea', 'agent__composer-row', 'agent__asks'])
  })

  it('dispatched on the x of a waiting picture adds a second: the composer hears it', async () => {
    showComposer()
    await pasted()
    expect(await pasted(xs()[0])).toBe(true)
    expect(thumbnails().map((button) => button.getAttribute('aria-label'))).toEqual([showLarger(waitingName(1, 2)), showLarger(waitingName(2, 2))])
  })

  it('of words with the keyboard on a waiting picture, on its x or on "Put away" lays them in the message box and gives it the keyboard: the drawing is left none', async () => {
    showComposer()
    await pasted()
    type('Build ')
    expect(paste(thumbnails()[0], [], 'a gate')).toBe(true)
    expect([box().value, document.activeElement === box()]).toEqual(['Build a gate', true])
    expect(paste(xs()[0], [], ' after')).toBe(true)
    expect([box().value, document.activeElement === box()]).toEqual(['Build a gate after', true])
    // A fourth picture is refused: its sentence and "Put away" stand.
    await pasted(box(), [SHOT, SHOT, SHOT])
    expect(paste(named('Put away')!, [], ' the builder')).toBe(true)
    expect([box().value, document.activeElement === box(), thumbnails().length]).toEqual(['Build a gate after the builder', true, 3])
  })

  it('of words with the keyboard on the microphone, on Send or on a thing to ask lays them in the message box as well: every button of the foot, and the drawing is left none', async () => {
    showComposer()
    type('Build ')
    expect(paste(host.querySelector('[data-voice-mic]')!, [], 'a gate')).toBe(true)
    expect([box().value, document.activeElement === box()]).toEqual(['Build a gate', true])
    expect(paste(send(), [], ' after')).toBe(true)
    expect([box().value, document.activeElement === box()]).toEqual(['Build a gate after', true])
    expect(paste(asks()[0], [], ' the builder')).toBe(true)
    expect([box().value, document.activeElement === box(), strip()]).toEqual(['Build a gate after the builder', true, null])
  })

  it('of a picture alone with the keyboard on Send, on the microphone or on a thing to ask gives the keyboard to the message box, as pasted words do: Send stands dead while the picture is read, and a button that goes dead would hand the keyboard to the page', async () => {
    showComposer()
    type('Build this')
    for (const [at, button] of [send(), host.querySelector<HTMLElement>('[data-voice-mic]')!, asks()[0] as HTMLElement].entries()) {
      act(() => button.focus())
      expect(await pasted(button), button.outerHTML.slice(0, 80)).toBe(true)
      expect([thumbnails().length, document.activeElement === box()], button.outerHTML.slice(0, 80)).toEqual([at + 1, true])
    }
    expect(box().value).toBe('Build this')
  })

  it('with words of the person\'s own beside the picture is left to the browser in the box; on a button it is prevented, the picture is attached and the words are laid in the box', async () => {
    showComposer()
    expect(await pasted(box(), [SHOT], 'Review\nMerge')).toBe(false)
    expect([thumbnails().length, box().value]).toEqual([1, ''])
    expect(await pasted(xs()[0], [SHOT], 'Review\nMerge')).toBe(true)
    expect([thumbnails().length, box().value, document.activeElement === box()]).toEqual([2, 'Review\nMerge', true])
    // An address alone beside a picture is the picture's own, on a button as in the box: it is not typed.
    expect(await pasted(xs()[0], [SHOT], 'https://example.com/arch.png')).toBe(true)
    expect([thumbnails().length, box().value]).toEqual([3, 'Review\nMerge'])
  })

  it('that carries nothing says so, and one of a file that is no picture says that it could not be read', async () => {
    showComposer()
    expect(await pasted(box(), [])).toBe(false)
    expect(said()).toBe(NOTHING_TO_PASTE)
    expect(await pasted(box(), [new File(['%PDF'], 'plan.pdf', { type: 'application/pdf' })], 'plan.pdf')).toBe(true)
    expect(said()).toBe(PICTURE_TROUBLE.unreadable)
    expect(thumbnails()).toHaveLength(0)
  })
})

describe('the pictures that wait above the box', () => {
  it('the x takes its picture off, and the box holds the keyboard', async () => {
    showComposer()
    await pasted()
    await pasted()
    press(xs()[0])
    expect(thumbnails().map((button) => button.getAttribute('aria-label'))).toEqual([showLarger(waitingName(1, 1))])
    expect(document.activeElement).toBe(box())
    press(xs()[0])
    expect(strip()).toBeNull()
    expect(document.activeElement).toBe(box())
  })

  it('"Put away", pressed with no key held, leaves the box holding the keyboard', async () => {
    showComposer()
    await pasted(box(), [])
    press(named('Put away'))
    expect(strip()).toBeNull()
    expect(document.activeElement).toBe(box())
  })

  it('while a picture is read a grey square stands, Send is disabled and the hint says so', async () => {
    let done: () => void = () => undefined
    vi.mocked(encode).mockImplementation(
      () =>
        new Promise((resolve) => {
          done = () => resolve({ dataUrl: JPEG, natural: { width: 640, height: 400 } })
        }),
    )
    showComposer()
    type('Build this')
    expect(send().disabled).toBe(false)
    await pasted()
    expect([beingRead(), thumbnails().length, send().disabled, hint()]).toEqual([1, 0, true, readingPictures(1)])
    done()
    await arrived()
    expect([beingRead(), thumbnails().length, send().disabled, hint()]).toEqual([0, 1, false, 'Enter sends. Shift+Enter makes a new line.'])
  })

  it('with a picture and no words Send is disabled, the hint says what is wanted, and Return posts nothing', async () => {
    showComposer()
    await pasted()
    expect([send().disabled, hint()]).toEqual([true, sayWhatToDo(1)])
    await pressReturn()
    expect(posted).not.toHaveBeenCalled()
    await pasted()
    expect(hint()).toBe(sayWhatToDo(2))
  })

  // No page is laid out here: that a pasted picture moves nothing of the foot is seen in the browser (e2e/agent-pictures.spec.ts).
  it('the line under the box keeps the room of its usual sentence while a picture waits, and what it then says is the shorter', async () => {
    const usual = 'Enter sends. Shift+Enter makes a new line.'
    const room = () => host.querySelector('#agent-composer-hint')!.parentElement!
    showComposer()
    expect([hint(), room().dataset.usual]).toEqual([usual, usual])
    await pasted()
    expect([hint(), room().dataset.usual]).toEqual([sayWhatToDo(1), usual])
    for (const count of [1, 3]) expect(sayWhatToDo(count).length).toBeLessThan(usual.length)
  })

  it('with a word the hint is what it was, and Return posts the words and the pictures', async () => {
    showComposer()
    await pasted()
    type('Build this architecture')
    expect([send().disabled, hint()]).toEqual([false, 'Enter sends. Shift+Enter makes a new line.'])
    await pressReturn()
    expect(posted.mock.calls.map(([, request]) => [request.message, request.pictures])).toEqual([['Build this architecture', [JPEG]]])
    expect(strip()).toBeNull()
  })

  it('a trouble stays through typing, and goes at "Put away", at the next picture that comes in and at a send', async () => {
    showComposer()
    await pasted(box(), [])
    type('Build this')
    expect(said()).toBe(NOTHING_TO_PASTE)
    press(named('Put away'))
    expect(said()).toBeNull()
    await pasted(box(), [])
    await pasted()
    expect([said(), thumbnails().length]).toEqual([null, 1])
    await pasted(box(), [])
    expect(said()).toBe(NOTHING_TO_PASTE)
    await pressReturn()
    expect(said()).toBeNull()
  })

  it('one sentence at the most stands under them: the agent\'s own while a picture waits, and the trouble alone while one stands', async () => {
    act(() => agent.store.setState({ harnessChoice: 'gemini' }))
    showComposer()
    expect(strip()).toBeNull()
    await pasted()
    expect(said()).toBe(GEMINI.pictureNote)
    await pasted()
    await pasted()
    await pasted()
    expect(host.querySelectorAll('.agent__pictures-said')).toHaveLength(1)
    expect(said()).toBe(tooManyPictures(1))
    press(named('Put away'))
    expect(said()).toBe(GEMINI.pictureNote)
    for (const x of [2, 1, 0]) press(xs()[x])
    expect(strip()).toBeNull()
    // An agent whose calls the chat sees says none.
    act(() => agent.store.setState({ harnessChoice: 'claude' }))
    await pasted()
    expect(said()).toBeNull()
  })

  it('the things to ask stay: the same nodes before a paste, while a picture waits and after it is taken off', async () => {
    showComposer()
    const before = asks()
    expect(before.length).toBeGreaterThan(0)
    await pasted()
    expect(asks()).toEqual(before)
    press(xs()[0])
    expect(asks()).toEqual(before)
  })

  it('a press on a thumbnail shows the waiting pictures large, from that one, under a name that says no count', async () => {
    showComposer()
    await pasted()
    await pasted()
    expect(thumbnails()[1].getAttribute('aria-label')).toBe(showLarger(waitingName(2, 2)))
    press(thumbnails()[1])
    expect(useShownLarge.getState().shown).toEqual({ pictures: [{ src: JPEG, alt: PICTURE_TO_SEND }, { src: JPEG, alt: PICTURE_TO_SEND }], at: 1 })
  })
})

describe('a waiting picture that came from a file', () => {
  /** A name with a mark that no person sees: it turns the letters after it around. */
  const TURNED = `photo${String.fromCodePoint(0x202e)}gnp.exe`
  const fromFile = async (name: string): Promise<void> => {
    await act(async () => agent.addPictures([SHOT], [{ name, size: 3, modified: 1 }]))
    await arrived()
  }
  const nodes = (li: Element | undefined): string[] => [...(li?.children ?? [])].map((node) => `${node.tagName} ${node.getAttribute('aria-label')}`)

  it('has "Use its path" between its thumbnail and its x, named by its file; a pasted picture beside it holds the two nodes it held', async () => {
    showComposer()
    await pasted()
    await fromFile('photo.png')
    const [first, second] = [...strip()!.querySelectorAll('li')]
    expect(nodes(first)).toEqual([`BUTTON ${showLarger(waitingName(1, 2))}`, `BUTTON ${removePicture(1)}`])
    expect(nodes(second)).toEqual([`BUTTON ${showLarger(waitingName(2, 2))}`, `BUTTON ${useItsPathOf('photo.png')}`, `BUTTON ${removePicture(2)}`])
    expect([named(USE_ITS_PATH)?.textContent, useItsPathOf('photo.png'), asFileNotPicture('photo.png', true)]).toEqual([USE_ITS_PATH, `${USE_ITS_PATH} "photo.png"`, 'Send "photo.png" as a file, not as a picture: the agent opens the file itself.'])
  })

  it('where the chat has no folder its tip says that the folder is chosen and that the agent then works in it, in 120 letters at the most; with a folder the tip says nothing of one', async () => {
    showComposer()
    await fromFile('photo.png')
    const tipSays = async (words: string): Promise<void> => {
      await act(async () => named(USE_ITS_PATH)?.focus())
      await vi.waitFor(() => expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(words))
      await act(async () => named(USE_ITS_PATH)?.blur())
    }
    const none = 'Send "photo.png" as a file, not as a picture: the agent opens it in the folder you choose and then works in that folder.'
    expect([asFileNotPicture('photo.png', false), none.length <= 120]).toEqual([none, true])
    await tipSays(none)
    await act(async () => {
      agent.store.setState({ takesFolders: true })
      agent.chooseFolder('/Users/you/code/shop')
    })
    expect(folderInUse(agent.store.getState(), agent.chatKey()!)).toBe('/Users/you/code/shop')
    await tipSays(asFileNotPicture('photo.png', true))
  })

  it('says the name of its file with every mark that no person sees written out, to a screen reader and to a resting pointer', async () => {
    showComposer()
    await fromFile(TURNED)
    const name = named(USE_ITS_PATH)?.getAttribute('aria-label') ?? ''
    for (const words of [name, asFileNotPicture(TURNED, true), asFileNotPicture(TURNED, false)]) {
      expect(words).not.toContain(String.fromCodePoint(0x202e))
      expect(words).toContain('\\u202e')
    }
    expect(name.startsWith(USE_ITS_PATH)).toBe(true)
  })

  it('the press is the road of files: in a chat that takes no files the app says why and the picture stays; Esc on the button gives the keyboard to the message box', async () => {
    showComposer()
    await fromFile('photo.png')
    await act(async () => named(USE_ITS_PATH)?.click())
    expect([useUI.getState().toasts.map((toast) => toast.message), thumbnails().length]).toEqual([[NO_FILES_HERE], 1])
    named(USE_ITS_PATH)?.focus()
    act(() => void named(USE_ITS_PATH)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(box())
  })
})

describe('pictures that wait for a server that takes none', () => {
  /** What the line under the box reads while one picture waits there: why it cannot go, and the way out that is the person's own. */
  const REFUSED = `${NO_PICTURES_HERE} ${takeOffToSend(1)}`

  it('are not sent: Send is off and the hint says why, so that nothing says of the message that it was sent', async () => {
    showComposer()
    await pasted()
    type('Build this')
    // The server behind the page was started again as an older one: it says no word of pictures any more.
    act(() => agent.store.setState({ takesPictures: false }))
    expect([send().disabled, hint()]).toEqual([true, REFUSED])
    await pressReturn()
    expect(posted).not.toHaveBeenCalled()
  })

  it('Return, and a press where Send stands dead, say the line under the box to a screen reader, and the line wears a refusal\'s tone while it says that sentence', async () => {
    showComposer()
    await pasted()
    type('Build this')
    const line = () => host.querySelector('#agent-composer-hint')!
    const heard = () => agent.store.getState().announcement
    expect(line().hasAttribute('data-agent-refused')).toBe(false)
    act(() => agent.store.setState({ takesPictures: false }))
    expect([line().textContent, line().hasAttribute('data-agent-refused')]).toEqual([REFUSED, true])
    const before = heard().n
    await pressReturn()
    expect([heard().n - before, heard().text]).toEqual([1, REFUSED])
    // A dead button takes no click; the press itself reaches the row it stands in.
    act(() => void send().dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect([heard().n - before, heard().text, posted.mock.calls.length]).toEqual([2, REFUSED, 0])
    // With the picture taken off, the line is the usual one in its usual tone, and a press on the row says nothing.
    press(xs()[0])
    act(() => void send().dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect([line().hasAttribute('data-agent-refused'), heard().text === REFUSED]).toEqual([false, false])
  })

  it('with the microphone on the line under the box still says why, and the voice is handed the same words: a typed Return is not refused without a word', async () => {
    const hands = vi.spyOn(voice, 'composer')
    showComposer()
    await pasted()
    type('Build this')
    act(() => agent.store.setState({ takesPictures: false }))
    act(() => voice.store.setState({ mic: 'on' }))
    expect([hint(), hands.mock.lastCall?.[0]?.whyNot]).toEqual([REFUSED, REFUSED])
    await pressReturn()
    expect(posted).not.toHaveBeenCalled()
  })

  it('where the strip above the box says the refusal, the line under the box does not say it a second time: it says the way out alone, in its usual tone, and both again once the strip\'s is put away', async () => {
    showComposer()
    await pasted()
    type('Build this')
    act(() => agent.store.setState({ takesPictures: false }))
    const line = () => host.querySelector('#agent-composer-hint')!
    // A second picture is refused above the box, in that same sentence.
    await pasted()
    expect([said(), thumbnails().length]).toEqual([NO_PICTURES_HERE, 1])
    expect([line().textContent, line().hasAttribute('data-agent-refused')]).toEqual([takeOffToSend(1), false])
    // A press still says why and the way out to a screen reader, whatever stands above the box.
    const heard = () => agent.store.getState().announcement
    const before = heard().n
    await pressReturn()
    expect([heard().n - before, heard().text, posted.mock.calls.length]).toEqual([1, REFUSED, 0])
    press(named('Put away'))
    expect([said(), line().textContent, line().hasAttribute('data-agent-refused')]).toEqual([null, REFUSED, true])
  })

  it('where the strip says the refusal and the microphone is on, the voice is still handed why and the way out', async () => {
    const hands = vi.spyOn(voice, 'composer')
    showComposer()
    await pasted()
    type('Build this')
    act(() => agent.store.setState({ takesPictures: false }))
    await pasted()
    act(() => voice.store.setState({ mic: 'on' }))
    expect([hint(), hands.mock.lastCall?.[0]?.whyNot]).toEqual([takeOffToSend(1), REFUSED])
  })

  it('the line names the way out that is the person\'s own at the page, for as many pictures as wait: taken off, the words go', async () => {
    showComposer()
    await pasted()
    await pasted()
    type('Build this')
    act(() => agent.store.setState({ takesPictures: false }))
    expect(hint()).toBe(`${NO_PICTURES_HERE} ${takeOffToSend(2)}`)
    press(xs()[1])
    expect(hint()).toBe(REFUSED)
    press(xs()[0])
    expect([send().disabled, hint()]).toEqual([false, 'Enter sends. Shift+Enter makes a new line.'])
  })

  it.each([
    ['while the agent works', true, 0],
    ['while a picture is still read', false, 1],
  ])('with the microphone on the line keeps the listening hint %s: it gives way only to the sentence that the server takes no pictures', async (_when, working, reading) => {
    showComposer()
    await pasted()
    showComposer(working)
    act(() => agent.store.setState({ takesPictures: false, readingPictures: { checkout: reading } }))
    act(() => voice.store.setState({ mic: 'on' }))
    expect(hint()).toBe(LISTENING_HINT[sendWay.getState().way])
  })
})

describe('the pictures of a message in the conversation', () => {
  const squares = () => [...host.querySelectorAll<HTMLElement>('.agent__said-picture')]
  const shown = () => squares().map((square) => square.querySelector('img')?.getAttribute('src') ?? null)
  const showConversation = (chat: Chat) => act(() => root.render(<Conversation chat={chat} />))
  /** A chat whose one message this tab sent with two pictures, taken by the server. */
  const sent = (): Chat => {
    const chat = beginTurn(emptyChat('c1', 'checkout'), 'Build this', 500, 'Claude Code', null, null, [
      { type: 'image/jpeg', bytes: 10, data: JPEG },
      { type: 'image/jpeg', bytes: 10, data: `${JPEG}#2` },
    ])
    return turnAccepted(chat, chat.turns[0].key, '1')
  }
  /** A chat that came back from the server: its first message has two pictures, as cards. */
  const back = (): Chat =>
    chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: 'Claude Code', running: null, turns: [{ turn: '1', message: 'Build this', parts: [{ type: 'text', text: 'Done.' }], error: null, done: true, ok: true, stopped: false, pictures: [{ type: 'image/png', bytes: 3 }, { type: 'image/jpeg', bytes: 9 }] }] }, 'checkout', 0)

  beforeEach(() => {
    keptPictures.dropChat('c1')
    let made = 0
    URL.createObjectURL = vi.fn(() => `blob:made-${++made}`)
    URL.revokeObjectURL = vi.fn()
  })

  it('stand between the words for a screen reader and the bubble, a square a picture, each a button with its name; a press shows them large', () => {
    showConversation(sent())
    expect([...(host.querySelector('.agent__said')?.children ?? [])].map((child) => child.className)).toEqual(['agent__sr', 'agent__said-pictures', 'agent__said-text'])
    expect(squares().map((square) => [square.tagName, square.getAttribute('aria-label')])).toEqual([
      ['BUTTON', showLarger(sentName(1, 2))],
      ['BUTTON', showLarger(sentName(2, 2))],
    ])
    press(squares()[1])
    expect(useShownLarge.getState().shown).toEqual({ pictures: [{ src: JPEG, alt: PICTURE_OF_MESSAGE }, { src: `${JPEG}#2`, alt: PICTURE_OF_MESSAGE }], at: 1 })
  })

  it('a picture that is here and that the browser does not load stays an empty plate too, under a line of its own: it is not said to be gone', async () => {
    picturesLoadAs(null)
    vi.spyOn(agentApi, 'pictures').mockResolvedValue([{ n: 1, bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }, { n: 2, bytes: null }])
    showConversation(back())
    await arrived()
    expect(squares().map((square) => square.tagName)).toEqual(['SPAN', 'SPAN'])
    expect([...host.querySelectorAll('.agent__pictures-gone')].map((line) => line.textContent)).toEqual([picturesGone(1), picturesNotShown(1)])
  })

  it('a message without pictures holds the two children it held', () => {
    showConversation(beginTurn(emptyChat('c1', 'checkout'), 'Add a cache', 500))
    expect([...(host.querySelector('.agent__said')?.children ?? [])].map((child) => child.className)).toEqual(['agent__sr', 'agent__said-text'])
  })

  it('are stops for Tab only where their message is the conversation\'s one stop', async () => {
    const first = sent()
    const chat = beginTurn({ ...first, turns: first.turns.map((turn) => ({ ...turn, status: 'done' as const })) }, 'And this', 600, 'Claude Code', null, null, [{ type: 'image/jpeg', bytes: 10, data: JPEG }])
    vi.spyOn(agentApi, 'pictures').mockResolvedValue([{ n: 1, bytes: jpegHead(64, 64) }, { n: 2, bytes: jpegHead(64, 64) }])
    showConversation(chat)
    await arrived()
    // The answer of the last turn is the one stop: no picture of either message is one.
    expect(squares().map((square) => square.tabIndex)).toEqual([-1, -1, -1])
    act(() => host.querySelectorAll<HTMLElement>('.agent__said')[0].focus())
    expect(squares().map((square) => square.tabIndex)).toEqual([0, 0, -1])
  })

  it('a message whose pictures the page does not hold shows a square for each card before the server answered, then the pictures; one that is gone stays an empty plate and is said', async () => {
    let answer: (kept: Array<{ n: number; bytes: Uint8Array | null }>) => void = () => undefined
    const asked = vi.spyOn(agentApi, 'pictures').mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    showConversation(back())
    expect(squares().map((square) => square.tagName)).toEqual(['SPAN', 'SPAN'])
    expect(shown()).toEqual([null, null])
    expect(host.querySelector('.agent__pictures-gone')).toBeNull()
    expect(asked.mock.calls).toEqual([['c1', '1']])

    answer([{ n: 1, bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }, { n: 2, bytes: null }])
    await arrived()
    expect(shown()).toEqual(['blob:made-1', null])
    expect(squares().map((square) => [square.tagName, square.getAttribute('aria-label')])).toEqual([
      ['BUTTON', showLarger(sentName(1, 2))],
      ['SPAN', null],
    ])
    expect(host.querySelector('.agent__pictures-gone')?.textContent).toBe(picturesGone(1))
    press(squares()[0])
    // Its message has two pictures and one of them is gone: the large view names the one it shows by its place in the message.
    expect(useShownLarge.getState().shown).toEqual({ pictures: [{ src: 'blob:made-1', alt: sentLargeName(1, 2) }], at: 0 })
    // Asked once for a message, however often it is drawn.
    showConversation({ ...back() })
    await arrived()
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('where not every picture of a message is shown, the large view names each by its own place in the message, as its square does: its own count is of those it shows', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    vi.spyOn(agentApi, 'pictures').mockResolvedValue([{ n: 1, bytes: png }, { n: 2, bytes: null }, { n: 3, bytes: png }])
    const card = { type: 'image/png', bytes: 8 } as const
    showConversation(chatFromRecord({ chatId: 'c1', diagram: 'checkout', harness: 'Claude Code', running: null, turns: [{ turn: '1', message: 'Build this', parts: [{ type: 'text', text: 'Done.' }], error: null, done: true, ok: true, stopped: false, pictures: [card, card, card] }] }, 'checkout', 0))
    await arrived()
    expect(squares().map((square) => square.getAttribute('aria-label'))).toEqual([showLarger(sentName(1, 3)), null, showLarger(sentName(3, 3))])
    press(squares()[2])
    expect(useShownLarge.getState().shown).toEqual({ pictures: [{ src: 'blob:made-1', alt: sentLargeName(1, 3) }, { src: 'blob:made-2', alt: sentLargeName(3, 3) }], at: 1 })
  })

  it('under the last message, where "Ask again" would stand and the page holds no bytes of its pictures, a line says to paste them again', () => {
    vi.spyOn(agentApi, 'pictures').mockResolvedValue(null)
    const stopped = (chat: Chat): Chat => ({ ...chat, turns: chat.turns.map((turn) => ({ ...turn, status: 'stopped' as const })) })
    showConversation(stopped(back()))
    expect(host.querySelector('.agent__pictures-again')?.textContent).toBe(pasteToAskAgain(2))
    expect(named('Ask again')).toBeUndefined()
    // The message this tab sent holds its pictures: the button stands as it stood.
    showConversation(stopped(sent()))
    expect(named('Ask again')).toBeDefined()
    expect(host.querySelector('.agent__pictures-again')).toBeNull()
    // A message that ended well has neither, as it had no button.
    showConversation(back())
    expect([named('Ask again'), host.querySelector('.agent__pictures-again')]).toEqual([undefined, null])
  })
})

describe('the empty chat', () => {
  const hintOf = () => host.querySelector('.agent__start-hint')?.textContent?.replace(/\s+/g, ' ').trim()
  const TODAY = 'The agent sees the diagram, what you have selected and what you change as you go, and you can keep working while it does.'

  it('says the same where the server takes pictures and where it does not: no sentence more stands in it', () => {
    act(() => root.render(<Suggestions />))
    for (const takesPictures of [true, false]) {
      act(() => agent.store.setState({ takesPictures, takesFolders: false }))
      expect(hintOf()).toBe(TODAY)
      act(() => agent.store.setState({ takesFolders: true }))
      expect(hintOf()).toBe(`${TODAY} It reads a folder you name.`)
    }
  })
})
