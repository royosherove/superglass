import { EventEmitter } from 'node:events'
import { successorOf } from '../handOver'
import type { Channel, Started, StartedAs, Successor } from '../handOver'

/** A successor of a server for the tests of a hand-over: it lives in the process of the test, and starts no other. */

/** The end of a channel that one side holds; what it sends arrives at the other side. */
export class End extends EventEmitter {
  connected = true
  other: End | undefined
  send(message: unknown): void {
    // As Node's own: nothing is sent where nobody holds the other end.
    if (!this.connected) throw new Error('Channel closed')
    setImmediate(() => this.other?.emit('message', message))
  }
  disconnect(): void {
    for (const end of [this, this.other]) {
      if (!end?.connected) continue
      end.connected = false
      end.emit('disconnect')
    }
  }
}

export interface StandIn {
  start: (as: StartedAs, word: string) => Started
  /** The words of the successors that were started. */
  words: string[]
  /** How often one was asked to end, and how often one was ended by force. */
  asked: () => number
  forced: () => number
}

/** A successor in this process: `plays` is what it does with its side of the channel, and `gone` ends its process, by a signal where one is named. Its process is this one, unless `pid` says another, and `whenAsked` is what it does when it is asked to end: it ends, unless a row says another. */
export function standIn(plays: (side: Successor, gone: (signal?: NodeJS.Signals) => void) => Promise<void> | void, { pid = process.pid, whenAsked = (gone) => gone() }: { pid?: number; whenAsked?: (gone: () => void) => void } = {}): StandIn {
  const words: string[] = []
  let [asked, forced] = [0, 0]
  return {
    words,
    asked: () => asked,
    forced: () => forced,
    start: (_as, word) => {
      words.push(word)
      const [near, far] = [new End(), new End()]
      ;[near.other, far.other] = [far, near]
      let sayGone = (_signal: NodeJS.Signals | null): void => undefined
      const gone = new Promise<NodeJS.Signals | null>((resolve) => (sayGone = resolve))
      const over = (signal: NodeJS.Signals | null = null): void => {
        near.disconnect()
        sayGone(signal)
      }
      setImmediate(() => void Promise.resolve(plays(successorOf(word, far as unknown as Channel), over)).catch(() => over()))
      return {
        pid,
        tell: (message) => void (near.connected && near.send(message)),
        hear: (heard) => void near.on('message', heard),
        gone,
        askToEnd: () => {
          asked += 1
          whenAsked(over)
        },
        end: () => {
          forced += 1
          over()
        },
        leave: () => undefined,
      }
    },
  }
}
