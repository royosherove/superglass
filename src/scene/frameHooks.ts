/**
 * WHERE A FRAME HOOK OF THE SCENE STANDS IN THE 3D LIBRARY'S LIST, WITHOUT A SORT.
 *
 * What the library does (@react-three/fiber, `subscribe` in its store): it keeps one list of every frame hook
 * of a stage, lowest priority first and, within a priority, in the order the hooks were mounted. Each time a
 * hook is mounted it pushes the hook onto the list and sorts the WHOLE list. Each time a hook is unmounted it
 * filters the whole list for the hooks that are not that one.
 *
 * Why that costs a large drawing: a drawing of a thousand shapes and a thousand connectors mounts six thousand
 * hooks, so the list is sorted six thousand times while it grows to six thousand hooks. The work grows by the
 * square of the drawing, and it was a quarter of the time such a drawing took to open. A drawing that leaves the
 * stage pays the same way: every hook that goes asks every hook that is still there.
 *
 * What this file does: the sort is stable and the list is in order before the hook comes, so the sort leaves
 * the new hook after the last hook of its own or a lower priority. This puts it there. Every hook stands where
 * the library would have it, and a frame walks the library's own list as before. A hook that goes is found by
 * its own entry, and the new list is one copy of the old without it.
 *
 * READ THIS FILE AGAIN AT EVERY NEW VERSION OF THE LIBRARY. It stands over `internal.subscribe`, a field of
 * the stage's store that the library does not promise to keep. Where the field is not what this file expects,
 * the file lays nothing and the library's own way stays. frameHooks.test.tsx holds the list against the
 * installed library's own `subscribe`, hook for hook, and names the version it was held against.
 */
import { useStore } from '@react-three/fiber'
import type { RootState, RootStore } from '@react-three/fiber'
import type { ReactNode } from 'react'

type Internal = RootState['internal']
type Subscribe = Internal['subscribe']

/**
 * The library's `subscribe` to the letter but for the sort and the filter, because a frame may be walking the
 * list while a hook comes or goes: a hook that comes changes the list in place, a hook that goes leaves the
 * walked list whole and makes a new one. `own` is the library's function, for a list that is no longer one.
 */
export function subscribeInPlace(root: RootStore, own: Subscribe): Subscribe {
  return (ref, priority, store) => {
    const internal = root.getState().internal
    const hooks: unknown = internal?.subscribers
    if (!Array.isArray(hooks)) return own(ref, priority, store)
    // A hook above nought draws the scene itself: the library counts those and then draws nothing by itself.
    const draws = priority > 0 ? 1 : 0
    internal.priority += draws
    let at = hooks.length
    while (at > 0 && hooks[at - 1].priority > priority) at--
    const hook = { ref, priority, store }
    hooks.splice(at, 0, hook)
    return () => {
      // A stage that was closed has given its list up.
      const left = root.getState().internal
      if (!left?.subscribers) return
      left.priority -= draws
      const where = left.subscribers.indexOf(hook)
      if (where >= 0) left.subscribers = left.subscribers.toSpliced(where, 1)
    }
  }
}

/** One function a stage: a hook that is handed another `subscribe` when it renders again would leave its place. */
const laid = new WeakMap<RootStore, Subscribe>()

/**
 * Round everything a stage draws: every frame hook under it is put in its place without a sort. A hook reads
 * the stage's `subscribe` as it renders, so this lays its own while it renders, before any child does.
 */
export function HooksKeepTheirPlace({ children }: { children: ReactNode }): ReactNode {
  const store = useStore()
  const internal: Partial<Internal> | undefined = store.getState().internal
  if (internal && typeof internal.subscribe === 'function' && Array.isArray(internal.subscribers)) {
    let subscribe = laid.get(store)
    if (!subscribe) {
      subscribe = subscribeInPlace(store, internal.subscribe)
      laid.set(store, subscribe)
    }
    internal.subscribe = subscribe
  }
  return children
}
