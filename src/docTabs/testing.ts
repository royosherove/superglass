import type { Strip, Tab } from './tabs'

/** For this folder's tests: the tab in front of a strip. */
export function frontTab(strip: Strip): Tab {
  return strip.tabs.find((tab) => tab.key === strip.front) ?? strip.tabs[0]
}

/** For the generated walks of this folder's tests: a generator of whole numbers below `n`, the same every run. */
export function dice(seed: number): (n: number) => number {
  let state = seed
  return (n) => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state % n
  }
}
