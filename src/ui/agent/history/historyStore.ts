import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'
import { AgentApiError } from '../../../remote/agent'
import type { AgentChatHead, AgentChatList, AgentClient } from '../../../remote/agent'
import { chatFromRecord } from '../chat'
import type { Chat } from '../chat'
import { SERVER_GONE } from '../store'
import type { Agent } from '../store'
import { WAITING_SAYS } from '../words'
import { goingOn, groupsOf, namedAsNow, rowId, rowsOf } from './list'
import type { Diagrams, Groups, Row, Stage } from './list'
import { CHAT_NOT_READ, KEEPS_NONE, LOOKING_FOR_CHATS, LOOKING_FOR_SERVER, NO_CHATS_YET, NONE_IN_PRACTICE, NOT_DELETED, notAllDeleted, notOpened } from './words'

/**
 * The chat history's state while its dialog is open, and what drives it: the list the server gives, the row in
 * hand, the chat that is read, the question before a delete. Nothing of it outlives the dialog: every opening
 * asks the server anew, and the page keeps no list.
 *
 * Built by `createHistory(deps)`, as the chat's store is, so that its tests run on the fake server; the app's
 * own instance is in ./history.ts.
 */

/**
 * Where the list stands: on its way, not to be had, or here. `says` is what stands in the list's place.
 */
export type Standing = { at: 'waiting'; says: string } | { at: 'none'; says: string } | { at: 'listed' }

/** The chat in hand as it is read: its turns once the server has given them (`chat`), or why it cannot be read. */
export interface Reading {
  chatId: string
  chat: Chat | null
  why: string | null
}

/** What the dialog says of the last thing done there: that it went well (`ok`), or that it did not. */
interface Told {
  says: string
  tone: 'ok' | 'danger'
}

export interface HistoryState {
  standing: Standing
  /** The server's list, each chat's diagram by the name it has now; null until it has answered, and where there is none. */
  list: AgentChatList | null
  /** The workspace's diagrams as they were listed with the chats; null where the server gave no such list. */
  diagrams: Diagrams | null
  /** True while the chats of the other diagrams show. */
  othersOpen: boolean
  /** The row the keyboard is on (`rowId`); null with no row. */
  inHand: string | null
  reading: Reading | null
  /** True while "Delete this chat" waits for its answer. */
  asking: boolean
  /** True while "Delete all chats…" waits for its answer: never together with `asking`. */
  askingAll: boolean
  /** Said under the chat in hand, until another row is in hand or a delete is asked for. */
  told: Told | null
}

/** The keys of the list. One that is pressed while the list is on its way is played when the rows are there. */
export const LIST_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowLeft', 'ArrowRight', 'Enter', 'Delete'] as const
export type ListKey = (typeof LIST_KEYS)[number]

/** How many rows PageUp and PageDown go: the row in hand stays in sight, as with the arrows. */
const PAGE = 5

interface HistoryDeps {
  api: Pick<AgentClient, 'chats' | 'chat' | 'forgetChat' | 'forgetChats'>
  agent: Pick<Agent, 'store' | 'check' | 'takeUp' | 'dropped' | 'currentChat' | 'isWorking'>
  /** The workspace diagram on the stage, or null. */
  diagramId: () => string | null
  /** The own id of the diagram on the stage (its document's): a kept chat names the diagram it was said about by it. */
  documentId: () => string
  /** The workspace's diagrams, each id with its name; null where the server gives no such list. Never throws. */
  diagrams: () => Promise<Diagrams | null>
  /** Opens a workspace diagram in the place of the diagram on the stage, which is put away first. Resolves to whether it took the stage. */
  openDiagram: (id: string) => Promise<boolean | null>
  /** True in a tutorial's practice tab: it holds nothing of a person's own, and has no history. */
  practice: () => boolean
  now: () => number
  /** A kept chat became the chat on the stage: the dialog closes and the chat shows. */
  shown: () => void
}

