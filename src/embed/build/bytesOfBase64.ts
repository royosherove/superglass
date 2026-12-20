/** The bytes that a text in base64 holds: how every file that the build laid into the viewer's text is read back in the frame. */
export const bytesOfBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))
