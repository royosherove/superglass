import os from 'node:os'

/**
 * How many pictures the server makes at a time, and the line they wait in. Each is made in a browser of its own: the
 * pages of one browser are drawn by one process of it, one after the other, and four of them took nearly as long as
 * four in turn.
 */

/** The most pictures at a time, however large the computer is. */
export const PAGES_AT_MOST = 4

/**
 * What a browser takes while it makes one picture: its processors, and its memory in bytes. Measured on four
 * processors with no graphics card: eight pictures took 133 seconds one at a time, 86 two at a time and 41 four at
 * a time; the browsers held 0.7 GB, 1.1 GB and 1.9 GB together. A large drawing takes more.
 */
const PAGE_TAKES = { processors: 1, memory: 1024 ** 3 }

/** What this process may use. */
export interface RoomOfProcess {
  processors: number
  /** In bytes. */
  memory: number
}

/** How many pictures are drawn at a time in this room: one at the least, `PAGES_AT_MOST` at the most. Pure. */
export function pagesIn({ processors, memory }: RoomOfProcess): number {
  return Math.max(1, Math.min(PAGES_AT_MOST, Math.floor(processors / PAGE_TAKES.processors), Math.floor(memory / PAGE_TAKES.memory)))
}

/**
 * What this process may use now. A container that is given less than its computer has is counted by what it is
 * given: Node reads its share of the processors, and its bound of memory is asked beside what the computer has
 * free. macOS counts as free only what nothing has touched, so there half of the computer's memory stands for it.
 */
export function roomOfProcess(): RoomOfProcess {
  const free = process.platform === 'darwin' ? os.totalmem() / 2 : os.freemem()
  // 0 where no bound is known, and a number past every computer where there is none.
  const bound = process.constrainedMemory()
  return { processors: os.availableParallelism(), memory: bound > 0 ? Math.min(bound, free) : free }
}

/**
 * The line of the exports that a browser makes. They begin in the order in which they were asked: one that goes
 * `beside` others begins as soon as fewer than `most()` are being made, and one that does not (a film) waits
 * until none is and has the browser to itself.
 */
export class PageLine {
  private readonly most: () => number
  private readonly waiting: Array<{ beside: boolean; begin: () => void }> = []
  private made = 0
  private alone = false

  constructor(most: () => number) {
    this.most = most
  }

  /** How many exports wait for their turn. */
  get waits(): number {
    return this.waiting.length
  }

  /** What `work` comes to, begun when its turn has come. `left`: whoever asked gives its place up, with the reason, while it waits. */
  run<Made>(beside: boolean, work: () => Promise<Made>, left?: AbortSignal): Promise<Made> {
    return new Promise<Made>((resolve, reject) => {
      const giveUp = (): void => {
        const at = this.waiting.indexOf(waits)
        if (at < 0) return
        this.waiting.splice(at, 1)
        reject(left?.reason)
        this.next()
      }
      const begin = (): void => {
        left?.removeEventListener('abort', giveUp)
        this.made += 1
        this.alone = !beside
        void work()
          .then(resolve, reject)
          .finally(() => {
            this.made -= 1
            this.alone = false
            this.next()
          })
      }
      const waits = { beside, begin }
      this.waiting.push(waits)
      if (left?.aborted) giveUp()
      else left?.addEventListener('abort', giveUp, { once: true })
      this.next()
    })
  }

  private next(): void {
    for (let first = this.waiting[0]; first !== undefined; first = this.waiting[0]) {
      if (this.made > 0 && (this.alone || !first.beside || this.made >= this.most())) return
      this.waiting.shift()
      first.begin()
    }
  }
}
