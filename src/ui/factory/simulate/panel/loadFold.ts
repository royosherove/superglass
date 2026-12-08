/**
 * The fold of "Load" in the Simulate tab (`Panel.tsx`), remembered for the session: the tab is taken away and
 * drawn again whenever another tab of the side panel is shown in between, and finds here what it had. It lives
 * outside the component so that it outlasts it, and so that it can be forgotten: a test that shares this module
 * with the tests before it starts from nothing, as a new session does.
 */
export const loadFold: {
  /** The person's fold or unfold of "Load". Null while the tab decides by the room there is. */
  choice: boolean | null
  /** What the tab last decided by itself, and the room and the document it decided it for: a tab that is drawn again in the same window keeps it. */
  auto: { open: boolean; room: number; doc: string } | null
  /** How tall "Load" was when it was last seen open: what unfolding it takes. */
  tall: number
} = { choice: null, auto: null, tall: 0 }

/** Forgets what the person chose and what the tab decided: the next tab that is drawn decides by the room there is, as the first one did. */
export function forgetLoadFold(): void {
  loadFold.choice = null
  loadFold.auto = null
  loadFold.tall = 0
}
