/**
 * Prints a page of HTML through a hidden frame of this page: no new window (one opened after the scenarios ran
 * would be stopped as a pop-up). The browser's print window opens over the app; "Save as PDF" there makes the
 * PDF. The frame goes when the print window closes.
 */
export function printHtml(html: string): void {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  // Off the screen, not `display: none`: a frame that is not laid out prints an empty page in some browsers.
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  frame.addEventListener('load', () => {
    const page = frame.contentWindow
    if (!page) return
    page.addEventListener('afterprint', () => frame.remove())
    page.focus()
    page.print()
  })
  frame.srcdoc = html
  document.body.appendChild(frame)
}