export interface History {
  store: StoreApi<HistoryState>
  /** The dialog opened: the chat looks for its server where it never has, then the server is asked for the list. */
  open: () => Promise<void>
  /** The two groups of the list as it stands. */
  groups: () => Groups
  /** The rows the arrows walk, top to bottom. */
  rows: () => Row[]
  /** A press on a row: it is in hand; the row of the other diagrams opens or closes. */
  press: (id: string) => void
  key: (key: ListKey) => void
  /** Where things stand on the stage, for whether a chat can be gone on with. */
  stage: () => Stage
  /** The chat in hand, as the list has it; null on the row of the other diagrams and with no row. */
  chatInHand: () => AgentChatHead | null
  /**
   * Goes on with the chat in hand, where it can be gone on with. A chat of another diagram that the workspace
   * has: that diagram is opened first in the place of the one on the stage; where it cannot be, the dialog says so.
   */
  goOn: () => Promise<void>
  /** Asks before the chat in hand is deleted; with false, takes a delete's question away, whichever is asked. */
  ask: (asking: boolean) => void
  /** Asks before every chat of the workspace is deleted, where there is one. */
  askAll: () => void
  /** Says under the chat in hand that something was done with it. */
  tell: (says: string) => void
  /**
   * Deletes the chat in hand for good on the server and asks for the list anew. A chat the list no longer has
   * is let go wherever the page holds it; one the server still has stays as it was, and the dialog says so.
   */
  deleteInHand: () => Promise<void>
  /** The same for every chat of the workspace: what the server deleted is let go, what it still has is counted and said. */
  deleteAll: () => Promise<void>
}

const none = (says: string): Standing => ({ at: 'none', says })
const waiting = (says: string): Standing => ({ at: 'waiting', says })

const CLOSED: HistoryState = { standing: waiting(LOOKING_FOR_SERVER), list: null, diagrams: null, othersOpen: false, inHand: null, reading: null, asking: false, askingAll: false, told: null }

/** Why the server did not answer, in a sentence: its own where it gave one. */
function whyNot(error: unknown): string {
  return error instanceof AgentApiError && error.reason !== 'no-server' && error.message ? error.message : SERVER_GONE
}

