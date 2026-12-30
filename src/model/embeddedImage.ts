const IMAGE_HEADER = /^data:image\/[a-z0-9][a-z0-9.+-]{0,40}(?:;[a-z0-9.+=_-]{1,60}){0,4};base64,/i

/**
 * True for a picture embedded as a base64 `data:` URL of an image type, and nothing else.
 * Remote URLs are refused because opening a file must not make the browser fetch anything (it would also taint
 * the canvas and break image export); `javascript:` and friends for the obvious reason. The payload is checked
 * too, so the value contains no quote, bracket or space and is inert wherever an exporter writes it.
 */
export function isEmbeddedImage(value: string): boolean {
  const header = IMAGE_HEADER.exec(value.slice(0, 400))
  if (!header) return false
  // Sticky, so the megabytes of payload are scanned in place rather than copied out first.
  const payload = /[A-Za-z0-9+/]*={0,2}/y
  payload.lastIndex = header[0].length
  return payload.test(value) && payload.lastIndex === value.length && value.length > header[0].length
}
