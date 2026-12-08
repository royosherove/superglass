/** Selectors for the cases of the reader of pictures: what it understands, what it does not, and what asks for a state. */

/** Every form of the set that the reader understands, alone and joined. */
export const IN_THE_SET = [
  ...['rect', '*', 'svg', 'RECT', 'g', 'linearGradient'],
  ...['.one', '.two', '.one.two', '.big', '.ONE', 'rect.one', 'g.one.two', '*.two'],
  ...['#c', '#a', 'circle#c', 'rect#c', '#a.one', '#deep.two'],
  ...['[fill]', '[data-k]', '[fill=red]', '[fill="red"]', "[fill='none']", '[ fill = "none" ]', '[data-k="v w"]', '[fill="#fff"]', 'rect[fill]', '[fill][class]', '[fill=re]', '[r="2"]', '[FILL]'],
  ...['g rect', 'svg rect', 'g g path', 'svg g g g path', '* * * * path', '#a path', '.inner .one', 'g .two', 'svg  \t rect'],
  ...['g > rect', 'svg > g > rect', 'svg > rect', '#a > .inner > path', 'g > g > g > path', 'svg>g>circle', '* > * > * > *'],
  ...['rect + rect', 'rect + circle', '.one + .two', 'title + g', 'g + g', 'path + text', 'rect+rect+rect', '* + *'],
  ...['rect ~ rect', 'rect ~ circle', '.one ~ .two', 'title ~ path', 'g ~ path', 'rect ~ rect ~ rect', '.two ~ .one', 'circle ~ *', 'rect~rect'],
  ...['g rect ~ circle', '.one ~ .two + rect', 'g > rect + rect ~ circle', '#b rect ~ rect + .one', 'g g ~ * path', 'svg > g ~ g rect + rect', 'title ~ g g > path + path', '.one ~ * .two', 'g ~ g ~ path'],
  ...[':first-child', ':last-child', ':only-child', 'rect:first-child', 'path:last-child', 'g:only-child', '*:only-child path', 'rect:first-child + rect'],
  ...[':nth-child(1)', ':nth-child(2)', ':nth-child(odd)', ':nth-child(even)', ':nth-child(2n+1)', ':nth-child(2n)', ':nth-child(3n)', ':nth-child(n)', ':nth-child(n+3)', ':nth-child(-n+2)'],
  ...[':nth-child(-2n+5)', ':nth-child(0n+2)', ':nth-child(+2)', ':nth-child( 2n + 1 )', ':nth-child(2n -1)', ':nth-child(2n- 1)', ':nth-child(-n)', ':nth-child(0)', ':nth-child(3n-2)', ':nth-child(ODD)', ':nth-child(2N+1)'],
  ...[':nth-last-child(1)', ':nth-last-child(2)', ':nth-last-child(odd)', ':nth-last-child(2n)', ':nth-last-child(-n+2)', 'rect:nth-last-child(n+3)', 'rect:nth-child(2):nth-last-child(5)', ':FIRST-CHILD'],
  ...[':root', ':root > g', 'svg:root rect', 'g:root', ':root:first-child', ':root ~ *'],
  ...[':not(rect)', ':not(.one)', ':not(#c)', ':not([fill])', ':not(*)', 'rect:not(.one)', ':not(rect.one)', 'rect:not(.one):not(.two)', ':not(:first-child)', ':not(:nth-child(odd))', ':not( g )', 'g :not(g):not(rect)', ':not(:root)', ':not(:only-child) > path'],
  ...['rect, circle', '.one, .two', 'title , #last,g > g', '#c,#c', 'rect:first-child, path:last-child, :root'],
]

/** Forty forms that are outside the set. */
export const OUTSIDE_THE_SET = [
  ...[':is(rect)', ':where(.one)', ':has(rect)', 'rect:nth-child(2 of .one)', '[fill*=e]', '[class~=one]', '[fill^=r]', '[fill$=d]', '[lang|=en]', 'svg|rect'],
  ...['*|*', 'a\\:b', '.st0\\.5', 'rect::before', 'rect:before', '[a=[b]]', ':not(g rect)', ':not(rect, circle)', ':not(:not(rect))', ':nth-of-type(2)'],
  ...[':empty', ':lang(en)', 'rect:not(:hover)', 'a:link', '[fill="red" i]', '> rect', 'rect >', 'rect + + rect', '#1a', '.'],
  ...['!', '[width=1]', 'rect:first-child(1)', ':nth-child()', ':nth-child(2 n)', ':nth-child(+ 2)', '[fill="re\nd"]', '[fill="red', ':scope', 'rect:read-only'],
]

/** Selectors that ask for a state, which a still picture never has. */
export const OF_A_STATE = ['rect:hover', '.one:focus', 'a:active rect', 'g:focus-within > rect', 'rect:visited', ':target', 'rect:hover:first-child', '.one:CHECKED', 'g:disabled ~ g', 'path:focus-visible']
