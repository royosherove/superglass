import { whenSaid } from '../../../model/whenSaid'
import type { AgentChatHead } from '../../../remote/agent'
import { askedText, endWords, isWorking } from '../chat'
import type { Chat } from '../chat'
import { AGENT_IS_WORKING, IS_OPEN, ofAnother, ofEarlierOne, ofOneGone, OPEN_NOW, rowFacts, STILL_WORKING, WORKING } from './words'

/**
 * The chat history as a list, pure: which chats stand under "This diagram" and which under the other diagrams,
 * the rows a person walks, what a row says, a kept chat as it is read, and whether it can be gone on with. The
 * server gives the chats in their order (the one touched last first); nothing here sorts.
 */

/** The diagram on the stage as a kept chat names one. */
export interface OnStage {
  /** The workspace diagram on the stage, or null. */
  diagram: string | null
  /** The own id of the diagram on the stage: its document's. */
  document: string
}

/**
 * How a kept chat stands to the diagram on the stage:
 * - here:    it is about that diagram
 * - earlier: it is about a diagram that had this one's place in the workspace before (it was deleted, and this
 *            one made under its name): the chat says the diagram file's own id, and this one's is another
 * - other:   it is about another workspace diagram
 * A chat that was kept before the server said that id is known by the workspace's id alone.
 */
export function aboutOf(head: Pick<AgentChatHead, 'diagram' | 'document'>, stage: OnStage): 'here' | 'earlier' | 'other' {
  if (head.diagram !== stage.diagram) return 'other'
  return head.document === undefined || head.document === stage.document ? 'here' : 'earlier'
}

export interface Groups {
  /** The chats about the workspace diagram on the stage. */
  here: AgentChatHead[]
  /** Every other chat: with no workspace diagram on the stage, all of them. */
  others: AgentChatHead[]
}

export function groupsOf(chats: readonly AgentChatHead[], stage: OnStage): Groups {
  const here = (chat: AgentChatHead): boolean => aboutOf(chat, stage) === 'here'
  return { here: chats.filter(here), others: chats.filter((chat) => !here(chat)) }
}

/** The workspace's diagrams: each id with the name it has now. */
export type Diagrams = ReadonlyMap<string, string>

/**
 * The chats with each one's diagram by the name it has now: a kept chat says the name its diagram had when it
 * was last touched. A chat about an earlier diagram keeps that name: the name of today is another diagram's.
 */
export function namedAsNow(chats: readonly AgentChatHead[], workspace: Diagrams | null, stage: OnStage): AgentChatHead[] {
  return chats.map((chat) => (aboutOf(chat, stage) === 'earlier' ? chat : { ...chat, diagramName: workspace?.get(chat.diagram) ?? chat.diagramName }))
}

/** What the arrows walk, top to bottom: a chat, or the row that opens and closes the other diagrams' chats. */
export type Row = { kind: 'chat'; head: AgentChatHead; other: boolean } | { kind: 'others'; count: number; open: boolean }

/** The id of the row "Other diagrams (n)": no chat has it (a chat's id is letters and digits). */
export const OTHERS_ROW = '(others)'

export const rowId = (row: Row): string => (row.kind === 'chat' ? row.head.chatId : OTHERS_ROW)

/** The rows in the order they stand: this diagram's chats, then the row of the other diagrams and, while it is open, their chats. */
export function rowsOf({ here, others }: Groups, othersOpen: boolean): Row[] {
  const chat = (other: boolean) => (head: AgentChatHead): Row => ({ kind: 'chat', head, other })
  if (others.length === 0) return here.map(chat(false))
  return [...here.map(chat(false)), { kind: 'others', count: others.length, open: othersOpen }, ...(othersOpen ? others.map(chat(true)) : [])]
}

/** The day and the hour of a stamp, for a row's tooltip: "24 Nov 2026, 07:10". Empty for a stamp that is no time. */
function dayAndHour(stamp: string): string {
  const at = new Date(stamp)
  if (stamp === '' || Number.isNaN(at.getTime())) return ''
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(at)
}

