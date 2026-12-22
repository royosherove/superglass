import { create } from 'zustand'
import { agentApi } from '../../remote/agent'
import type { AgentStyleGuide } from '../../remote/agent'
import { STYLE_CHANGED_SINCE } from './agentStyleWords'

/** A keep that the server did not take. */
export interface StyleRefusal {
  /** The text that was not kept: what the field held; null where the app's own was asked back over no typed text. */
  text: string | null
  /** Why, in a sentence that begins with "Not kept". */
  says: string
  /** What the server held, as far as the page knew, when the keep was refused. */
  stood?: string
  /** Settings has closed over it since: a person who closed without the text is not asked about it again. */
  closedOver?: boolean
  /** The server holds another text than it did then: which of the two stays is the person's to choose. */
  changed?: boolean
}

/**
 * The agent's style guide as Settings knows it: what the server holds, and the text of a person that the server
 * does not hold: typed and not sent yet, on its way, or refused. It is held here while the page lives, in no
 * drawing and no store of the browser, so that the part of Settings (./AgentStylePart.tsx) can go from the
 * page and come back without the text: a text that was not kept is in the field whenever Settings opens.
 */
export interface StyleHeld {
  /** What the server holds, once it has answered. */
  server: AgentStyleGuide | null
  /** What a person typed that the server does not hold; null where the field shows the server's text. */
  draft: string | null
  /** The last keep that the server did not take, until it takes one. */
  refusal: StyleRefusal | null
  /**
   * The keep that the server has not answered yet, and its text: asked for the same text, it is the same keep.
   * Past its bound it was said to be not kept, and its request may still end. `over`: the draft that stood in
   * the field when it was asked for last.
   */
  onItsWay: { text: string | null; kept: Promise<boolean>; over: string | null; pastBound?: boolean } | null
  /** The text of every keep that the server has not answered yet, the oldest first: one that is taken late is the file after all. */
  out: readonly (string | null)[]
  /** How many keeps were sent: each has its number. */
  sent: number
  /** The number of the newest keep whose answer was taken. An answer older than it is not: the newer stands. */
  taken: number
  /** The text that Settings closed over stood in sight, in its field, since Settings opened last and the server said what it holds. */
  seen: boolean
  /**
   * What a closing of this opening of Settings asked the server before it sent the held text again, and whether
   * Settings may close: a later closing of the opening gets the same answer. Null until one asks.
   */
  asking: Promise<boolean> | null
  /** That asking is out: the server has not said yet what it holds, and nothing is sent meanwhile. */
  askingOut: boolean
}

export const useStyleHeld = create<StyleHeld>(() => ({ server: null, draft: null, refusal: null, onItsWay: null, out: [], sent: 0, taken: 0, seen: false, asking: null, askingOut: false }))

/** How long the server may take over a keep before the text is said to be not kept yet. */
export const KEEP_BOUND_MS = 5_000

/** Said where the server has not answered a keep within the bound; its answer is still taken when it comes. */
export const NOT_KEPT_YET = 'Not kept yet. The app’s server has not answered.'

/** The draft is the very text that the server refused last. */
export function draftRefused({ draft, refusal }: Pick<StyleHeld, 'draft' | 'refusal'>): boolean {
  return draft !== null && refusal?.text === draft
}

/** The part says that the server holds another text than when the draft was refused: which of the two stays is the person's to choose, until they do. */
export function choiceStands(held: Pick<StyleHeld, 'draft' | 'refusal'>): boolean {
  return draftRefused(held) && held.refusal?.changed === true
}

/** A keep is on its way and the server may still answer it within the bound: the choice rests until it has, or the bound passes. */
export function keepInBound({ onItsWay }: Pick<StyleHeld, 'onItsWay'>): boolean {
  return onItsWay !== null && !onItsWay.pastBound
}

/**
 * "Keep what is there now" rests as "Keep mine" does, and also while a keep of the very text of the draft is
 * still out, the newest keep or an older one: taken late, that keep makes the typed text the file after all.
 */
