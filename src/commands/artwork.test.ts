import { describe, expect, it } from 'vitest'
import robot from '../art/testing/robot.svg?raw'
import { isSvgFile, isSvgText, SVG_FILES, svgFileFromText } from './artwork'

describe('isSvgText', () => {
  it('knows the source of an SVG picture', () => {
    expect(isSvgText('<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>')).toBe(true)
    expect(isSvgText(robot)).toBe(true)
    expect(isSvgText('  <SVG xmlns="http://www.w3.org/2000/svg">\n</SVG>\n\n')).toBe(true)
  })

  it('reads past what files from drawing tools start with', () => {
    const file =
      '\uFEFF<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' +
      '<!-- Created with a drawing tool -->\n' +
      '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n' +
      '<svg width="24" height="24"><path d="M0 0h24v24H0z"/></svg>'
    expect(isSvgText(file)).toBe(true)
  })

  it('takes writing about SVG, and markup that is something else, for text', () => {
    expect(isSvgText('')).toBe(false)
    expect(isSvgText('An <svg> element holds the icon</svg>')).toBe(false)
    expect(isSvgText('<svg viewBox="0 0 10 10"><rect/></svg> is how you draw a box')).toBe(false)
    expect(isSvgText('<svg viewBox="0 0 10 10"><rect/>')).toBe(false)
    expect(isSvgText('<html><body><svg></svg></body></html>')).toBe(false)
    expect(isSvgText('<svgx></svgx>')).toBe(false)
    expect(isSvgText('{"superglass":"fragment","nodes":[]}')).toBe(false)
  })

  it('reads each comment once: a long run of comments before something that is no picture is text at once', () => {
    expect(isSvgText('<!---->'.repeat(2000) + '<p>')).toBe(false)
    expect(isSvgText('<!---->'.repeat(2000) + '<svg></svg>')).toBe(true)
  })

  it('takes words between two comments before the picture for text: a comment ends at its first "-->"', () => {
    expect(isSvgText('<!-- a --> words <!-- b --><svg></svg>')).toBe(false)
    expect(isSvgText('<!-- a --> <!-- b --><svg></svg>')).toBe(true)
  })

  it('does not look at text far too long to be a picture for a shape', () => {
    expect(isSvgText(`<svg>${' '.repeat(8_000_000)}</svg>`)).toBe(false)
  })
})

describe('isSvgFile', () => {
  it('goes by the type of the file', () => {
    expect(isSvgFile(new Blob(['<svg/>'], { type: 'image/svg+xml' }))).toBe(true)
    expect(isSvgFile(new Blob(['x'], { type: 'image/png' }))).toBe(false)
    // A type that says otherwise wins over the name.
    expect(isSvgFile(new File(['x'], 'drawing.svg', { type: 'text/plain' }))).toBe(false)
  })

  it('goes by the name when the file has no type', () => {
    expect(isSvgFile(new File(['<svg/>'], 'Logo.SVG'))).toBe(true)
    expect(isSvgFile(new File(['x'], 'logo.png'))).toBe(false)
    expect(isSvgFile(new File(['x'], 'svg'))).toBe(false)
    expect(isSvgFile(new Blob(['<svg/>']))).toBe(false)
  })
})

describe('svgFileFromText', () => {
  it('wraps SVG source as an SVG file holding exactly that text', async () => {
    const file = svgFileFromText(robot)
    expect(isSvgFile(file)).toBe(true)
    expect(await file.text()).toBe(robot)
  })
})

describe('the file picker for artwork', () => {
  it('offers SVG files by extension and by type', () => {
    expect(SVG_FILES.split(',')).toEqual(['.svg', 'image/svg+xml'])
  })
})
