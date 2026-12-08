/** The part of jsdom that a case in Node uses to read one thing in a page of its own: the package brings no types. */
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string)
    readonly window: Window & typeof globalThis
  }
}
