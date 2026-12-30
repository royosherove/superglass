import { create } from 'zustand'
import { loadMayShow, updateCardDue } from './due'
import type { LoadFacts } from './due'
import { notHeardYet, readNews } from './news'
import type { News } from './news'

/**
 * What the page knows of a newer version: the answer of its own server (`GET /api/update`), asked once as the
 * watch begins, once each time the page's own line to its server is back, and by two clocks. A server looks about
 * a minute after it starts, so the first answer of a page load that says it has not heard yet is asked after once
 * more, `ASK_AGAIN_MS` later. And a page that stays open asks again `ASK_EVERY_MS` after its last question, for
 * as long as it may show a card and shows none: the server looks once an hour, and answers from its memory. A
 * page that nobody sees asks nothing by a clock: what came due meanwhile is asked once, when it is looked at
 * again. Nothing is asked where no server answered, so a page of plain files makes no request that can fail.
 */

/** How long after an answer that says "not heard yet" the page asks once more, in milliseconds. */
export const ASK_AGAIN_MS = 90_000

/** How long after its last question a page with no card asks again, in milliseconds: ten minutes. */
export const ASK_EVERY_MS = 10 * 60_000

export interface UpdateNewsState {
  /** The card that is due: the first news of the page load, where the load may show it, until its cross. */
  card: News | null
}

export interface UpdateNewsDeps {
  /** May this page ask for a server without being asked to (a page of plain files may not). */
  mayAskServer: () => boolean
  /** The quiet question whether a Superglass server is there. `again`: asked anew, where the first question of a page reads what the page knows. */
  serverIsThere: (again: boolean) => Promise<boolean>
  /** `GET /api/update` as it came; null where nothing came that can be read. */
  readAnswer: () => Promise<unknown>
  /** Tells `heard` each time the page's own line to its server comes up or goes down; answers how to stop being told. */
  onLine: (heard: (up: boolean) => void) => () => void
  /** What this page load is, for the rule of one card a page load. */
  load: () => LoadFacts
  /** The version that the cross closed in this browser, and what keeps one. */
  skipped: () => string | null
  skip: (version: string) => void
  /** Runs `run` once, so many milliseconds from now; answers what calls that off. */
  later: (run: () => void, ms: number) => () => void
  /** Whether nobody sees the page now: its tab is behind another, or its window is put away. */
  hidden: () => boolean
  /** Tells `heard` each time the page is looked at again; answers how to stop being told. */
  onSeen: (heard: () => void) => () => void
}

export function createUpdateNews(deps: UpdateNewsDeps) {
  const store = create<UpdateNewsState>()(() => ({ card: null }))
  let asking: Promise<void> | null = null
  /** The last question found a server. */
  let found = false
  /** The line has gone down since it was last up. */
  let wasDown = false
  /** Read once, when the first answer has come: a page load that had another card stays without this one. */
  let load: LoadFacts | null = null
  /** The version closed in this page load: it holds where the browser can keep nothing. */
  let closed: string | null = null
  /** The one early question of a server that had not heard yet: not set yet, waited for (what calls it off), or asked. */
  let onceMore: 'unset' | 'asked' | (() => void) = 'unset'
  let watching = false
  /** What calls off the wait for the next question of a page that stays open. */
  let stopWaiting = (): void => undefined
  /** A question came due while nobody saw the page. */
  let missed = false

  /** A question that a clock brings: asked where the page is seen, and kept for when it is seen again. */
  const askByClock = (): void => {
    if (store.getState().card !== null) return
    if (deps.hidden()) missed = true
    else void ask()
  }

  /** The wait for the next question begins anew, where the page is watched, has a server and may still show a card. */
  const waitForNext = (): void => {
    stopWaiting()
    if (watching && found && store.getState().card === null && load !== null && loadMayShow(load)) stopWaiting = deps.later(askByClock, ASK_EVERY_MS)
  }

  /** No answer sets this clock twice, and the question that it asks sets none: where a card stands it is not asked. */
  const askOnceMore = (): void => {
    onceMore = deps.later(() => {
      onceMore = 'asked'
      askByClock()
    }, ASK_AGAIN_MS)
  }

  /** The first news of a page load is the card, and it stays as it is until its cross: a later answer neither changes it nor takes it away. */
  const take = (answer: unknown): void => {
    load ??= deps.load()
    if (onceMore === 'unset' && notHeardYet(answer)) askOnceMore()
    if (store.getState().card !== null) return
    const news = readNews(answer)
    if (news !== null && updateCardDue({ latest: news.latest, skipped: closed ?? deps.skipped(), ...load })) store.setState({ card: news })
  }

  /** One question; a second call while one is under way gets that one. `again`: the server is asked anew whether it is there, as every question but the first asks. */
  const ask = (again = true): Promise<void> => {
    missed = false
    asking ??= (async () => {
      found = deps.mayAskServer() && (await deps.serverIsThere(again))
      take(found ? await deps.readAnswer() : null)
    })().finally(() => {
      asking = null
      waitForNext()
    })
    return asking
  }

  /**
   * Begun by the card's door: one question now, and one each time the line is back after it was gone. The
   * line's first hello of a page load is no return: it asks only where the question of the load found no server.
   */
  const watch = (): (() => void) => {
    watching = true
    void ask(false)
    const unseen = deps.onSeen(() => {
      if (missed) void ask()
    })
    const unheard = deps.onLine((up) => {
      if (!up) {
        wasDown = true
        return
      }
      if (wasDown || !found) void ask()
      wasDown = false
    })
    return () => {
      watching = false
      unheard()
      unseen()
      stopWaiting()
      // A question that still waits on the clock is called off, and was not asked.
      if (typeof onceMore === 'function') {
        onceMore()
        onceMore = 'unset'
      }
    }
  }

  /** The cross: the card goes for good for the version that it shows. */
  const skip = (): void => {
    const { card } = store.getState()
    if (card === null) return
    closed = card.latest
    deps.skip(closed)
    store.setState({ card: null })
    waitForNext()
  }

  return { store, watch, skip }
}
