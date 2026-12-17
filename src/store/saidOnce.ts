import { messageLife, useUI } from './uiStore'

/*
 * THE RULE OF A SENTENCE THAT IS SAID ONCE IN A BROWSER. Such a sentence is said as every message is, and it
 * counts as said once it has lived its life on the screen: one that newer messages or the person took down
 * sooner stays owed and is said at the next occasion. Never two of it are up, and none is said while presenting.
 * Who says such a sentence keeps what is their own: its words, its occasion and where the browser keeps it as said.
 */

/** How often one sentence is raised in one loading of the page: after that it is owed to the next loading. */
const MOST_TIMES = 3

/** How long before the end of its life a sentence is asked whether it is still up, in milliseconds. */
const BEFORE_ITS_END = 100

/**
 * The rule for the sentences of one file, each named by a key: it counts how often each was raised in this
 * loading of the page and knows which are up, as far as their own timers know.
 */
export function saidOnceRule<Key>(): {
  /** Whether the sentence may be raised now. Whether the browser keeps it as said is the asker's own question. */
  owed: (key: Key) => boolean
  /** Raises the sentence as a message, and calls `keep` if it is still up near the end of its life. */
  raise: (key: Key, sentence: string, keep: () => void) => void
} {
  const raised = new Map<Key, number>()
  const up = new Set<Key>()
  return {
    owed: (key) => !up.has(key) && (raised.get(key) ?? 0) < MOST_TIMES && !useUI.getState().presenting,
    raise: (key, sentence, keep) => {
      raised.set(key, (raised.get(key) ?? 0) + 1)
      up.add(key)
      useUI.getState().toast(sentence)
      setTimeout(() => {
        up.delete(key)
        if (useUI.getState().toasts.some((toast) => toast.message === sentence)) keep()
      }, messageLife(sentence) - BEFORE_ITS_END)
    },
  }
}
