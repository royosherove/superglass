import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SERVER_CANNOT } from './words'

describe('what the part “How the app hears” says where the server has no recogniser', () => {
  it('names the page for whoever runs the server by the title that the page has', () => {
    const page = readFileSync(new URL('../../../../docs/running.md', import.meta.url), 'utf8')
    const title = /^# (.+)$/m.exec(page)?.[1]
    // Reading no title is no pass.
    expect(title).toBeTruthy()
    expect(SERVER_CANNOT).toContain(`(see “${title}”)`)
  })
})
