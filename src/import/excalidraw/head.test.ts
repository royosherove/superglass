import { describe, expect, it } from 'vitest'
import { isExcalidraw } from './head'
import { scene } from './testing/file'

describe('the head of an Excalidraw file', () => {
  it('tells the drawing, the clipboard form and a library by their type', () => {
    expect([scene([]), scene([], { type: 'excalidraw/clipboard' }), '{ "elements": [], "type" :\n "excalidrawlib" }'].map(isExcalidraw)).toEqual([true, true, true])
  })

  it('tells nothing of a JSON of another type, of a type with no colon and of text that opens no object', () => {
    const others = ['{"type":"other","name":"excalidraw"}', '{"type" "excalidraw"}', '{"types":"excalidraw"}', '["type","excalidraw"]', ' "type":"excalidraw"', '{}', '']
    expect(others.map(isExcalidraw)).toEqual(others.map(() => false))
  })

  it('finds the type behind another key of the same name', () => {
    expect(isExcalidraw('{"a":{"type":"x"},"type":"excalidraw"}')).toBe(true)
  })

  it('steps once over a head of nothing but keys that lead nowhere', () => {
    expect(isExcalidraw(`{${'"type"    '.repeat(100)}`)).toBe(false)
  })
})
