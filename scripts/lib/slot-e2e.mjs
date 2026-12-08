// The browser tests' turn-taking while a wave shares the machine (see ./slots.mjs): one run of the suite at a
// time. Named in `globalSetup` of playwright.config.ts; what it answers is the teardown.
import { takeSlot } from './slots.mjs'

export default async function globalSetup() {
  const release = await takeSlot('e2e', 'playwright')
  return () => release()
}