export function createHistory(deps: HistoryDeps): History {
  const store = createStore<HistoryState>()(() => CLOSED)
  const get = store.getState
  const set = store.setState
  /** Keys pressed while the list was on its way, in the order they came. */
  const ahead: ListKey[] = []
  /** Counts the openings: an answer that comes for an earlier one is dropped. */
  let opening = 0
  /** True while a chat is being gone on with: a second press waits for nothing and starts nothing. */
  let goingOnNow = false

  /** Why this server has no list to ask for, by what the chat's look found; null where it has one. */
  const noList = (): string | null => {
    const { service, serviceError, keepsChats } = deps.agent.store.getState()
    if (service === 'absent') return SERVER_GONE
    if (service === 'unanswered') return WAITING_SAYS
    if (service === 'failed') return serviceError ?? SERVER_GONE
    return service === 'ready' && keepsChats ? null : KEEPS_NONE
  }

  /** Fetches the chat in hand to be read, unless it is the one that is read already. */
  const read = (): void => {
    const head = history.chatInHand()
    if (!head) return void set({ reading: null })
    const { chatId, diagram } = head
    if (get().reading?.chatId === chatId) return
    set({ reading: { chatId, chat: null, why: null } })
    const lay = (chat: Chat | null, why: string | null): void => {
      if (get().reading?.chatId === chatId) set({ reading: { chatId, chat, why } })
    }
    deps.api.chat(chatId).then(
      (record) => (record ? lay(chatFromRecord(record, diagram, deps.now()), null) : lay(null, CHAT_NOT_READ)),
      (error: unknown) => lay(null, whyNot(error)),
    )
  }

  const take = (row: Row | undefined): void => {
    if (!row) return
    set({ inHand: rowId(row), asking: false, askingAll: false, told: null })
    read()
  }

  /** Opens or closes the other diagrams' chats; the keyboard is on their row. */
  const showOthers = (open: boolean): void => {
    set({ othersOpen: open })
    take(history.rows().find((row) => row.kind === 'others'))
  }

  const play = (key: ListKey): void => {
    const rows = history.rows()
    const at = rows.findIndex((row) => rowId(row) === get().inHand)
    const row = rows[at]
    if (!row) return
    if (key === 'ArrowUp') take(rows[Math.max(0, at - 1)])
    else if (key === 'ArrowDown') take(rows[Math.min(rows.length - 1, at + 1)])
    else if (key === 'PageUp') take(rows[Math.max(0, at - PAGE)])
    else if (key === 'PageDown') take(rows[Math.min(rows.length - 1, at + PAGE)])
    else if (key === 'Home') take(rows[0])
    else if (key === 'End') take(rows[rows.length - 1])
    else if (key === 'ArrowRight' && row.kind === 'others') showOthers(true)
    else if (key === 'ArrowLeft' && (row.kind === 'others' || row.other)) showOthers(false)
    else if (key === 'Enter' && row.kind === 'others') showOthers(!row.open)
    else if (key === 'Enter') void history.goOn()
    else if (key === 'Delete' && row.kind === 'chat') history.ask(true)
  }

  /**
   * Lays a list the server gave, with the workspace's diagrams as they are now. The keyboard stays on the row
   * it was on, or goes to the row that took its place (`at`), else to the first. The other diagrams' chats are
   * left as they are: closed since the dialog opened, also where they are all there is (in front of a room no
   * chat's first words show before a press), until a person opens them.
   */
  const lay = (list: AgentChatList, diagrams: Diagrams | null, at: number): void => {
    set({ list: { ...list, chats: namedAsNow(list.chats, diagrams, history.stage()) }, diagrams, standing: list.chats.length === 0 ? none(NO_CHATS_YET) : { at: 'listed' }, asking: false, askingAll: false })
    const rows = history.rows()
    take(rows.find((row) => rowId(row) === get().inHand) ?? rows[Math.min(Math.max(at, 0), rows.length - 1)])
    if (rows.length === 0) set({ inHand: null, reading: null })
    for (const key of ahead.splice(0)) play(key)
  }

  /**
   * Asks the server for the list, where it has one, and lays it while the dialog is at the opening that asked.
   * `at`: where the keyboard goes when its row is gone. Resolves to the list the server gave, or null without one.
   */
  const fetchList = async (at = 0): Promise<AgentChatList | null> => {
    const asked = opening
    const why = noList()
    if (why !== null) {
      set({ ...CLOSED, standing: none(why) })
      return null
    }
    if (get().list === null) set({ standing: waiting(LOOKING_FOR_CHATS) })
    let list: AgentChatList | null
    let diagrams: Diagrams | null
    try {
      ;[list, diagrams] = await Promise.all([deps.api.chats(), deps.diagrams()])
    } catch (error) {
      if (asked === opening) set({ ...CLOSED, standing: none(whyNot(error)) })
      return null
    }
    if (asked !== opening) return list
    if (list) lay(list, diagrams, at)
    else set({ ...CLOSED, standing: none(KEEPS_NONE) })
    return list
  }

  /** Resolves once the page is not bringing back a chat of the diagram by itself: nothing is taken up meanwhile. */
  const broughtBack = (diagram: string): Promise<void> =>
    new Promise((resolve) => {
      const done = (): boolean => deps.agent.store.getState().restoring[diagram] !== true
      if (done()) return resolve()
      const stop = deps.agent.store.subscribe(() => {
        if (!done()) return
        stop()
        resolve()
      })
    })

  /**
   * Opens the diagram a chat is about in the place of the one on the stage. Resolves to whether it opened.
   * Where it could not be opened the stage is as it was, the dialog says so, and the workspace is asked anew:
   * a diagram that is gone is offered no more. Where the person went on to another drawing before the workspace
   * answered, nothing is said: the stage is where they chose to be.
   */
  const openDiagramOf = async ({ chatId, diagram, diagramName }: AgentChatHead): Promise<boolean> => {
    const opened = await deps.openDiagram(diagram)
    if (opened) {
      // A tab that shows the chat brings back the chat this diagram had here, as the diagram opens.
      await broughtBack(diagram)
      return true
    }
    if (opened === null) return false
    await fetchList()
    if (get().inHand === chatId) set({ told: { says: notOpened(diagramName), tone: 'danger' } })
    return false
  }

  const history: History = {
    store,

    async open() {
      opening += 1
      const asked = opening
      ahead.length = 0
      set(CLOSED)
      if (deps.practice()) return void set({ standing: none(NONE_IN_PRACTICE) })
      const { service } = deps.agent.store.getState()
      // The chat looks for its server by itself only when its own tab is first shown: the dialog may come before that.
      if (service === 'unknown' || service === 'checking') await deps.agent.check().catch(() => {})
      if (asked === opening) await fetchList()
    },

    groups() {
      return groupsOf(get().list?.chats ?? [], history.stage())
    },

    rows() {
      return rowsOf(history.groups(), get().othersOpen)
    },

    press(id) {
      const row = history.rows().find((candidate) => rowId(candidate) === id)
      if (row?.kind === 'others') showOthers(!row.open)
      else take(row)
    },

    key(key) {
      if (get().standing.at === 'waiting') ahead.push(key)
      else play(key)
    },

    stage() {
      return { diagram: deps.diagramId(), document: deps.documentId(), chatId: deps.agent.currentChat()?.chatId ?? null, working: deps.agent.isWorking() }
    },

    chatInHand() {
      return get().list?.chats.find((chat) => chat.chatId === get().inHand) ?? null
    },

    async goOn() {
      const head = history.chatInHand()
      if (!head || goingOnNow) return
      goingOnNow = true
      try {
        const opens = goingOn(head, history.stage(), get().diagrams).opens
        if (opens && !(await openDiagramOf(head))) return
        // Its diagram was opened in a tab that had this very chat open for it: the chat is on the stage.
        if (opens && history.stage().chatId === head.chatId) return void deps.shown()
        // Asked of the stage as it is now: a diagram that opened late may find another one there.
        if (goingOn(head, history.stage(), get().diagrams).why !== null) return
        if (await deps.agent.takeUp(head.chatId)) deps.shown()
        // The server has the chat no more: the list says what is there now.
        else await fetchList()
      } finally {
        goingOnNow = false
      }
    },

    ask(asking) {
      if (!asking) set({ asking: false, askingAll: false })
      else if (history.chatInHand()) set({ asking: true, askingAll: false, told: null })
    },

    askAll() {
      if (get().list?.chats.length) set({ asking: false, askingAll: true, told: null })
    },

    tell(says) {
      set({ told: { says, tone: 'ok' } })
    },

    async deleteInHand() {
      const head = history.chatInHand()
      if (!head) return
      const { chatId } = head
      const at = history.rows().findIndex((row) => rowId(row) === chatId)
      await deps.api.forgetChat(chatId)
      // The client's delete ends quietly however it went: the list says whether the chat is gone.
      const list = await fetchList(at)
      if (!list) return
      if (!list.chats.some((chat) => chat.chatId === chatId)) deps.agent.dropped([chatId])
      else if (get().inHand === chatId) set({ told: { says: NOT_DELETED, tone: 'danger' } })
    },

    async deleteAll() {
      const before = get().list?.chats.map((chat) => chat.chatId) ?? []
      if (before.length === 0) return
      await deps.api.forgetChats()
      // As after the delete of one: the list says what is gone.
      const list = await fetchList()
      if (!list) return
      const still = new Set(list.chats.map((chat) => chat.chatId))
      // With nothing kept any more, also a chat the page holds that the server never kept.
      deps.agent.dropped(still.size === 0 ? 'all' : before.filter((chatId) => !still.has(chatId)))
      const stayed = before.filter((chatId) => still.has(chatId)).length
      if (stayed > 0) set({ told: { says: notAllDeleted(stayed), tone: 'danger' } })
    },
  }

  return history
}