interface RowWords {
  /** The chat's first words: its name. */
  first: string
  /** When, how many questions, what answered; with the diagram's name in front for a chat of another diagram. */
  facts: string
  /** For a resting pointer: the first words whole, then the day and the hour. */
  whole: string
  /** What stands at the row's end: "open now", "working". */
  marks: string[]
}

/** What a chat's row says. `stageChat`: the id of the chat on the stage. */
export function rowWords(head: AgentChatHead, other: boolean, stageChat: string | null, now: Date = new Date()): RowWords {
  const touched = head.endedAt ?? head.startedAt
  return {
    first: head.first,
    facts: rowFacts(whenSaid(touched, now), head.turns, head.harnessName, other ? head.diagramName : null),
    whole: [head.first, dayAndHour(touched)].filter(Boolean).join('\n'),
    marks: [...(head.chatId === stageChat ? [OPEN_NOW] : []), ...(head.running ? [WORKING] : [])],
  }
}

/** One thing of a turn as it is read: what the agent said, the things it did (a line each), or how the turn ended. */
type ReadPart = { kind: 'said'; text: string } | { kind: 'did'; lines: string[] } | { kind: 'end'; text: string }

interface ReadTurn {
  key: string
  /** What the person asked; empty for a turn that was started elsewhere. */
  asked: string
  parts: ReadPart[]
}

/**
 * A kept chat as it is read: each turn in the order it came, what was asked, then what the agent said and did in
 * the order it happened, then how the turn ended where that needs a line. Every part is plain text.
 */
export function turnsToRead(chat: Chat): ReadTurn[] {
  return chat.turns.map((turn) => {
    const parts: ReadPart[] = []
    for (const item of turn.items) {
      if (item.type === 'activity') parts.push({ kind: 'did', lines: item.lines.map((entry) => entry.line) })
      else if (item.text.trim()) parts.push({ kind: 'said', text: item.text.trim() })
    }
    const end = isWorking(turn) ? STILL_WORKING : endWords(turn)
    if (end) parts.push({ kind: 'end', text: end })
    return { key: turn.key, asked: askedText(turn), parts }
  })
}

/**
 * How many questions at a kept chat's beginning are kept no more. The server keeps the last part of a long chat,
 * and every turn has its number: the first turn it gives says how many came before. 0 for a chat that is whole.
 */
export function questionsBefore(chat: Chat): number {
  const first = Number(chat.turns[0]?.id ?? 1)
  return Number.isInteger(first) && first > 1 ? first - 1 : 0
}

/** Where things stand on the stage, for whether a kept chat can be gone on with. */
export interface Stage extends OnStage {
  /** The chat of that diagram as this tab has it, or null. */
  chatId: string | null
  /** True while an agent works in it. */
  working: boolean
}

interface GoingOn {
  /** Why the chat cannot be gone on with in place, or null where it can. */
  why: string | null
  /** True where one press opens the chat's own diagram on this stage and goes on there. */
  opens: boolean
}

/**
 * Whether a kept chat can be gone on with: in place, a chat of the diagram on the stage that is not the one that
 * is open, while no agent works there; a chat of another diagram once that diagram is opened, unless the
 * workspace has it no more. With no list of the workspace's diagrams (`workspace` null) the press is offered,
 * and says so where it opens nothing. A chat about an earlier diagram is gone on with nowhere: the name it
 * knows opens the diagram that took that one's place. Going on never stops an agent.
 */
export function goingOn(head: Pick<AgentChatHead, 'chatId' | 'diagram' | 'document' | 'diagramName'>, stage: Stage, workspace: Diagrams | null): GoingOn {
  const about = aboutOf(head, stage)
  if (about === 'earlier') return { why: ofEarlierOne(head.diagramName), opens: false }
  if (about === 'other') {
    const gone = workspace !== null && !workspace.has(head.diagram)
    return gone ? { why: ofOneGone(head.diagramName), opens: false } : { why: ofAnother(head.diagramName), opens: true }
  }
  if (head.chatId === stage.chatId) return { why: IS_OPEN, opens: false }
  return { why: stage.working ? AGENT_IS_WORKING : null, opens: false }
}
