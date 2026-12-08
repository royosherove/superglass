// The test runner's turn-taking while a wave shares the machine (see ./slots.mjs): a few test runs at a time
// (`LIMITS.tests`), each with a few workers. Named in `globalSetup` of both test configurations. With no
// tmp/.wave it does nothing.
import { takeSlot } from './slots.mjs'

let release = () => {}

export async function setup() {
  release = await takeSlot('tests', `vitest ${process.argv.slice(2).join(' ').slice(0, 120)}`)
}

export async function teardown() {
  release()
}
