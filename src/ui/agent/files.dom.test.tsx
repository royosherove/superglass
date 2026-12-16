// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentApiError } from '../../remote/agent'
import { agent, useAgent } from './agent'
import { applyEvent, beginTurn, chatForgotten, emptyChat, turnAccepted, turnRefused } from './chat'
import type { Chat, TurnPicture } from './chat'
import { Conversation } from './Conversation'
import { arrived, box, composer, eachCaseOnAPageOfItsOwn, hint, host, JPEG, posted, press, pressReturn, root, showComposer, type } from './testing/picturesPage'
import { CHAT_WORKS_THERE, chooseFolderOf, chooseTheirFolder, ESC_STOPS_LOOKING, FILES_WAIT, folderFirstOrOff, LOOKING_FOR_FILES, notInFolder, pasteToAskAgain, removeFile, STOP_LOOKING, tooManyFiles, WAITS_FOR_FOLDER } from './words'

/** The files that wait above the message box (./FilesAbove.tsx), in the page: the chips, their x, the one sentence, and Enter. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../commands/images', async (original) => ({ ...(await original<typeof import('../../commands/images')>()), encode: vi.fn() }))

eachCaseOnAPageOfItsOwn()

const FOLDER = '/Users/you/code/shop'
const PAGE = `${FOLDER}/site/index.html`
const PHOTO = `${FOLDER}/photo.png`
const strip = () => host.querySelector<HTMLElement>('.agent__files')
const chips = () => [...host.querySelectorAll<HTMLElement>('[data-agent-file]')]
const names = () => chips().map((chip) => chip.querySelector('.agent__file-name')?.textContent)
const xs = () => chips().map((chip) => chip.querySelector<HTMLButtonElement>('button')!)
const said = () => host.querySelector('.agent__files-said .k-status__text')?.textContent ?? null
const lookingLine = () => host.querySelector<HTMLElement>('.agent__files-looking')
/** Esc pressed in the message box: the key as it went. */
function pressEsc(): KeyboardEvent {
  const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  act(() => void box().dispatchEvent(esc))
  return esc
}
/** A chat on a server that takes files, its folder chosen, with these files waiting. */
function waiting(paths: string[], sentence: string | null = null): void {
  act(() => {
    agent.store.setState({ takesFolders: true, takesFiles: true, folders: { checkout: { folder: FOLDER } } })
    agent.layFiles('checkout', paths, sentence)
  })
}

afterEach(() => agent.store.setState({ takesFolders: false, takesFiles: false, folders: {}, files: {}, waitingFiles: {}, fileTrouble: {}, lookingForFiles: {} }))

