import { expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { Exporter } from './render'

/** Who ends the browser of an export where the process is stopped. The browser is a stand-in: none is started. */

const launched = vi.hoisted(() => [] as Array<Record<string, unknown>>)

vi.mock('playwright-core', () => ({
  chromium: {
    launch: async (options: Record<string, unknown>) => {
      launched.push(options)
      const page = { on: () => undefined, goto: async () => undefined, waitForFunction: async () => undefined, evaluate: async (_inPage: unknown, job?: unknown) => (job === undefined ? undefined : { base64: '' }) }
      return { newContext: async () => ({ newPage: async () => page, close: async () => undefined }), close: async () => undefined }
    },
  },
}))

it.each([
  [undefined, true],
  [true, false],
])('a stop of the process ends the browser at once, but where whoever asks hears it: stopsHeard %s', async (stopsHeard, byLibrary) => {
  const exporter = new Exporter({ appUrl: () => 'http://app.test', stopsHeard })
  await exporter.export(createDocument('Bakery'), 'png')
  await exporter.close()
  expect(launched.pop()).toMatchObject({ handleSIGINT: byLibrary, handleSIGTERM: byLibrary, handleSIGHUP: byLibrary })
})
