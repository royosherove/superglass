import { create } from 'zustand'
import { LONGEST_FOUND_ID } from '../../api/fields'

/** Where a run came from: the server's three words, for the command line, a page of the app and any other program. */
const FROM = ['command', 'page', 'other'] as const

/** A run that the server says is at work: its chat, its diagram, where it came from and when it began, by this tab's clock. */
export interface Told {
  chat: string
  diagram: string
  from: (typeof FROM)[number]
  began: number
}

/** The most runs that a news may hold: a longer list is not the server's. */
const MOST = 32

/** A chat's id, as the server takes one (server/agent/kept.ts). */
const CHAT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

const isFrom = (value: unknown): value is Told['from'] => (FROM as readonly unknown[]).includes(value)

/** A start that differs by less from the known one is the same run's: the server's clock and the wire move it by a moment. */
const SAME_RUN_MS = 2000

/** The longest that a run can have lasted: a year. A larger number is no time that a clock can say, and no news. */
const LONGEST_RUN_MS = 366 * 86_400_000

/** How long the list stands after the stream was lost: the page tries again sooner than that. */
export const LOST_AFTER_MS = 5000

/** Who is at work, as the server last said it. Empty on a tab that no server has told anything. */
export const useTold = create<{ runs: readonly Told[] }>(() => ({ runs: [] }))

let empties: ReturnType<typeof setTimeout> | null = null

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** One run of a news, held to its shape; null for anything else. Nothing of it is kept but its two ids, where it came from and its start. */
function toldOf(entry: unknown, now: number): Told | null {
  if (!isRecord(entry)) return null
  const { chat, diagram, from, for: ran } = entry
  if (typeof chat !== 'string' || !CHAT_ID.test(chat)) return null
  if (typeof diagram !== 'string' || diagram.length === 0 || diagram.length > LONGEST_FOUND_ID) return null
  if (!isFrom(from) || typeof ran !== 'number' || !Number.isFinite(ran) || ran < 0 || ran > LONGEST_RUN_MS) return null
  return { chat, diagram, from, began: now - ran }
}

/** The runs of a news; null for a news that is not a list of at most `MOST` runs, each of its shape. */
function read(data: string, now: number): Told[] | null {
  let news: unknown
  try {
    news = JSON.parse(data)
  } catch {
    return null
  }
  const list = isRecord(news) ? news.at : null
  if (!Array.isArray(list) || list.length > MOST) return null
  const runs = list.map((entry) => toldOf(entry, now))
  return runs.every((run) => run !== null) ? runs : null
}

/**
 * The server's news of who is at work, as an event stream brought it: always the whole list, which replaces
 * what was known. A news of any other shape changes nothing and throws nothing.
 */
export function agentsNews(data: string): void {
  const runs = read(data, Date.now())
  if (runs === null) return
  if (empties !== null) clearTimeout(empties)
  empties = null
  const known = useTold.getState().runs
  const next = runs.map((run) => known.find((was) => was.chat === run.chat && was.diagram === run.diagram && was.from === run.from && Math.abs(was.began - run.began) < SAME_RUN_MS) ?? run)
  if (next.length !== known.length || next.some((run, at) => run !== known[at])) useTold.setState({ runs: next })
}

/** The stream that brings the news was lost: what was known stands for `LOST_AFTER_MS`, then nobody is known to be at work until the next news. */
export function agentsNewsLost(): void {
  if (empties !== null) return
  empties = setTimeout(() => {
    empties = null
    if (useTold.getState().runs.length > 0) useTold.setState({ runs: [] })
  }, LOST_AFTER_MS)
}
