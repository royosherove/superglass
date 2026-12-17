/** The place of one message among those on their way to a turn. */
export interface Place {
  /** Holds a place for the message. Asked twice it holds one. */
  take(): void
  /** Gives the place back. Asked of a message that holds none it does nothing. */
  leave(): void
}

/**
 * The messages on their way to a turn. A turn counts as running only after the files of its message were read,
 * so the count of running turns alone refuses no message before that. A message with files holds a place from
 * before its files are read until it is answered or its turn runs, and the places count with the running turns.
 */
export interface OnTheirWay {
  /** How many messages hold a place now. */
  count(): number
  /** Runs `handle` with the place of one message, and gives the place back however `handle` ends. */
  during<T>(handle: (place: Place) => Promise<T>): Promise<T>
}

export function messagesOnTheirWay(): OnTheirWay {
  let count = 0
  return {
    count: () => count,
    async during(handle) {
      let held = false
      const place: Place = {
        take: () => {
          if (!held) count += 1
          held = true
        },
        leave: () => {
          if (held) count -= 1
          held = false
        },
      }
      try {
        return await handle(place)
      } finally {
        place.leave()
      }
    },
  }
}
