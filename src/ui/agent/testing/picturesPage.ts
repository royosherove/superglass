import { act, createElement } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, vi } from 'vitest'
import { encode } from '../../../commands/images'
import { agentApi } from '../../../remote/agent'
import type { AgentHarness } from '../../../remote/agent'
import { useRemote } from '../../../remote/status'
import { useUI } from '../../../store/uiStore'
import { registerFactoryView } from '../../factory/slots'
import { useShownLarge } from '../../explain/shownLarge'
import { agent } from '../agent'
import { ComposerInPanel } from './ComposerInPanel'
import { picturesLoadAs } from './loadedPictures'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from './panelDom'
import { voice } from '../../voice/voice'

/**
 * What the DOM cases of the chat's pictures (../pictures.dom.test.tsx) and of who holds the keyboard in the chat
 * (../keyboard.dom.test.tsx) share: a page without layout with the composer in the panel's root, a paste dispatched
 * on it, the selectors both read, a key pressed on a thing of the panel. The door that reads a picture is stood in
 * for: each file that reads this mocks `encode` of src/commands/images before its imports, as a mock must be laid.
 */

/** The first bytes of a JPEG as a data address: what the door writes, as far as its kind and size are read. */
export const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
export const SHOT = new File(['png'], 'image.png', { type: 'image/png' })
export const CLAUDE: AgentHarness = { id: 'claude', name: 'Claude Code', installed: true }
export const GEMINI: AgentHarness = { id: 'gemini', name: 'Gemini CLI', installed: true, pictureNote: 'Gemini CLI may answer without seeing a picture: nobody has tried it, and the chat cannot show whether it looked.' }

export let host: HTMLDivElement
export let root: Root

export const composer = () => host.querySelector<HTMLElement>('.agent__composer')!
export const box = () => host.querySelector<HTMLTextAreaElement>('[data-agent-message]')!
export const strip = () => host.querySelector<HTMLElement>('.agent__pictures')
export const thumbnails = () => [...host.querySelectorAll<HTMLButtonElement>('.agent__pictures-show')]
export const xs = () => [...host.querySelectorAll<HTMLButtonElement>('.agent__pictures-wait li .k-iconbtn')]
export const beingRead = () => host.querySelectorAll('.agent__pictures-reading').length
export const said = () => host.querySelector('.agent__pictures-said .k-status__text')?.textContent ?? null
export const hint = () => host.querySelector('#agent-composer-hint')?.textContent ?? null
export const send = () => [...host.querySelectorAll<HTMLButtonElement>('.agent__composer-row button')].at(-1)!
export const asks = () => [...host.querySelectorAll('[data-agent-ask]')]
export const named = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.includes(name) || button.getAttribute('aria-label') === name)
export const posted = vi.spyOn(agentApi, 'startTurn')
/** What a test registered and takes back when it ends. */
export const takeBack: Array<() => void> = []

export function showComposer(working = false): void {
  act(() => root.render(createElement(ComposerInPanel, { working })))
}

/** A paste dispatched on an element of the page, carrying these files and words; answers whether it was prevented. */
export function paste(on: Element, files: File[], words = ''): boolean {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { files, items: [], getData: (kind: string) => (kind === 'text/plain' ? words : '') } })
  act(() => void on.dispatchEvent(event))
  return event.defaultPrevented
}
/** What the door answers, and what the chat then lays, have arrived. */
export const arrived = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
export async function pasted(on: Element = box(), files: File[] = [SHOT], words = ''): Promise<boolean> {
  const prevented = paste(on, files, words)
  await arrived()
  return prevented
}
/** Types into the box as a person does: the browser's own setter, then the event React listens for. */
export function type(value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box(), value)
    box().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
export const press = (button: HTMLElement | undefined) => act(() => button?.click())
export const pressReturn = () => act(async () => void box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))

/** Each case of a file on a page of its own, in the chat of a workspace diagram, with the server's door stood in for; called once at the file's head. */
export function eachCaseOnAPageOfItsOwn(): void {
  beforeEach(() => {
    vi.useFakeTimers()
    // A picture the server gives back is shown once the browser has loaded it off the page and it has said its size.
    picturesLoadAs()
    countWhatIsInThePageAsOnScreen()
    HTMLElement.prototype.scrollIntoView = () => {}
    window.localStorage?.clear?.()
    vi.mocked(encode).mockReset().mockImplementation(async () => ({ dataUrl: JPEG, natural: { width: 640, height: 400 } }))
    posted.mockReset().mockImplementation(async (chatId) => ({ chatId, turn: '1' }))
    // No stream is opened here: a page without a server has no EventSource.
    vi.spyOn(agentApi, 'events').mockReturnValue(() => undefined)
    // Build offers two things to ask under the box, as it does in the app.
    takeBack.push(registerFactoryView('build', { suggestions: ['What does this factory do?', 'Check this factory'] }))
    useShownLarge.setState({ shown: null })
    useRemote.setState({ documentId: 'checkout' })
    useUI.setState({ appMode: 'factory', factoryView: 'build', sidePanel: 'agent', showUI: true, selection: { nodeIds: [], edgeIds: [] } })
    agent.store.setState({ service: 'ready', harnesses: [CLAUDE, GEMINI], defaultHarness: 'claude', harnessChoice: null, modelChoices: {}, effortChoices: {}, configError: null, chats: {}, drafts: {}, takesPictures: true, pictures: {}, pictureTrouble: {}, readingPictures: {} })
    ;({ host, root } = placeInPage())
  })

  afterEach(() => {
    takeOutOfPage({ host, root })
    for (const undo of takeBack.splice(0)) undo()
    useRemote.setState({ documentId: null })
    agent.store.setState({ takesPictures: false, pictures: {}, pictureTrouble: {}, readingPictures: {}, chats: {}, drafts: {}, harnessChoice: null })
    voice.store.setState({ mic: 'off' })
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
}
