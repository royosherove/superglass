import { NAME } from '../../name.mjs'
import { APP_VERSION } from './appVersion'

/**
 * The app's mark and, beside it, its name as a word: what stands first at the top of the window, in the classic
 * top bar and in the simple UI's top line. The mark is a stack of sheets seen at an angle, the top one lit (the
 * same glyph as public/favicon.svg), drawn with theme tokens instead of the favicon's fixed colours so it sits
 * right on both themes.
 *
 * It says which app this is and does nothing else: no press, no tip, no stop of the Tab key. To a screen reader
 * the two are one picture named by the app's name, so the name is heard once, also where a short bar shows the
 * mark without the word (chrome.css).
 *
 * Under the word stands the app's version, in small quiet figures that the sheet draws from the word's own
 * element: so they take no width, stand wherever the word stands and are no control either. A screen reader is
 * told nothing of what a picture holds, so the version is said to it after the picture, in words that are never
 * seen: it hears the name as it did and then “Version” and the number, once.
 */
export function AppMark() {
  return (
    <>
      <span className="chrome-app" role="img" aria-label={NAME.display}>
        <span className="chrome-mark">
          <svg viewBox="6 8 52 52" width="22" height="22" fill="none" strokeLinejoin="round" strokeWidth="3" aria-hidden="true">
            <path className="chrome-mark__sheet" d="M32 40 10 30l22-10 22 10z" />
            <path className="chrome-mark__top" d="M32 32 10 22l22-10 22 10z" />
            <path className="chrome-mark__edge" d="M10 38l22 10 22-10" strokeLinecap="round" />
            <path className="chrome-mark__edge chrome-mark__edge--far" d="M10 46l22 10 22-10" strokeLinecap="round" />
          </svg>
        </span>
        <span className="chrome-app__name" aria-hidden="true" data-version={APP_VERSION}>
          {NAME.display}
        </span>
      </span>
      <span className="chrome-app__version chrome-sr-only">{`Version ${APP_VERSION}`}</span>
    </>
  )
}
