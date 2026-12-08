/**
 * The computer stays awake while presenting: the screen does not dim,
 * lock or sleep in front of a room while a speaker talks over one slide.
 *
 * The browser's Screen Wake Lock (`navigator.wakeLock.request('screen')`) keeps the display on for as long as the
 * page holds a lock and is visible. The browser lets go of the lock by itself when the tab is hidden (another
 * tab, another app, a minimised window); it is asked for again as the page comes back into sight, for as long as
 * presenting lasts. Where the browser has no wake lock, or refuses one (a page that is not secure, a battery
 * saver), presenting goes on as before: the screen sleeps as the system says.
 */

/** The part of the Screen Wake Lock API used here: a lock, and how it is given back. */
interface ScreenLock {
  released: boolean
  release(): Promise<void>
}

interface WakeLockApi {
  request(type: 'screen'): Promise<ScreenLock>
}

function wakeLockApi(): WakeLockApi | null {
  if (typeof navigator === 'undefined') return null
  return (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock ?? null
}

/**
 * Keeps the screen awake from now on, for one time of presenting. Returns what lets it sleep again: the lock is
 * given back and no longer asked for when the page comes back into sight.
 */
export function keepScreenAwake(): () => void {
  const api = wakeLockApi()
  if (!api) return () => {}
  let held: ScreenLock | null = null
  let over = false
  let asking = false

  const ask = (): void => {
    if (over || asking || (held && !held.released) || document.visibilityState !== 'visible') return
    asking = true
    api.request('screen').then(
      (lock) => {
        asking = false
        // Over before the browser answered: the lock is not kept.
        if (over) void lock.release().catch(() => {})
        else held = lock
      },
      // Refused (not visible after all, a battery saver, a page that is not secure): the screen sleeps as the system says.
      () => {
        asking = false
      },
    )
  }

  const onVisibility = (): void => {
    if (document.visibilityState === 'visible') ask()
  }

  document.addEventListener('visibilitychange', onVisibility)
  ask()
  return () => {
    over = true
    document.removeEventListener('visibilitychange', onVisibility)
    const lock = held
    held = null
    if (lock && !lock.released) void lock.release().catch(() => {})
  }
}
