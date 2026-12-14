// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { browserKey, readItem } from '../../store/browserMemory'
import { skippedVersion, skipVersion } from './skipped'

beforeEach(() => window.localStorage.clear())

describe('the version that the cross closed, kept in the browser', () => {
  it('nothing is kept before a version is closed', () => {
    expect(skippedVersion()).toBeNull()
    expect(window.localStorage.length).toBe(0)
  })

  it('one key holds the version, and no other key is written', () => {
    skipVersion('0.4.0')
    expect(skippedVersion()).toBe('0.4.0')
    expect(readItem(browserKey('update.skipped'))).toBe('0.4.0')
    expect(window.localStorage.length).toBe(1)
  })
})
