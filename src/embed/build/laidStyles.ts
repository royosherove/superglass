import { bytesOfBase64 } from './bytesOfBase64.ts'
import { bytesOfData } from './dataRequests.ts'

/**
 * How a style sheet of the stage stands in the frame of the viewer. The frame's policy lets in no style
 * element and no font by an address, so the build turns each sheet into calls of these two: the rules are
 * adopted as a sheet made by script, and a face is made of its own bytes.
 */

/** A face of a font as the build lays it: what its rule said, and the bytes of its file. */
export interface FaceLaid {
  family: string
  /** The bytes in base64, or as the data address that the stage has the file by. */
  bytes: string
  style?: string
  weight?: string
  unicodeRange?: string
}

export function layFace({ family, bytes, ...said }: FaceLaid): void {
  document.fonts.add(new FontFace(family, bytesOfData(bytes) ?? bytesOfBase64(bytes), said))
}

export function layStyle(rules: string): void {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(rules)
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
}