export function keepThereRests(held: Pick<StyleHeld, 'draft' | 'onItsWay' | 'out'>): boolean {
  return keepInBound(held) || (held.draft !== null && held.out.includes(held.draft))
}

/**
 * The app's own text was asked back over the text that is the draft still, and that keep is out, within its
 * bound or past it: nothing sends the draft behind it, and the keep taken, the draft goes. A draft that differs
 * was typed after the last press: a new text, which stays when that keep is taken and is sent as any typed
 * text is.
 */
export function ownAskedOverDraft({ draft, onItsWay }: Pick<StyleHeld, 'draft' | 'onItsWay'>): boolean {
  return draft !== null && onItsWay?.text === null && onItsWay.over === draft
}

/**
 * A closing of Settings may send the text that an earlier closing left unkept: the person had it in sight
 * since Settings opened, and the server held what it held when the text was refused. The closing asks the
 * server once more before it sends (`sendAgainOverWhatStood`).
 */
export function closingSendsAgain({ refusal, seen }: Pick<StyleHeld, 'refusal' | 'seen'>): boolean {
  return refusal?.closedOver === true && seen && !refusal.changed
}

/**
 * The refusal knows what the server held when the draft was refused, and the server says that very text now, as
 * the whole of what its file holds: of a file that is longer than the bound or no plain text it tells another
 * text than the file's, and names the problem.
 */
function standsAsRefused({ refusal, server }: Pick<StyleHeld, 'refusal' | 'server'>): boolean {
  return refusal?.stood !== undefined && refusal.stood === server?.text && server.problem === undefined
}

/**
 * Asks the server for its text, and answers whether the answer was taken. A draft that says the same is none.
 * The answer is not taken where a keep was answered since it was asked: that answer says what the server holds
 * now. Where the server holds another text than it did when the draft that Settings closed over was refused,
 * the refusal says so from then on.
 */
function askStyle(): Promise<boolean> {
  const { taken } = useStyleHeld.getState()
  return agentApi.style().then((server) => {
    if (useStyleHeld.getState().taken !== taken) return false
    useStyleHeld.setState((held) => {
      if (held.draft === server.text) return { server, draft: null, refusal: null }
      const { refusal } = held
      const changedSince = draftRefused(held) && refusal?.closedOver && refusal.stood !== undefined && refusal.stood !== server.text
      return changedSince ? { server, refusal: { ...refusal, says: `Not kept. ${STYLE_CHANGED_SINCE}`, changed: true } } : { server }
    })
    return true
  })
}

/** Settings opens and reads what the server holds. What a closing of the opening before it asked and has not heard yet sends nothing any more. */
export function readStyle(): Promise<void> {
  useStyleHeld.setState({ asking: null, askingOut: false })
  return askStyle().then(() => undefined)
}

/** The held text was in sight in its field: a closing of this opening may send it. */
export function styleSeen(): void {
  useStyleHeld.setState({ seen: true })
}


/** Nothing is unkept and nothing on its way: nothing is held, and Settings reads the server anew when it opens. */
export function forgetStyle(): void {
  useStyleHeld.setState(({ sent, taken, out }) => ({ ...useStyleHeld.getInitialState(), sent, taken, out }))
}

/** A person changed the field: what differs from the server's text is a draft. */
export function styleTyped(text: string): void {
  useStyleHeld.setState(({ server }) => ({ draft: text === server?.text ? null : text }))
}

/** The texts of the keeps that are out, less one keep of this text: it has its answer. */
function oneLess(out: StyleHeld['out'], text: string | null): StyleHeld['out'] {
  const at = out.indexOf(text)
  return out.filter((_, each) => each !== at)
}

/**
 * Has the server make the style guide this text (null: the app's own) and answers whether it is kept. A text
 * that the server refuses, or does not answer for within the bound, stays the draft and is said to be not kept.
 * `chosen`: a person chose this text over the other one that the server holds, and does not wait for an older
 * keep of it that passed its bound: the server is asked once more. The keep that is on its way, asked for
 * again, is over the draft of this asking.
 */
