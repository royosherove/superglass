// How a page's stage is drawn, asked of the browser itself, and what a walk allows a bound of time for it.
// No import: the walks' steps are loaded inside Playwright's own runner as well as by node.
//
// A BOUND OF TIME ON WHAT A PERSON SEES ("within half a second of the key") is the specification's where a
// graphics card draws the stage. Drawn in software a frame takes a quarter of a second on a busy machine and
// the letter cannot be shown: there a walk allows the bound twice and SAYS SO in what it expected, and the
// letter is held by the same walk drawn on a card (the long check walks both ways). No row of the
// specification is changed. Measured for check 28 of the acceptance walk on 23 and 24 November (four long
// checks in a row red in software by that reading alone and green on the card) and for step (d) of the view
// Bottleneck's walk on 24 November (553 ms for 500 at a load of 68; the store had the what-if after 121 ms).

const softwareOf = new WeakMap()

/** Whether this page's WebGL is drawn in software (SwiftShader, llvmpipe): asked of the browser itself, once a page. */
export async function drawnInSoftware(page) {
  if (!softwareOf.has(page)) {
    const renderer = await page
      .evaluate(() => {
        try {
          const canvas = document.createElement('canvas')
          const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
          if (!gl) return ''
          const info = gl.getExtension('WEBGL_debug_renderer_info')
          return String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '')
        } catch {
          return ''
        }
      })
      .catch(() => '')
    softwareOf.set(page, /swiftshader|llvmpipe|software/i.test(renderer))
  }
  return softwareOf.get(page)
}

/** The milliseconds a walk allows on this page for a bound of `ms`: the bound itself, or twice it where software draws. */
export async function allowedFor(page, ms) {
  return (await drawnInSoftware(page)) ? 2 * ms : ms
}

/**
 * The words of such a bound for "what was expected": `withinSaid('a new run,', 500, allowed, 'the Enter')` is
 * "a new run, at most 500 ms after the Enter"; where more was allowed it says how much, and why.
 */
export function withinSaid(what, ms, allowed, after) {
  const said = `${what} at most ${allowed} ms after ${after}`
  return allowed === ms ? said : `${said} (the stage is drawn in software; ${ms} ms where a graphics card draws it)`
}