describe('the files that wait above the message box', () => {
  it('with no file and no sentence nothing is laid: the foot of the chat is what it was', () => {
    showComposer()
    const before = composer().innerHTML
    waiting([PAGE])
    act(() => agent.removeFile(PAGE))
    expect(strip()).toBeNull()
    expect(composer().innerHTML).toBe(before)
  })

  it('each is a chip of its name and an x, in a list that says what they are; a screen reader is told where each lies', () => {
    showComposer()
    waiting([PAGE, PHOTO])
    expect(strip()?.querySelector('ul')?.getAttribute('aria-label')).toBe(FILES_WAIT)
    expect(names()).toEqual(['index.html', 'photo.png'])
    expect(xs().map((x) => x.getAttribute('aria-label'))).toEqual([removeFile('index.html'), removeFile('photo.png')])
    expect(chips()[0].textContent).toBe(`index.htmlat ${PAGE}`)
    expect(strip()?.nextElementSibling?.contains(box()) || strip()?.nextElementSibling === box()).toBe(true)
  })

  it('a name is shown as text, whatever it holds', () => {
    showComposer()
    const marked = '<img src=x onerror=alert(1)>.html'
    waiting([`${FOLDER}/${marked}`])
    expect(names()).toEqual([marked])
    expect(strip()?.querySelector('img')).toBeNull()
  })

  it('a file that is named with a backslash shows its whole name under a folder of a Mac or of Linux', () => {
    showComposer()
    waiting([`${FOLDER}/.env\\notes.md`])
    expect(names()).toEqual(['.env\\notes.md'])
  })

  it('the x takes its chip off and gives the keyboard to the message box', async () => {
    showComposer()
    waiting([PAGE, PHOTO])
    await press(xs()[0])
    expect(names()).toEqual(['photo.png'])
    expect(document.activeElement).toBe(box())
  })

  it('one sentence stands with them, and "Put away" takes it off and leaves the chips', async () => {
    showComposer()
    waiting([PAGE], notInFolder(['notes.md']))
    expect(said()).toBe(notInFolder(['notes.md']))
    await press([...strip()!.querySelectorAll('button')].find((button) => button.textContent === 'Put away'))
    expect([said(), names()]).toEqual([null, ['index.html']])
    expect(document.activeElement).toBe(box())
  })

  it('with files and no words the line under the box says what to do, and Enter sends nothing', async () => {
    showComposer()
    waiting([PAGE])
    expect(hint()).toBe('Say what to do with the file.')
    await pressReturn()
    expect(posted).not.toHaveBeenCalled()
    waiting([PHOTO])
    expect(hint()).toBe('Say what to do with the files.')
  })

  it('nothing is sent while the server looks for the files, and the line says so', async () => {
    showComposer()
    waiting([PAGE])
    act(() => void agent.lookForFiles('checkout'))
    type('Draw this page')
    expect(lookingLine()?.querySelector('.k-status__text')?.textContent).toBe(LOOKING_FOR_FILES)
    expect(hint()).toBe(ESC_STOPS_LOOKING)
    await pressReturn()
    expect(posted).not.toHaveBeenCalled()
  })

  it('the waiting line stands above the chips with an x; the x gives the search up, the keyboard is in the box and Enter sends', async () => {
    showComposer()
    waiting([PAGE])
    act(() => void agent.lookForFiles('checkout'))
    expect([...strip()!.children].map((child) => child.className.split(' ').at(-1))).toEqual(['agent__files-looking', 'agent__files-wait'])
    const x = lookingLine()!.querySelector('button')!
    expect(x.getAttribute('aria-label')).toBe(STOP_LOOKING)
    await press(x)
    expect([lookingLine(), names(), document.activeElement === box()]).toEqual([null, ['index.html'], true])
    type('Draw this page')
    await pressReturn()
    expect(posted).toHaveBeenCalledTimes(1)
  })

  it('Esc in the message box gives the search up and the keyboard stays there; with no search Esc leaves the box, as before', () => {
    showComposer()
    act(() => void agent.lookForFiles('checkout'))
    box().focus()
    expect([pressEsc().defaultPrevented, strip(), document.activeElement === box()]).toEqual([true, null, true])
    pressEsc()
    expect(document.activeElement === box()).toBe(false)
  })

  it('while the agent works Esc is the agent\'s: the search goes on, and its x gives it up', async () => {
    showComposer(true)
    act(() => void agent.lookForFiles('checkout'))
    box().focus()
    expect([pressEsc().defaultPrevented, lookingLine() === null]).toEqual([true, false])
    await press(lookingLine()!.querySelector('button')!)
    expect(strip()).toBeNull()
  })

  it('Enter with words sends the message with the paths and the folder, and no chip stands', async () => {
    showComposer()
    waiting([PAGE, PHOTO])
    type('Draw what these show')
    await pressReturn()
    expect(posted).toHaveBeenCalledTimes(1)
    expect(posted.mock.calls[0][1]).toMatchObject({ message: 'Draw what these show', folder: FOLDER, files: [PAGE, PHOTO] })
    expect(strip()).toBeNull()
  })

  it('Enter with a file that the server says is not in the folder of the chat: the words are in the box again, the chip above it, and the sentence of the server above the box with "Put away"', async () => {
    showComposer()
    waiting([PAGE])
    const sentence = `"${PAGE}" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
    posted.mockRejectedValueOnce(new AgentApiError('refused', sentence, 403, 'file-outside-folder'))
    type('Draw this page')
    await pressReturn()
    await vi.waitFor(() => expect(said()).toBe(sentence))
    expect([box().value, names(), posted.mock.calls.length]).toEqual(['Draw this page', ['index.html'], 1])
    expect([...strip()!.querySelectorAll('.agent__files-said button')].map((one) => one.textContent)).toEqual(['Put away'])
  })

  it('Enter with a file that the server stops once because it seems to hold a secret: the words are in the box again with the keyboard, the chips above it, and the sentence of the server above the box as a question; Enter less than a second after that posts nothing and leaves the box as it is; Enter a second after it posts the message with what the server said of the file', async () => {
    showComposer()
    waiting([PAGE, `${FOLDER}/ci-db.yml`])
    const sentence = '"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value), so nothing was sent. Send the message again to send it all the same.'
    const mark = { file: 1, bytes: 2048, hash: 'a'.repeat(64) }
    posted.mockRejectedValueOnce(new AgentApiError('refused', sentence, 422, 'file-seems-secret', false, { file: 1, judged: [mark] }))
    act(() => box().focus())
    type('Draw these')
    // The server stops the message between these two moments of the clock of the page, which a case sets.
    const pressed = Date.now()
    await pressReturn()
    await vi.waitFor(() => expect(said()).toBe(sentence))
    const seen = Date.now()
    const asItIs = () => [box().value, document.activeElement === box(), names(), said(), posted.mock.calls.length]
    expect(asItIs()).toEqual(['Draw these', true, ['index.html', 'ci-db.yml'], sentence, 1])
    expect(host.querySelector('.agent__files-said')?.className).not.toContain('danger')
    vi.setSystemTime(pressed + 999)
    await pressReturn()
    await arrived()
    expect(asItIs()).toEqual(['Draw these', true, ['index.html', 'ci-db.yml'], sentence, 1])
    vi.setSystemTime(seen + 1_000)
    await pressReturn()
    await vi.waitFor(() => expect(posted.mock.calls.length).toBe(2))
    expect(posted.mock.calls[1][1]).toMatchObject({ message: 'Draw these', files: [PAGE, `${FOLDER}/ci-db.yml`], told: [mark] })
    expect([said(), names(), host.innerHTML.includes(mark.hash)]).toEqual([null, [], false])
  })

  it('a sentence of the server with markup, a line break and 100,000 letters stands above the box as one line of text: its first 400 letters and an ellipsis, and no node of its own', async () => {
    showComposer()
    waiting([PAGE])
    const markup = '<img src="x" onerror="alert(1)"> is not in the folder'
    posted.mockRejectedValueOnce(new AgentApiError('refused', `${markup}${String.fromCodePoint(0x0a)}of this chat. ${'x'.repeat(100_000)}`, 403, 'file-outside-folder'))
    type('Draw this page')
    await pressReturn()
    const line = `${markup} of this chat. ${'x'.repeat(400 - markup.length - ' of this chat. '.length)}…`
    await vi.waitFor(() => expect(said()).toBe(line))
    expect(host.querySelector('.agent__files-said .k-status__text')!.children).toHaveLength(0)
  })
})

describe('the files of a message in the conversation', () => {
  const showConversation = (chat: Chat) => act(() => root.render(<Conversation chat={chat} />))
  const children = () => [...(host.querySelector('.agent__said')?.children ?? [])].map((child) => child.className)
  const plates = () => [...host.querySelectorAll<HTMLElement>('.agent__said-file')]
  const heard = () => host.querySelector('.agent__said-files .agent__sr')?.textContent
  const sent = (names: string[], pictures: TurnPicture[] = []): Chat => beginTurn(emptyChat('c1', 'checkout'), 'Draw these', 500, 'Claude Code', null, null, pictures, [], names)

  it('stand as their names above its words: text alone, no button, no tip and no stop of Tab, and a screen reader hears them in one phrase', () => {
    showConversation(sent(['index.html', 'photo.png']))
    expect(children()).toEqual(['agent__sr', 'agent__said-files', 'agent__said-text'])
    expect(plates().map((plate) => [plate.tagName, plate.textContent, plate.getAttribute('aria-hidden')])).toEqual([['SPAN', 'index.html', 'true'], ['SPAN', 'photo.png', 'true']])
    expect(host.querySelectorAll('.agent__said-files :is(button, a, [tabindex], [title])')).toHaveLength(0)
    expect(heard()).toBe('With the files "index.html", "photo.png": ')
  })

  it('stand under the pictures of the message, and one file is said as one', () => {
    showConversation(sent(['notes.md'], [{ type: 'image/jpeg', bytes: 10, data: JPEG }]))
    expect(children()).toEqual(['agent__sr', 'agent__said-pictures', 'agent__said-files', 'agent__said-text'])
    expect(heard()).toBe('With the file "notes.md": ')
  })

  it('are eight at the most, and a name is shown as text, whatever it holds', () => {
    showConversation(sent(['<img src="x">.md', ...Array.from({ length: 9 }, (_, n) => `file-${n}.md`)]))
    expect(plates()).toHaveLength(8)
    expect(plates()[0].textContent).toBe('<img src="x">.md')
    expect(host.querySelector('.agent__said-files img')).toBeNull()
  })

  it('a message with no file holds the two children it held', () => {
    showConversation(sent([]))
    expect(children()).toEqual(['agent__sr', 'agent__said-text'])
  })
})

describe('a file that waits for its folder, above the message box', () => {
  const waitChips = () => [...host.querySelectorAll<HTMLElement>('[data-agent-file-waits]')]
  const line = () => host.querySelector<HTMLElement>('.agent__files-ask')
  const lineSays = () => line()?.querySelector('.k-status__text')?.textContent ?? null
  const button = () => line()?.querySelector<HTMLButtonElement>('button') ?? null
  const REPORT = { name: 'report.html', size: 1204, modified: 1_700_000_000_000, whole: true }

  it('is a chip that says so in place of a place, after the chips that have theirs, with one line and one button; with no folder in the field the line asks for it', () => {
    showComposer()
    waiting([PAGE])
    act(() => agent.layWaiting('checkout', [REPORT]))
    expect(names()).toEqual(['index.html'])
    expect(waitChips().map((chip) => [chip.textContent, chip.querySelector('button')?.getAttribute('aria-label')])).toEqual([[`report.html${WAITS_FOR_FOLDER}`, removeFile('report.html')]])
    expect([lineSays(), button()?.textContent, host.querySelectorAll('.agent__files button').length]).toEqual([notInFolder(['report.html']), 'Choose its folder…', 3])
    act(() => agent.layWaiting('checkout', [REPORT, { ...REPORT, name: 'notes.md' }]))
    expect([lineSays(), button()?.textContent]).toEqual([notInFolder(['report.html', 'notes.md']), chooseTheirFolder(2)])
    act(() => agent.store.setState({ folders: {} }))
    expect(lineSays()).toBe(chooseFolderOf(['report.html', 'notes.md']))
    expect(CHAT_WORKS_THERE).toBe('The chat then works in the folder you choose.')
  })

  it('a name is shown as text, whatever it holds', () => {
    showComposer()
    const marked = '<img src=x onerror=alert(1)>.html'
    act(() => agent.layWaiting('checkout', [{ ...REPORT, name: marked }]))
    expect(waitChips()[0].querySelector('.agent__file-name')?.textContent).toBe(marked)
    expect(strip()?.querySelector('img')).toBeNull()
  })

  const shownIn = (name: string): string => {
    act(() => agent.layWaiting('checkout', [{ ...REPORT, name }]))
    return waitChips()[0].querySelector('.agent__file-name')?.textContent ?? ''
  }

  it('a name writes out every mark that no person sees and stands on one line: it reads as the line beside it names the file, without the quotation marks', () => {
    showComposer()
    waiting([])
    const unseen = [0x202e, 0x0a, 0x09, 0x200b].map((number) => String.fromCodePoint(number))
    const name = `invoice${unseen[0]}fdp${unseen[1]}two${unseen[2]}tab${unseen[3]}.exe`
    const shown = shownIn(name)
    expect(unseen.filter((mark) => shown.includes(mark))).toEqual([])
    expect([lineSays(), lineSays()?.startsWith(`"${shown}" is not in the folder`)]).toEqual([notInFolder([name]), true])
  })

  it('a name of 255 letters is cut as the line beside it cuts it: its first 60 letters and an ellipsis', () => {
    showComposer()
    waiting([])
    const shown = shownIn(`${'n'.repeat(251)}.txt`)
    expect([shown, lineSays()?.startsWith(`"${shown}" is not in the folder`)]).toEqual([`${'n'.repeat(60)}…`, true])
  })

  it('holds the message back: Enter sends nothing, the words stay, and the line under the box says the two ways out', async () => {
    showComposer()
    waiting([])
    act(() => agent.layWaiting('checkout', [REPORT]))
    type('Draw this page')
    expect(hint()).toBe('Choose the folder first, or take the file off (its x).')
    await pressReturn()
    expect([posted.mock.calls.length, box().value, agent.store.getState().announcement.text]).toEqual([0, 'Draw this page', folderFirstOrOff(1)])
  })

  it('a refusal stands first, and the line and its button come back once it is put away; the x takes the file off, and with the last one the line is gone', async () => {
    showComposer()
    waiting([], tooManyFiles(1))
    act(() => agent.layWaiting('checkout', [REPORT]))
    expect([said(), line(), waitChips().length]).toEqual([tooManyFiles(1), null, 1])
    await press([...strip()!.querySelectorAll('button')].find((one) => one.textContent === 'Put away'))
    expect([said(), lineSays()]).toEqual([null, notInFolder(['report.html'])])
    await press(waitChips()[0].querySelector<HTMLButtonElement>('button')!)
    expect([strip(), document.activeElement]).toEqual([null, box()])
  })

  it('while the server looks for it the waiting line stands in place of its line', () => {
    showComposer()
    waiting([])
    act(() => agent.layWaiting('checkout', [REPORT]))
    act(() => void agent.lookForFiles('checkout'))
    expect([lookingLine() !== null, line(), waitChips().length]).toEqual([true, null, 1])
  })
})

describe('"Try again" under a message that was not sent', () => {
  /** The conversation that the store holds, drawn as the tab draws it. */
  function Live() {
    const chat = useAgent((state) => state.chats.checkout)
    return chat ? <Conversation chat={chat} /> : null
  }
  const show = (chat: Chat) =>
    act(() => {
      agent.store.setState({ chats: { checkout: chat } })
      root.render(<Live />)
    })
  const row = (at: number) => host.querySelectorAll<HTMLElement>('.agent__turn')[at]
  const again = (at: number) => row(at).querySelector<HTMLButtonElement>('.agent__end button') ?? undefined
  /** Each row of the conversation: its message, how its turn stands, and what stands beside its last line (the word of the button, or the line in its place). */
  const rows = () => [...host.querySelectorAll<HTMLElement>('.agent__turn')].map((one) => [one.querySelector('.agent__said-text')?.textContent, one.dataset.agentTurn, one.querySelector('.agent__end .k-status__action')?.textContent ?? null])

  const lastKey = (chat: Chat): string => chat.turns[chat.turns.length - 1].key
  const asked = (chat: Chat, message: string, pictures: TurnPicture[] = []): Chat => beginTurn(chat, message, 500, 'Claude Code', null, null, pictures)
  const notSent = (chat: Chat, message: string, pictures: TurnPicture[] = []): Chat => {
    const next = asked(chat, message, pictures)
    return turnRefused(next, lastKey(next), 'The message could not be sent.')
  }
  const taken = (chat: Chat, message: string, id: string): Chat => {
    const next = asked(chat, message)
    return turnAccepted(next, lastKey(next), id)
  }
  const answered = (chat: Chat, message: string, id: string): Chat => applyEvent(taken(chat, message, id), { type: 'done', turn: id, ok: true, stopped: false }, 600)
  const twoNotSent = (): Chat => answered(notSent(notSent(emptyChat('c1', 'checkout'), 'First'), 'Second'), 'Third', '7')

  it('stands under each of two messages that were not sent, and not under the message after them that went', () => {
    show(twoNotSent())
    expect(rows()).toEqual([
      ['First', 'failed', 'Try again'],
      ['Second', 'failed', 'Try again'],
      ['Third', 'done', null],
    ])
  })

  it('pressed under the first of them: one request goes with its words, the message stands again as the newest row, and the rows before it stand in their order', async () => {
    show(twoNotSent())
    await press(again(0))
    await vi.waitFor(() => expect(rows()).toHaveLength(4))
    expect([posted.mock.calls.length, posted.mock.calls[0]?.[1]]).toEqual([1, expect.objectContaining({ message: 'First' })])
    expect(rows().map(([message, stands]) => [message, stands])).toEqual([
      ['First', 'failed'],
      ['Second', 'failed'],
      ['Third', 'done'],
      ['First', 'working'],
    ])
  })

  it('once the server took the message that a press under the first of them sent, the first has no button and the second keeps its own', async () => {
    show(twoNotSent())
    await press(again(0))
    await vi.waitFor(() => expect(rows()).toHaveLength(4))
    // The agent ends its answer to the copy, and no agent works: the buttons of the rows that wait stand again.
    act(() => agent.store.setState((state) => ({ chats: { checkout: applyEvent(state.chats.checkout, { type: 'done', turn: '1', ok: true, stopped: false }, 700) } })))
    expect(rows()).toEqual([
      ['First', 'failed', null],
      ['Second', 'failed', 'Try again'],
      ['Third', 'done', null],
      ['First', 'done', null],
    ])
    expect(posted).toHaveBeenCalledTimes(1)
  })

  it('while the agent works on a later message no such button stands, and asking again sends nothing', async () => {
    const chat = taken(notSent(emptyChat('c1', 'checkout'), 'First'), 'Second', '7')
    show(chat)
    expect(rows()).toEqual([
      ['First', 'failed', null],
      ['Second', 'working', null],
    ])
    await act(() => agent.retry(chat.turns[0].key))
    expect(posted).not.toHaveBeenCalled()
  })

  it('stands also under a message that the agent was working on when the server lost the chat, after the next message went', () => {
    show(answered(chatForgotten(taken(emptyChat('c1', 'checkout'), 'First', '1'), 'The server was started again.'), 'Second', '7'))
    expect(rows()).toEqual([
      ['First', 'failed', 'Try again'],
      ['Second', 'done', null],
    ])
  })

  it('under an earlier message that went with a picture whose bytes the page holds no more, the line that says to paste it again stands in the place of the button', () => {
    show(answered(notSent(emptyChat('c1', 'checkout'), 'First', [{ type: 'image/jpeg', bytes: 10, data: JPEG }]), 'Second', '7'))
    expect(rows()).toEqual([
      ['First', 'failed', pasteToAskAgain(1)],
      ['Second', 'done', null],
    ])
  })
})