export function keepStyle(text: string | null, chosen = false): Promise<boolean> {
  const held = useStyleHeld.getState()
  if (held.onItsWay?.text === text && (keepInBound(held) || !chosen)) {
    if (held.onItsWay.over !== held.draft) useStyleHeld.setState({ onItsWay: { ...held.onItsWay, over: held.draft } })
    return held.onItsWay.kept
  }
  const nth = held.sent + 1
  const kept = new Promise<boolean>((answer) => {
    const latest = (): boolean => useStyleHeld.getState().onItsWay?.kept === kept
    const refuse = (says: string): void => {
      // Where a later keep is on its way, what is said of the text is that keep's to say. The app's own asked
      // back over a typed text and refused: the text in the field is the one that is not kept. While the choice
      // over a changed text stands, only the person's own choice ends it: any other keep that is refused says
      // its sentence and leaves what the refusal knows of the change. Nothing is said of a text that the server
      // is known to hold: an older keep of it was taken meanwhile.
      if (latest() && useStyleHeld.getState().server?.text !== text)
        useStyleHeld.setState((held) => {
          const { draft, server, refusal } = held
          return { refusal: refusal && !chosen && choiceStands(held) ? { ...refusal, says } : { text: text ?? draft, says, stood: server?.text } }
        })
      answer(false)
    }
    const bound = setTimeout(() => {
      useStyleHeld.setState(({ onItsWay }) => (onItsWay?.kept === kept ? { onItsWay: { ...onItsWay, pastBound: true } } : {}))
      refuse(NOT_KEPT_YET)
    }, KEEP_BOUND_MS)
    const answered = (): void => {
      clearTimeout(bound)
      useStyleHeld.setState(({ onItsWay, out }) => ({ onItsWay: onItsWay?.kept === kept ? null : onItsWay, out: oneLess(out, text) }))
    }
    agentApi.setStyle(text).then(
      (server) => {
        // What was typed on since the text was sent stays the draft, and what a later keep was told of another
        // text stays said: a refusal of this very text goes, since the server holds it now, and so does any
        // refusal where no draft is left: the field then shows the text of the file. The app's own text taken
        // drops the draft that its last press was over, and only while no keep was sent after it: a later keep
        // of the draft has its say, and a text typed after the press was not put away by it.
        if (nth > useStyleHeld.getState().taken)
          useStyleHeld.setState((now) => {
            const { draft, refusal } = now
            const left = (latest() && ownAskedOverDraft(now)) || draft === text || draft === server.text ? null : draft
            return { server, taken: nth, draft: left, refusal: latest() || refusal?.text === text || left === null ? null : refusal }
          })
        answered()
        answer(true)
      },
      (error: unknown) => {
        refuse(`Not kept. ${error instanceof Error ? error.message : String(error)}`)
        answered()
      },
    )
  })
  useStyleHeld.setState(({ out }) => ({ onItsWay: { text, kept, over: held.draft }, sent: nth, out: [...out, text] }))
  return kept
}

/**
 * A press on "Keep mine", asked of the holder as it is at the press and not as the page drew it last: while the
 * choice stands and no keep rests it, the typed text is sent as the person's choice.
 */
export function chooseMine(): void {
  const held = useStyleHeld.getState()
  if (choiceStands(held) && !keepInBound(held)) void keepStyle(held.draft, true)
}

/** A press on "Keep what is there now", asked likewise: the typed text goes, and nothing is sent. */
export function chooseThere(): void {
  const held = useStyleHeld.getState()
  if (choiceStands(held) && !keepThereRests(held)) useStyleHeld.setState({ draft: null, refusal: null })
}

