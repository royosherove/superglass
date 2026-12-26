/*
 * The rest between two lists of view actions of the stream of a diagram (./sync.ts). Behind a list during which
 * a run was tried the page lets the thread go once, where it is seen waits for one frame (a tenth of a second
 * at the most) and lets the thread go once more, before it takes the next thing of its stream: a key or a
 * command of the person is taken between two lists. What the stream brings
 * meanwhile is laid aside whole and heard again in its order, one in a turn of its own of the thread, so each
 * is judged as a thing that arrives at that moment. Nothing of the person is laid aside, nothing is counted
 * over lists and nothing is kept: what is laid aside ends with the session.
 */

/** How long a page that is seen waits for a frame that does not come, in thousandths of a second. */
export const FRAME_BOUND_MS = 100

export interface BetweenLists {
  /** Hears at once what the stream brought, or lays it aside while a rest stands or something laid aside is not heard yet. */
  arrives(hear: () => void): void
  /** The rest behind a list: one turn of the thread and, on a page that is seen and draws, one frame with a turn behind it. */
  rest(): Promise<void>
  /** Hears what was laid aside, one in a turn of its own of the thread, until a rest stands again. */
  hearOn(): void
  /** The session ends: the rest is let go at once and what was laid aside is dropped. */
  end(): void
}

/** True for a page that the person sees and that draws frames: a page in the background draws none. */
const draws = (): boolean => document.visibilityState === 'visible' && typeof requestAnimationFrame === 'function'

/** The rest of one session and what its stream brought meanwhile. */
export function betweenLists(): BetweenLists {
  const aside: Array<() => void> = []
  /** What is waited for at this moment, each by the call that ends its wait. */
  const waits = new Set<() => void>()
  let resting = false
  let hearing = false
  let ended = false

  /** Waits for what `asks` asks for; `asks` answers what takes the asking back. Past the end of the session nothing is asked. */
  const waitFor = (asks: (came: () => void) => () => void): Promise<void> =>
    new Promise((resolve) => {
      if (ended) return resolve()
      const letGo = (): void => {
        if (!waits.delete(letGo)) return
        takeBack()
        resolve()
      }
      waits.add(letGo)
      const takeBack = asks(letGo)
    })

  /** One turn of the thread by a message of a channel of the page: no timer, which a page in the background is given once a second or rarer. */
  const turn = (): Promise<void> =>
    waitFor((came) => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = came
      port2.postMessage(null)
      return () => port1.close()
    })

  /** One frame of the page, or the bound where none comes. */
  const frame = (): Promise<void> =>
    waitFor((came) => {
      const asked = requestAnimationFrame(came)
      const bound = setTimeout(came, FRAME_BOUND_MS)
      return () => {
        cancelAnimationFrame(asked)
        clearTimeout(bound)
      }
    })

  const hearOn = (): void => {
    if (hearing || resting || aside.length === 0) return
    hearing = true
    void turn().then(() => {
      hearing = false
      if (resting) return
      try {
        aside.shift()?.()
      } catch (error) {
        console.error('What the stream of the diagram brought could not be heard', error)
      }
      hearOn()
    })
  }

  return {
    arrives(hear) {
      if (!ended && (resting || aside.length > 0)) aside.push(hear)
      else hear()
    },
    async rest() {
      resting = true
      try {
        await turn()
        if (!draws()) return
        // A list that is taken inside the callback of a frame runs before that frame is painted: one turn more.
        await frame()
        await turn()
      } finally {
        resting = false
      }
    },
    hearOn,
    end() {
      ended = true
      aside.length = 0
      for (const letGo of [...waits]) letGo()
    },
  }
}