/**
 * A closing that may send the held text again (`closingSendsAgain`) asks the server first what it holds now,
 * once in an opening of Settings and for no longer than a keep may take, and answers whether Settings may
 * close. The server holds what it held when the text was refused: the text is sent once, and Settings may
 * close whatever the answer (the person closed without it already). It holds another text: nothing is sent,
 * the refusal says so, and Settings stays for the person to choose. It holds the typed text, does not say what
 * it holds, or says so late: nothing is sent and Settings may close. The text was refused anew while the server
 * was asked, over what the page knew before the answer, and that is not what the server holds now: nothing is
 * sent, Settings may close, and the next opening says that the file changed. The server names a problem with
 * its file: nothing is sent, Settings may close, and the text stays held. The app's own text was asked back
 * over the text meanwhile (`ownAskedOverDraft`): nothing is sent, and Settings may close as that keep answers.
 * A closing while the server is asked, or after it, gets the same answer and asks no more.
 */
export function sendAgainOverWhatStood(): Promise<boolean> {
  const { asking, draft: text } = useStyleHeld.getState()
  if (asking) return asking
  const mine = new Promise<boolean>((mayClose) => {
    let late = false
    /** The asking is out no longer: by its answer, its failure or its bound. Where Settings opened again since, that opening says what is out. */
    const heard = (): void => {
      if (useStyleHeld.getState().asking === mine) useStyleHeld.setState({ askingOut: false })
    }
    const bound = setTimeout(() => {
      late = true
      heard()
      mayClose(true)
    }, KEEP_BOUND_MS)
    askStyle().then(
      (taken) => {
        clearTimeout(bound)
        heard()
        const now = useStyleHeld.getState()
        if (late || !taken || now.asking !== mine || now.draft !== text || !draftRefused(now)) return mayClose(true)
        if (now.refusal?.changed) return mayClose(false)
        if (!standsAsRefused(now)) return mayClose(true)
        if (now.onItsWay && ownAskedOverDraft(now)) return void now.onItsWay.kept.then(mayClose)
        void keepStyle(text).then(() => mayClose(true))
      },
      () => {
        clearTimeout(bound)
        heard()
        mayClose(true)
      },
    )
  })
  useStyleHeld.setState({ asking: mine, askingOut: true })
  return mine
}

/**
 * Keeps the draft before Settings closes, and answers whether Settings may; null where nothing is unkept. A
 * keep of the draft that is on its way is waited for, and so is a keep of the app's own text that was asked
 * back over the draft (`ownAskedOverDraft`): the draft is not sent behind it. A draft that was refused while
 * Settings stood is not sent again: the refusal is said again to who hears one.
 * A draft that Settings closed over before, and that was not in sight since Settings opened, is not sent and
 * nothing is said of it: Settings closes, the text stays held, and the file keeps what it holds. In sight, it
 * is sent once more only over what the server held then (`sendAgainOverWhatStood`); where the server was
 * found to hold another text, that is said again, and the person chooses.
 */
export function keepStyleDraft(): Promise<boolean> | null {
  const held = useStyleHeld.getState()
  if (held.draft === null) return null
  if (held.onItsWay && (held.onItsWay.text === held.draft || ownAskedOverDraft(held))) return held.onItsWay.kept
  if (!draftRefused(held) || !held.refusal) return keepStyle(held.draft)
  if (closingSendsAgain(held)) return sendAgainOverWhatStood()
  if (held.refusal.closedOver && !held.seen) return null
  useStyleHeld.setState({ refusal: { ...held.refusal } })
  return Promise.resolve(false)
}

/** Settings has gone from the page: the held text is in sight no longer. */
export function styleOutOfSight(): void {
  useStyleHeld.setState({ seen: false })
}

/** Settings has closed over the draft that the server refused: the text stays held, and is not asked about again. */
export function closedOverRefusal(): void {
  const { refusal } = useStyleHeld.getState()
  if (refusal) useStyleHeld.setState({ refusal: { ...refusal, closedOver: true } })
}

/** Tells a reader whenever a keep is refused, or a refusal is said again. The answer ends the telling. */
export function onStyleRefused(reader: () => void): () => void {
  return useStyleHeld.subscribe((now, was) => {
    if (now.refusal && now.refusal !== was.refusal && !now.refusal.closedOver) reader()
  })
}
