# Superglass UI kit

Every panel, toolbar, menu and dialog is built from these components.

```tsx
import { Button, Field, NumberField, Section } from '../ui/kit' // always from the index, never from a file inside
```

- Source: `src/ui/kit/`. Styles: `src/styles/kit.css` (class prefix `k-`), loaded by the index.
- See everything live: `?kit=1` (add `&theme=light` or `&theme=dark`). The gallery source, `src/ui/kit/Gallery.tsx`,
  is the longest usage example there is.
- **The exported names and props are frozen.** New optional props may be added; nothing is renamed or removed.

## Contents

1. [Design rules](#1-design-rules)
2. [Keyboard and focus contract](#2-keyboard-and-focus-contract)
3. [Conventions](#3-conventions)
4. Components: [Button](#button) · [IconButton](#iconbutton) · [Tooltip](#tooltip) · [Kbd](#kbd) ·
   [MenuButton, MenuBar, ContextMenu](#menubutton-menubar-contextmenu) · [Popover](#popover) · [Flyout](#flyout) ·
   [Dialog](#dialog) · [FloatWindow](#floatwindow) · [Slider](#slider) · [NumberField](#numberfield) · [TextField, TextArea](#textfield-textarea) ·
   [Select](#select) · [Segmented](#segmented) · [Tabs, TabPanel](#tabs-tabpanel) · [Switch, Checkbox](#switch-checkbox) ·
   [ColorField, Swatch](#colorfield-swatch) · [TileGrid](#tilegrid) · [Section, Field, Row, Divider](#section-field-row-divider) ·
   [EmptyState, Progress, Spinner, StatusLine](#emptystate-progress-spinner-statusline) · [MessageList](#messagelist) ·
   [Toolbar, ToolbarGroup](#toolbar-toolbargroup) · [cx](#cx)
5. [Recipes](#5-recipes)

---

## 1. Design rules

"Blueprint studio": the stage is the hero, chrome is quiet, dense, flat and precise.

- **Tokens only.** Colour, type and spacing come from `src/styles/tokens.css`. No literal colours in chrome.
- **Compact.** Controls are `--control-h` (28px) tall, `--control-h-sm` (24px) for `size="sm"`. Text is 12–13px.
  Hairline borders (`--line`, `--line-strong`), radius `--radius-sm` (controls) and `--radius-md` (floating surfaces).
- **Flat.** Nothing in the flow has a shadow. Only floating things (toolbar, menu, popover, dialog) use `--shadow-pop`,
  and their edge comes with it: the shadow draws a line of `--line-float` round the thing, in the dark theme with a
  second, dark line (`--line-float-outer`) outside it. A person can give the canvas any colour, so
  `src/styles/floatEdge.test.ts` holds that edge against a sweep of canvas colours: one of its lines, or the thing's
  own ground, is 3:1 or better on every one. A floating surface therefore needs no border of its own to be found.
  A tooltip does not use `--shadow-pop`: its edge is an outline in its own ink, held to the same sweep in both
  themes (an outline, because a shadow round a tooltip costs its words their subpixel smoothing).
  One floating thing has a line of its own, the card that walks a person through a tutorial, so that it is plain
  which card to follow: `--tutorial-line`, 3px of amber (the dark theme's accent, the colour of the tutorials' ring;
  in the light theme a gold that reads on the light card) with a dark hairline outside it, painted over the edge
  every floating thing has. `src/ui/tutorials/cardLine.css.test.ts` holds it to the canvas colours: in the dark
  theme the line or its hairline is 3:1 or better on every one; in the light theme on every ready-made one, and on
  a dark grey canvas of a person's own (`#3e3e3e` to `#6b6b6b`, and colours of that lightness) neither is: there
  it is the card's own light ground that stands out. It also holds that no other rule of any sheet reads the
  token, since a second thing with that line would take the card's meaning away, and that none sets the card's
  own shadow, which would take the line off the card.
  Wells (inputs, selects) are sunk into `--bg-inset`; keys (buttons) sit on `--bg-raised`.
- **Hierarchy from spacing, weight and hairlines**, not from cards, gradients or pills.
- **Accent means active.** Strongest: `--accent` fill with `--accent-ink` text (primary button, a switch that is on).
  Softer: `--accent-soft` background with `--accent` text (active icon button, chosen segment). Hover is `--bg-hover`.
- **Type.** Barlow for text; Barlow Semi Condensed (`--font-label`) for section and dialog titles, key caps and
  the letter in front of a number field.
- **Words.** Sentence case everywhere. No all-caps, no tracked-out labels, no "→" on buttons, no middle dots.
  A button says what it does.
- **Motion** only answers an action: floating surfaces fade and scale in within `--dur` (160ms), hover colours change
  within `--dur-fast` (90ms). `prefers-reduced-motion` is respected. The one exception is the tutorials' ring
  (`src/ui/tutorials/tutorials.css`): it marks where a task waits for the person, so it pulses for as long as it
  shows, a halo of the accent about every 1.4s. Under reduced motion it does not move: its two lines and a still halo.
  The second exception is the tutorial's clip: it loops while its task waits, and under reduced motion it does not move.
- **Both themes.** Check `?kit=1&theme=dark` and `&theme=light` after any visual change.
- **Touch screens.** Where the pointer is coarse (`@media (pointer: coarse)`), `--control-h` is 36px and
  `--control-h-sm` 32px. Size your own rows from the two tokens, never from a literal 28 or 24, and they follow.
  The two kit controls with a size of their own follow too: a labelled `Slider`'s track is `--control-h-sm` tall,
  and a `Swatch` is 24px (small: 20px) with a touch target that reaches 4px further on every side, so leave at
  least 4px between swatches in a row. There is no hover on a touch screen, so a finger that rests on a control for
  half a second gets its tooltip instead, and lifting it presses nothing (see [Tooltip](#tooltip)).
- **Forced colours** (Windows High Contrast). The kit redraws focus, the highlighted row, on / off and "chosen" with
  outlines, borders and the system colours, because that mode drops backgrounds and shadows. Key caps on a
  highlighted surface take its text colour. In your own parts, never let a background colour be the only sign of a
  state.

Tokens the kit added to `tokens.css`: `--control-h-sm` (24px) and `--danger-soft` (wash behind destructive actions).

---

## 2. Keyboard and focus contract

The app binds bare keys to the stage (Tab selects the next shape, Enter opens the options of the selected shape or connector, arrows nudge or pan, Space plays,
letters pick tools) in one listener on `window`. The kit makes chrome coexist with that. You get all of this for
free by using kit controls; you only need to know it.

**1. The pointer does not leave keyboard focus on a control.** A docked control (anything not inside a menu, popover
or dialog) that got focus from a click releases it as soon as the click is over. Click "3D", press an arrow key, and
the view pans; the segmented control is not what receives the key. Text fields are the exception: clicking one is how
you start typing. (This is what Safari and native macOS controls do; the kit makes all browsers agree.)

- In tests, do not `click()` a control and then send it keys. Focus it (`locator.focus()` or Tab) and then send keys.
  After a pointer press, `await pressIsOver(page)` (from `e2e/helpers.ts`) before `locator.focus()` on a docked
  control: the release runs a moment after the press, and would take the focus off that control too.
- Inside a menu, popover or dialog (the kit's, or any element with `role="dialog"`), focus behaves the normal
  browser way.

**2. A control that has keyboard focus owns its keys.** It got focus from Tab or the arrow keys and shows the focus
ring. While it has focus:

| Key | What happens | Reaches the stage hotkeys? |
| --- | --- | --- |
| Tab, Shift+Tab | Moves focus, as usual | No |
| Enter, Space | Activates the control | No (Space plays where the app marks a control that has no use for it with `spaceGoesOn`) |
| Arrows, Home, End | Used by Slider, Segmented, Toolbar, MenuBar, Select, palette swatches | Not when the control uses them |
| Esc | Leaves the control: focus returns to the stage | No (but see below) |
| Anything else (letters, ⌘Z, Delete…) | Nothing in the kit | Yes |

Esc during a press that started on a control (a shape being dragged out of the rail, with the button still down)
belongs to that gesture: the control lets go of focus and the Esc goes on to the stage, which cancels the drag. A
control that tracks the press itself (a slider being dragged) keeps its Esc.

A control whose own popup is open (a `Select` with its list, the button of an open flyout) keeps the keyboard and
its Esc: that Esc closes the popup. The kit knows such a control by `aria-expanded="true"` together with
`aria-haspopup` (every kit trigger says both), or by `aria-controls` that points at a floating layer. The header
that folds a `Section`, and any control of your own that shows and hides a part of the page, says `aria-expanded`
too and has no popup: rules 1 and 2 hold for it open or folded (a press with the mouse does not leave the keyboard
on it, Esc leaves it), and its tooltip shows either way. So give a control of your own that opens a popup
`aria-haspopup` as well, and never one that only folds something.

**3. Esc backs out one level at a time:** submenu → menu → the stage, or, when the keyboard opened the menu,
submenu → menu → its trigger → the stage. In a number field the first Esc undoes what was typed, the next one leaves
the field.

**4. An open menu or select list owns the whole keyboard** (typing jumps to an item); nothing reaches the hotkeys.

**5. A `Dialog` is modal for the keyboard too:** while it is open the only hotkeys that fire are commands registered
with `allowInDialogs`. This holds for every kit `Dialog`, whether or not it is tracked in `useUI.dialog`.
A ⌘ / Ctrl / Alt chord that belongs to a command (⌘S, ⌘O, ⌘D…) and is held back by an open menu or dialog is
cancelled as well, so the browser never acts on it instead (save the page, bookmark, history back). Commands marked
`passthrough` stay the browser's, and in a text field the text-editing chords (⌘A, ⌘Z, ⌘ and ⌥ with arrows) stay the
field's.

**6. Closing a layer puts focus back where the keyboard was.** What that is depends on how the layer was opened:

- **From the keyboard** (Tab to the button, then Enter, Space or an arrow): after Esc, focus is on the trigger again,
  ring visible. The next Esc returns the keyboard to the stage.
- **With the mouse, or by a hotkey while nothing had focus:** after Esc the keyboard is back with the stage at once.
  The clicked button never had keyboard focus (rule 1), so it does not get it now: arrows nudge, Space plays, Enter
  edits.

This holds for `Dialog`, `Popover`, `Flyout`, `ColorField`, `MenuButton` and `Select`. A `Select` inside a popover,
flyout or dialog keeps focus when Esc closes its list, however it was opened (rule 1: inside a layer focus behaves
the normal browser way), so the next Esc closes the surface around it and Tab goes on from the select. After
choosing a menu item, focus goes back to wherever it was before the menu opened, and only then does `onSelect` run,
so a command that opens a dialog gets clean focus handling. A press outside a layer closes it and leaves focus where
that press put it.

**7. A floating layer keeps its events to itself.** React bubbles events along the component tree, so without this a
press inside a colour palette would also reach the `onPointerDown` of the list row its chip sits in, and a right-click
inside a menu would reach the `onContextMenu` that opened it. Pointer, mouse, key, focus and wheel events inside a kit
menu, popover, select list or dialog stop at its edge and never reach React handlers on the trigger's ancestors.
Native listeners on `document` and `window` (the hotkeys, your own global listeners) still see every event. Contexts
are cut off the same way: a control inside a popover is not "in" the `Toolbar` or `Field` around the trigger.

**8. A key that belongs to an input method is nobody else's.** While a word is being composed in a field (Japanese,
Chinese, Korean…), Esc takes a candidate back, Enter accepts one, and Tab and Page Up / Down walk through them. On
such a key no kit field commits or leaves, no popover or flyout closes or moves focus, and no dialog closes, scrolls
or lets the key through to the hotkeys. `isImeKey(e)` from the kit is the test; a key handler of your own on a field
needs it too (see [TextField](#textfield-textarea)).

**Your own focusable element** (a hand-made row or button that is not a text field) joins rules 1 and 2 by carrying
the attribute `data-k-control`:

```tsx
<div role="button" tabIndex={0} data-k-control onClick={…} onKeyDown={…} />
```

**Continuous edits and undo.** `Slider`, `NumberField` and `ColorField` call `onChangeStart()` before the first
`onChange` of a drag, a held key or a system colour picker session, and `onChangeEnd()` after the last one. Wire them
to the document store so the whole gesture is one undo step:

```tsx
<Slider value={opacity} onChange={setOpacity} onChangeStart={useDoc.getState().begin} onChangeEnd={useDoc.getState().commit} />
```

---

## 3. Conventions

- **`size?: 'sm' | 'md'`** on every control (default `'md'`, 28px; `'sm'` is 24px). `IconButton` also has `'lg'` (36px).
- **Icons** are passed as nodes: `icon={<Download />}`. The kit sizes them to 16px with a 1.75 stroke; do not set
  `size` or `strokeWidth` yourself. `lucide-react` is a recent major: check that the export exists.
- **Shortcuts** are registry chords (`'Mod+E'`, `'Shift+Mod+Z'`, `'V'`): pass `liveChord(id)` of the registry. The kit only
  displays them (as key caps, in the platform's notation). It never binds keys; the registry does. Every control
  that takes `shortcut` (`Button`, `IconButton`, `MenuButton`, a menu's row, an option of `Segmented`, a tab) says
  the chord twice from that one prop: as key caps, in the control or in its tooltip, and as `aria-keyshortcuts` for
  a screen reader. So never write a chord into a `label` or a name (`"What if (⇧6)"`): the name would be read out
  with it, and nothing that collects the chords of the interface would find it. A bare `Tooltip` with `shortcut`
  only shows the caps; around a control of your own, set `aria-keyshortcuts` on that control yourself.
- **`className`** is accepted by every component except `Tooltip` and `ContextMenu` and lands on the component's main
  element: the control itself, the trigger of a `MenuButton` / `Select` / `ColorField`, the floating panel of a
  `Popover` / `Dialog`. HTML attributes pass through where the component is one element (`Button`, `IconButton`,
  `Swatch`, `TextField`, `TextArea`, `Row`, `Toolbar`, `ToolbarGroup`).
- **`ref`** is a normal prop (React 19) on `Button`, `IconButton`, `Swatch`, `TextField`, `TextArea`, `NumberField`,
  `Toolbar`, `ToolbarGroup`.
- **Naming controls.** Put a control in a `Field` and it is named by the field's label automatically. Outside a
  `Field`, give it `label` (where it has one) or `aria-label`.
- **Width.** `TextField`, `NumberField`, `Select`, `Slider`, `Progress`, `ColorField showValue` and `Segmented fill`
  stretch to the space their row gives them; several in one row share it equally. Everything else keeps its own
  width. To pin a width: `className` with `flex: none; width: …`. The kit's own sizing rules have zero specificity,
  so a class of yours always wins for `flex`, `width` and `min-width`, whatever order the stylesheets load in. For
  other properties, load your stylesheet after the kit (import the kit first) or use a more specific selector.
- **Mixed values** (multi-selection): `NumberField value={null}` and `Select value={null}` show a placeholder
  (`'Mixed'` / `'Choose'` by default); `Checkbox indeterminate`.
- **Types** exported for your own props: `Side` (`'top' | 'bottom' | 'left' | 'right'`), `Align`
  (`'start' | 'center' | 'end'`), `MenuItem`, `MenuActionItem`, `SelectOption`, `SegmentedOption`, `ColorSwatch`, and
  `XxxProps` for every component.

---

## 4. Components

### Button

A text button. Children are the label. Passes through all `<button>` attributes; `type` defaults to `'button'`.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `variant` | `'default' \| 'primary' \| 'ghost' \| 'danger'` | `'default'` | `primary`: the one main action of a view. `ghost`: no outline until hovered. `danger`: destructive. |
| `size` | `'sm' \| 'md'` | `'md'` | |
| `icon` | `ReactNode` | | Leading icon. |
| `shortcut` | chord | | Shown as key caps after the label. |
| `disabled`, `onClick`, … | | | Standard button attributes. |

```tsx
<Button variant="primary" icon={<Download />} shortcut="Mod+E" onClick={() => runCommand('file.export')}>
  Export
</Button>
<Button variant="danger" onClick={removeLayer}>Delete layer</Button>
```

### IconButton

A square, icon-only button. `label` is required: it is the accessible name and the tooltip.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `icon` | `ReactNode` | required | |
| `label` | `string` | required | `aria-label` and tooltip text. |
| `help` | `ReactNode` | | What the tooltip shows in place of the label (a small card of several lines); the label stays the accessible name, and the tooltip then draws no key caps of its own. |
| `active` | `boolean` | | Pressed / current state (accent). Sets `aria-pressed`. Omit for a plain action. |
| `shortcut` | chord | | Shown in the tooltip. |
| `size` | `'sm' \| 'md' \| 'lg'` | `'md'` | 24 / 28 / 36px. `lg` is for the tool rail. |
| `tooltipSide` | `Side` | `'top'` | Flips automatically when there is no room. |
| `disabled`, `onClick`, … | | | Standard button attributes. |

```tsx
<IconButton icon={<MousePointer2 />} label="Select" shortcut="V" size="lg" tooltipSide="right"
  active={tool === 'select'} onClick={() => runCommand('tool.select')} />
```

### Tooltip

Names its child on hover (after about 450ms; almost at once when moving from one control to the next) and on keyboard
focus (at once). It adds no element and never takes focus; it stays inside the viewport. A press anywhere, a key or a
scroll puts it away, and it stays away while the control's own menu, list or popover is open (keyboard rule 2 says
how the kit knows; a control that only folds a part of the page keeps its tooltip while that part is open).
`IconButton`, `Swatch`, icon `MenuButton`s and `ColorField` already have one.

**On a touch screen** there is no hover, so a finger that rests on the control for half a second gets the name. The
name stays about a second and a half after the finger is lifted (it was under the finger until then), and that
release does not press the control: the long press was a question. Nor does it move the cursor: the mouse press and
the click a browser makes up after the touch are both kept from the control, so a field someone was typing in keeps
the keyboard, and a number field whose letter or unit was held does not take it. A tap is a press as always.

What the tooltip leaves alone: a finger that moves more than 10px first (a scroll or a drag), a control that answers
the hold itself (its popup opens: `aria-expanded` turns true on a control with `aria-haspopup`, as a family on the
tool rail does; or something handles the `contextmenu` event that Android and Windows send for a held finger), and
text fields, where a long press selects
and pastes (a field shows its tooltip when it takes the keyboard). When nobody handles that `contextmenu` event the
tooltip takes it for the long press and keeps the browser's page menu from opening over the name.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `content` | `ReactNode` | required | Nothing shows when empty. |
| `shortcut` | chord | | Key caps after the text. |
| `side` | `Side` | `'top'` | |
| `children` | one element | required | Must forward `ref` and DOM event props to one element. DOM elements do, and so do `Button`, `TextField`, `TextArea`, `NumberField` and `Slider`. Around anything else (`Select`, `Switch`, `Checkbox`, `Segmented`) put a `<span>` and give the tooltip that. |

```tsx
<Tooltip content="Snap shapes to the grid" shortcut="Shift+G" side="bottom">
  <Button>Snap</Button>
</Tooltip>
```

### Kbd

A chord as key caps: ⇧ ⌘ Z on macOS, Ctrl Shift Z elsewhere. Props: `chord` (required), `className`.

```tsx
<span><Kbd chord="H" /> for the Hand tool</span>
```

### MenuButton, MenuBar, ContextMenu

```ts
type MenuItem =
  | {
      type?: 'item'
      id: string            // stable key within its menu
      label: string
      description?: string  // a second, quieter line under the label ("Not installed")
      note?: string         // a short fact in quiet ink at the end of the label's line ("told in 12 steps")
      icon?: ReactNode
      shortcut?: string     // chord, shown on the right
      checked?: boolean     // defined = a check item (role menuitemcheckbox); true shows the tick: where an icon
                            // would stand, or after the item's words when it has an icon
      disabled?: boolean
      danger?: boolean
      onSelect?: () => void // runs after the menu closed; optional when the item only has a submenu
      submenu?: MenuItem[]
    }
  | { type: 'separator'; pin?: boolean } // pin: this line and every row after it stay in view (see below)
  | { type: 'label'; label: string } // a group heading
```

Keyboard, in any open menu: ↑ / ↓ move (disabled items are skipped), Home / End, → opens a submenu, ← closes it,
Enter or Space chooses, typing jumps to the item starting with those letters, Esc closes one level and, at the top
level, puts focus back (on the trigger when the keyboard opened the menu: rule 6). Tab closes the menu. With a mouse a menu opens on press, so press, drag and
release on an item works too. Choosing an item always closes the menu.

**`MenuButton`**: a trigger with a dropdown menu.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `label` | `string` | required | The trigger's text. With `icon`: the accessible name and tooltip instead. |
| `items` | `MenuItem[] \| (() => MenuItem[])` | required | A function is called when the menu opens (and again if the button re-renders while it is open): use it for anything computed from command state. |
| `icon` | `ReactNode` | | Makes the trigger an icon-only button. |
| `shortcut` | chord | | The chord of the command that opens this menu. Icon trigger: key caps in the tooltip, as on an `IconButton`. Trigger with words: key caps after the words, as on a `Button`. |
| `startAtChecked` | `boolean` | `false` | For a menu that picks one of its rows (a list of scenarios, the one in hand ticked). After a pointer open no row is highlighted: a list that is longer than its room then opens scrolled so that the ticked row is in the middle, and the first ↓ or ↑ goes to the row after or before the ticked one instead of to the first or the last, so a long list stays where the person is looking. Opened from the keyboard the first row is highlighted, as in every menu. |
| `side` | `Side` | `'bottom'` | Which side of the trigger the menu opens on (`'top'` for a trigger in a bar that floats above what it is about, `'right'` for one on a rail). It flips when there is no room there. |
| `align` | `'start' \| 'end'` | `'start'` | Which edge of the trigger the menu lines up with (with `side` left or right: its top or its bottom edge). |
| `size` | `'sm' \| 'md'` | `'md'` | |
| `disabled` | `boolean` | | |
| `tooltipSide` | `Side` | `'top'` | Icon trigger only. |
| `className` | `string` | | On the trigger. |

On the trigger: Enter, Space or ↓ opens on the first item, ↑ on the last.

Found on the page by what it is, never by its words: a `MenuButton` given `name` ("edit") wears it on its trigger as `data-menu`, and a row whose item says its `command` wears it as `data-menu-command` (a row that opens a submenu wears those of every row inside it), which is how a tutorial's ring finds a menu's button and then its row.

A menu that a chord opens takes `shortcut`, so the chord need not be written into `label`. The trigger then carries
`aria-keyshortcuts` and its accessible name stays the label alone (the caps after the words are hidden from
screen readers, which hear the chord from the attribute). The kit only shows the chord: opening the menu on that
key is the command's work.

```tsx
<MenuButton label="What if" icon={<FlaskConical />} shortcut="Shift+6" align="end" items={() => whatIfItems()} />
```

**A long list that ends in a few actions.** Give the separator before the actions `pin: true`: that line and every
row after it stay in view, and the rows before it scroll above them. The keyboard walks the rows in the order of the
list, in and out of the pinned group, exactly as without it (↓ from the last row of the list goes to the first
action, End to the last action, typing finds any row). A `MenuButton`'s menu with a pinned group stays beside its
trigger instead of lying over it: it is as tall as the room below the trigger at most (above it only where less
than 240px is free below and more is free above), and the list scrolls in what is left. It is never squeezed under
240px, so in a window too low for that it lies over its trigger as any menu would. The first separator with `pin`
counts, and only when it has rows on both sides; without one a menu is placed whole. In a `ContextMenu`
the group is pinned too and the menu is placed at its point as always.

```tsx
<MenuButton
  label={scenario.name}
  startAtChecked
  items={() => [
    ...scenarios.map((s) => ({ id: s.id, label: s.name, checked: s.id === scenario.id, onSelect: () => take(s.id) })),
    { type: 'separator', pin: true },
    { id: 'new', label: 'New scenario', onSelect: add },
    { id: 'delete', label: 'Delete', danger: true, onSelect: remove },
  ]}
/>
```

The rows of a menu with a pinned group stand in two parts inside the `role="menu"` element (`.k-menu__scroll` and
`.k-menu__pinned`, both `role="none"`), so read them with `menu.querySelectorAll('[role^="menuitem"]')`, not as the
menu's children; the part that scrolls is `.k-menu__scroll`, not the menu.

With `side="top"` such a menu keeps to the room above its trigger in the same way (below it only where less than
240px is free above and more is free below). With `side` left or right it stands beside its trigger with the whole
height of the window, and is placed whole like any other menu.

**A row with three strings.** `note` is a short fact about the row in quiet ink: what a scenario holds ("told in
12 steps"), how many there are, a state. It stands at the end of the label's line, so a row with `description`
keeps its two lines and a row without one keeps its one. The menu grows as wide as a menu may (340px) to keep the
two on one line; when they still do not fit, the note takes a line of its own under the label, so neither cuts the
other, and only a string that is longer than the row by itself is cut. A screen reader hears the label, the note,
then the description. Typing a word finds a row by its label, never by its note. A row without `note` is exactly
what it was; in a row with one, the label (`.k-menu__label`) and the note (`.k-menu__note`) stand side by side in
`.k-menu__head`, for a test that reads them.

```tsx
<MenuButton label={scenario.name} startAtChecked items={scenarios.map((s) => ({
  id: s.id,
  label: s.name,                 // "Month-end close"
  note: holds(s),                // "told in 12 steps"
  description: s.about,          // "Acme closes its books for October."
  checked: s.id === scenario.id,
  onSelect: () => take(s.id),
}))} />
```

**`MenuBar`**: wrap several `MenuButton`s and they behave like a desktop menu bar. It is one Tab stop; ← / → move
between menus (open or closed), Home / End jump, and hovering another trigger while a menu is open switches to it.
Props: `children`, `className`, `aria-label` (default `'Menu bar'`).

**`ContextMenu`**: a menu at a point. You own the position.

| Prop | Type | |
| --- | --- | --- |
| `items` | `MenuItem[]` | |
| `position` | `{ x: number; y: number } \| null` | Viewport coordinates (`clientX`, `clientY`). `null` = closed. |
| `onClose` | `() => void` | Set `position` back to `null`. Called for a choice, Esc, a press elsewhere, a wheel scroll outside, a window resize. |
| `label` | `string` | Accessible name. Default `'Context menu'`. |

```tsx
<MenuBar>
  <MenuButton label="File" items={() => fileItems()} />
  <MenuButton label="Edit" items={() => editItems()} />
</MenuBar>

<MenuButton label="Layer options" icon={<Ellipsis />} size="sm" align="end" items={layerItems} />

const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
<div onContextMenu={(e) => { e.preventDefault(); setMenuAt({ x: e.clientX, y: e.clientY }) }} />
<ContextMenu items={shapeItems} position={menuAt} onClose={() => setMenuAt(null)} />
```

### Popover

A floating panel anchored to its trigger, in a portal on `<body>`. Opening moves focus inside (to an element marked
`data-autofocus`, else the first control). Esc closes it and puts focus back: on the trigger when the keyboard opened
it, with the stage after a mouse open (rule 6). A press outside closes it and leaves focus where that press put it.
Tab cycles inside. It flips and shifts to stay in the viewport.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `trigger` | element, or `({ open }) => element` | required | Any kit button. The popover adds `onClick`, `ref` and the `aria-` attributes. |
| `children` | `ReactNode`, or `({ close }) => ReactNode` | required | `close()` puts focus back the way Esc does. |
| `open`, `onOpenChange` | `boolean`, `(open) => void` | | Controlled. Leave `open` undefined to let the popover manage itself. |
| `defaultOpen` | `boolean` | `false` | Uncontrolled initial state. |
| `side` | `Side` | `'bottom'` | |
| `align` | `Align` | `'start'` | |
| `label` | `string` | | Accessible name of the panel. |
| `className` | `string` | | On the panel: set its width and inner layout here. |

```tsx
<Popover label="Grid" className="grid-popover"
  trigger={({ open }) => <IconButton icon={<Grid3x3 />} label="Grid settings" active={open} />}>
  {({ close }) => (
    <>
      <Field label="Spacing"><NumberField value={spacing} onChange={setSpacing} suffix="px" /></Field>
      <Button size="sm" onClick={close}>Done</Button>
    </>
  )}
</Popover>
```

**`PopoverAt`**: a popover at a point. You own the position, as with `ContextMenu`: for a panel that a right-click
leads to (the canvas's colour, where the canvas was clicked). It opens just under the point, flips and shifts to stay
inside the window, moves focus inside, keeps Tab inside, and closes on Esc and on a press outside. Esc puts focus
back as rule 6 says: with the stage, when the keyboard was nowhere.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `position` | `{ x: number; y: number } \| null` | required | Viewport coordinates (`clientX` / `clientY`); null keeps it closed. |
| `onClose` | `() => void` | required | Esc, a press outside, `close()`: set `position` back to null. |
| `label` | `string` | | Accessible name of the panel. |
| `className` | `string` | | On the panel: set its width and inner layout here. |
| `children` | `ReactNode`, or `({ close }) => ReactNode` | required | |

```tsx
<PopoverAt position={colourAt} onClose={() => setColourAt(null)} label="Canvas colour" className="k-colorpop">
  {({ close }) => (
    <ColorPanel label="Canvas colour" value={colour} onChange={setColour} swatches={BACKGROUNDS} allowAuto={false} close={close} />
  )}
</PopoverAt>
```

### Flyout

A panel that flies out beside an element you own. It is a `Popover` without the trigger wiring, for a button whose
click already means something else: on the tool rail a click arms the shape, and the corner mark, a long press, a
right-click or an arrow key opens the family. You hold `open` and decide what opens it. It opens to the right of the
anchor with their top edges in line, flips and shifts to stay inside the window, moves focus inside (an element
marked `data-autofocus`, else the first control), keeps Tab inside, and closes on Esc and on a press outside. Esc
puts focus back as rule 6 says: on the anchor when a key on it opened the flyout.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `open` | `boolean` | required | |
| `onClose` | `() => void` | required | Esc, a press outside, `close()`: set `open` to false. |
| `anchor` | `RefObject<Element \| null>` | required | The element it opens beside. A press on it is not "outside", so your own toggle does not fight the flyout. |
| `openers` | `Array<RefObject<Element \| null>>` | `[]` | Other elements that open and close it (a second button with its own toggle). A press on one is not "outside" either; without this the press closes the flyout and the click opens it again. |
| `side` | `Side` | `'right'` | |
| `align` | `Align` | `'start'` | |
| `label` | `string` | | Accessible name of the panel. |
| `className` | `string` | | On the panel: set its width and inner layout here. |
| `children` | `ReactNode`, or `({ close }) => ReactNode` | required | |

```tsx
const button = useRef<HTMLButtonElement>(null)
const [open, setOpen] = useState(false)

<IconButton ref={button} size="lg" icon={<Bot />} label="Agents" aria-haspopup="dialog" aria-expanded={open}
  onClick={armLastUsed}
  onContextMenu={(e) => { e.preventDefault(); setOpen(true) }}
  onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setOpen(true) } }} />
<Flyout open={open} onClose={() => setOpen(false)} anchor={button} label="Agents" className="rail-family">
  {({ close }) => <TileGrid aria-label="Agents" tiles={tiles} value={armed} onSelect={(id) => { arm(id); close() }} />}
</Flyout>
```

### Dialog

A modal dialog in a portal, with a scrim. Focus is trapped inside; Esc, the close button and a press on the scrim
call `onClose`; when it closes, focus goes back as rule 6 says. Only `allowInDialogs` commands fire while it is open.
Opening focus goes to an element marked `data-autofocus` (or with `autoFocus`), else the first control in the body,
else the primary button in the footer.

A dialog is never taller than the window: the header and footer stay put and the body scrolls. If you give the body
your own scrolling element (a long sheet under a filter field), make it `flex: 1 1 auto; min-height: 0` and do not
give it a fixed height. Page Up and Page Down scroll the dialog's content from wherever focus is inside it.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `open` | `boolean` | required | |
| `onClose` | `() => void` | required | Set `open` to false. |
| `title` | `ReactNode` | required | |
| `description` | `ReactNode` | | A sentence or two under the title. |
| `footer` | `ReactNode` | | The buttons, right-aligned. Cancel first, the main action last. |
| `width` | `number \| string` | `440` | px or any CSS length. Never wider than the viewport. |
| `className`, `children` | | | The body stacks its children with an 8px gap. |

```tsx
<Dialog open={open} onClose={close} title="Export diagram" description="Exports what is on the stage right now."
  footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" onClick={run}>Export</Button></>}>
  <Field label="Format"><Segmented fill value={format} onChange={setFormat} options={formats} /></Field>
</Dialog>
```

### FloatWindow

A window that floats over the stage and is not a dialog: a head with its name, whatever the head holds, and the x
at the head's right, where every x of the app is; under it the body. It takes no keyboard by itself and traps
none. Only the x calls `onClose`: Escape does not (Escape gives the keyboard back to the stage, as on every bar).
Its user says how wide it is (a class), what stays when it is closed and how it comes back. A body handed
`bodyMost` is never taller than it and scrolls past it, so the head and the x stay in sight (a long list in a
low stage: hand six tenths of the stage's height less the head). The window is a named group (`role="group"`,
named by `title`); it is no toolbar and carries no `data-stage-bar`. The key that moves
the keyboard to the next part of the window lands in its body, on the first control there, never on the x: the
body carries the kit's `keyboardEntry` (`src/ui/kit/keyboardEntry.ts`). Where a run is watched in the simple UI
that key lands on Play first, and its next press goes into the window's body. What stays of a window that is put away
carries it too (spread `keyboardEntry` on it), so the key that reached the x reaches the way back.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `title` | `string` | required | The window's name: at the head's left, and its name for a screen reader. |
| `head` | `ReactNode` | | What the head holds beside the name. |
| `closeLabel` | `string` | required | What the x does, in words: its name and its tooltip. |
| `onClose` | `() => void` | required | The x was pressed. |
| `bodyMost` | `number` | | px. The body scrolls past it. |
| `moveTitle` | `string` | with `onPlace` | What moving it is called: "Move the phases’ window". The grip's name and the start of the tooltip on the window's head. |
| `at` | `{ x, y } \| null` | with `onPlace` | Where a person put it: its top left corner from the frame's corner, in px. `null`: its first place, where the sheet lays it. |
| `onPlace` | `(at) => void` | | Handed, the window is moved by its head. Told ONCE as a move ends: the new place, `null` for the first place. |
| `within` | `() => WindowFrame \| null` | with `onPlace` | Asked whenever the window is placed: `{ corner, box }` in the page's px: the corner `at` is counted from and the box the window stays inside. |
| `className`, `children`, `ref` | | | Every other attribute goes to the window's element. |

**Moved by its head** (handed `onPlace`; the sums are the pure `src/ui/kit/headDrag.ts`: `clampInto`, `settled`,
`stepOf`, `shrunk`, with the figures `DRAG_BEGINS` 4, `SNAPS_HOME` 12, `STEP` 16, `LONG_STEP` 64). The handle is the
head and what it holds, less the x and every control. A mouse, a track pad and a finger are one drag (pointer
events, `touch-action: none`): it begins after 4 px, takes the pointer, never reaches the drawing and leaves the
keyboard where it was; the window follows at once and `onPlace` is called at the drop. Escape in the middle puts
the window back. A double press on the head, or a drop within 12 px of the first place, is the first place again
(`onPlace(null)`). **By keys**: the grip on the head's top edge is a control (Tab reaches it; a command of the
window's user may put the keyboard on it): the arrows move the window 16 px, with Shift 64, Enter puts it back in
its place, and `onPlace` is called once, as the grip gives the keyboard back (Tab, Escape, a press elsewhere);
while the grip has the keyboard the keys are said in words beside the window (`MOVED_BY_KEYS`). No function key
moves anything. The window never leaves the seat its user's sheet gives it: moved, it is drawn from there by a
transform, so its user's layout is the same in every state and the first place can be read at any moment. The
place shown is `at` brought inside `within` (where the window is larger, its top and its left win and the body
scrolls); a clamp never calls `onPlace`. The window carries `data-moved` while `at` is not `null`, and
`data-moving` while a move is under way. Its user keeps `at` (the phases' window: `src/ui/phases/windowKept.ts`).

```tsx
<FloatWindow title="Phases" head={<PhaseNamed phase={phase} phases={phases} />} closeLabel="Hide the phases’ window"
  onClose={putWindowAway} moveTitle="Move the phases’ window" at={at} onPlace={placeWindow} within={within} className="ph-bar">
  …rows
</FloatWindow>
```

### Slider

A horizontal slider. Arrows step; Shift+arrows, PageUp and PageDown step ×10; Home / End jump to the ends.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `value` | `number` | required | |
| `onChange` | `(value: number) => void` | required | Already clamped and snapped to `step`. |
| `onChangeStart`, `onChangeEnd` | `() => void` | | Bracket each drag and each key hold (one undo step). |
| `min`, `max`, `step` | `number` | `0`, `100`, `1` | |
| `label` | `string` | | Shown above the track with the value on the right. Without it the value sits after the track. |
| `format` | `(value: number) => string` | the number | Text of the value readout. |
| `showValue` | `boolean` | `true` | |
| `aria-describedby` | `string` | | Ids of elements that say more about the slider. Read after the hint of the `Field` around it. |
| `disabled`, `className`, `id`, `aria-label`, `ref` | | | `ref` is the track (`role="slider"`). |

A `Tooltip` can go straight around a `Slider` (it also takes `onPointerEnter`, `onPointerLeave`, `onPointerDown`,
`onFocus` and `onBlur` for that): hovering any part of it, label and value included, shows the tooltip, keyboard focus
on the track shows it at once, and while it shows the track is described by it.

```tsx
<Field label="Opacity">
  <Slider value={opacity} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`}
    onChange={setOpacity} onChangeStart={begin} onChangeEnd={commit} />
</Field>
```

### NumberField

A compact number input. It commits on Enter, on blur, on ↑ / ↓, while scrubbing and just before a keyboard command
runs (⌘S; see `onCommit` under TextField), never on each keystroke. Typing
accepts a decimal comma, a trailing unit and simple arithmetic (`160/2`, `80+12`); anything else reverts. Esc undoes
the typing.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `value` | `number \| null` | required | `null` = no single value: shows the placeholder. |
| `onChange` | `(value: number) => void` | required | A committed value, clamped to `min` / `max` and rounded to `precision`. Where the owner leaves `value` as it was, the field shows `value` again and steps from it. |
| `onChangeStart`, `onChangeEnd` | `() => void` | | Bracket a label scrub and a held ↑ / ↓ (one undo step). |
| `min`, `max` | `number` | none | |
| `step` | `number` | `1` | For ↑ / ↓ and per pixel of scrubbing. Shift ×10, Alt ×0.1. |
| `arrowsType` | `boolean` | `false` | ↑ / ↓ change the number in the field as typing does and commit nothing: Enter or blur commits it once, Esc takes it back. |
| `precision` | `number` | decimals of `step`, at least 2 | Most decimals kept and shown. `0` for whole numbers. |
| `suffix` | `string` | | Unit after the number: `'°'`, `'px'`. |
| `label` | `string` | | A letter or two in front (`'W'`). Drag it sideways to scrub the value. |
| `placeholder` | `string` | `'Mixed'` | Shown while `value` is `null`. |
| `aria-describedby` | `string` | | Ids of elements that say more about the field. Read after the hint of the `Field` around it. |
| `size`, `disabled`, `className`, `id`, `aria-label`, `ref` | | | `ref` is the `<input>`. |

A `Tooltip` can go straight around a `NumberField` (it also takes `onPointerEnter`, `onPointerLeave`, `onPointerDown`,
`onFocus` and `onBlur` for that): hovering anywhere on the field shows it, and while it shows, the input itself is
described by it, so a screen reader reads the explanation with the field. On a touch screen a finger held on the
letter or the unit gets the tooltip and lifting it leaves the cursor where it was; a tap there puts the cursor in the
field, and a finger on the number itself is the text's (it selects and pastes).

```tsx
<Field label="Size">
  <NumberField label="W" value={width} min={40} onChange={setWidth} onChangeStart={begin} onChangeEnd={commit} />
  <NumberField label="H" value={height} min={30} onChange={setHeight} onChangeStart={begin} onChangeEnd={commit} />
</Field>
<NumberField aria-label="Rotation" value={angle} step={15} suffix="°" onChange={setAngle} />
<Tooltip content="Width: left to right">
  <NumberField label="W" aria-label="Width" value={width} onChange={setWidth} />
</Tooltip>
```

### TextField, TextArea

`onChange` fires on every keystroke; `onCommit` on Enter (TextArea: ⌘/Ctrl+Enter) and on leaving the field after the
text changed. Both pass through the native attributes (`placeholder`, `maxLength`, `autoFocus`, `onKeyDown`…); a
handler of yours that calls `preventDefault()` on a key stops the kit's own handling of it.

Enter (⌘/Ctrl+Enter) is the person saying "done", so it calls `onCommit` every time, with the text as it stands,
changed or not: a rename box closes on it either way. Leaving the field and a command chord only hand over a text
that differs from the one the field had when it took the keyboard (or from the last one the kit committed). Two
things follow for your code. A field that stands for several different texts (an empty box with the placeholder
"Mixed") must refuse its own empty text in `onCommit`, or Enter blanks them all. And if you commit on a key of your
own (with `preventDefault()`), the kit has not heard of that commit: hand your draft over in `onBlur` yourself.

`onCommit` also fires just before a command runs from the keyboard: on the chord of a command that is registered
with `allowInInputs` (⌘S, ⌘E, ⌘K, ⌥⌘. or F6…: the only commands that run while a field has focus) a field whose text
changed hands it over first, so "Save" never writes the file without what is still being typed. Every other key
commits nothing, because it is the field's or the browser's: ⌘A, ⌘C, ⌘V, ⌘X, ⌘Z and ⌘ with arrows, Ctrl+E, F, B, K…
on macOS (they move the caret there; commands use ⌘), Ctrl+Home / End on Windows, AltGr.

While an input method is putting a word together (Japanese, Chinese, Korean…) its keys are its own: Enter accepts a
candidate and Esc takes one back, and the kit's fields (`TextField`, `TextArea`, `NumberField`) neither commit nor
leave on them. The popover, flyout or dialog around the field does not close on that Esc either (keyboard rule 8).
Your own `onKeyDown` still sees those keys first, so a handler that acts on Enter, Esc or the arrows has to let them
pass. The kit exports the test it uses itself (it covers key code 229, which is how Safari marks the key that ends a
composition):

```tsx
import { TextField, isImeKey } from '../ui/kit'

<TextField value={name} onChange={setName} onKeyDown={(e) => {
  if (isImeKey(e.nativeEvent)) return // the input method's key, not a rename's Enter or Esc
  if (e.key === 'Enter') finish()
}} />
```

A `TextArea` becomes a message box with `onSubmit` (Enter sends, Shift+Enter makes a new line, an Enter that
finishes an IME composition is left alone) and `maxRows` (it grows with its text from `rows` up to that many lines,
then scrolls). Such a box is fitted to its words when they change, when its width changes and when a font arrives:
on a first visit the words (or the placeholder) are laid out in a stand-in font until the web font is in, and may
wrap onto another line until then.

| Prop | Type | |
| --- | --- | --- |
| `value` | `string` | required |
| `onChange` | `(value: string) => void` | required |
| `onCommit` | `(value: string) => void` | Use for anything that should be one undo step. |
| `invalid` | `boolean` | Marks a value that will not be accepted. |
| `icon` | `ReactNode` | TextField only: leading icon. |
| `size` | `'sm' \| 'md'` | TextField only. |
| `rows` | `number` | TextArea only. Default 3. |
| `maxRows` | `number` | TextArea only. Grow with the text up to this many lines. |
| `onSubmit` | `(value: string) => void` | TextArea only. Enter calls it; Shift+Enter makes a new line. |
| `ref` | | The `<input>` / `<textarea>`. |

```tsx
<TextField icon={<Search />} placeholder="Search shapes" value={query} onChange={setQuery} />
<TextField value={name} onChange={setName} onCommit={(v) => renameLayer(id, v)} />
<Field label="Notes" stack><TextArea value={notes} onChange={setNotes} onCommit={saveNotes} /></Field>

// A message box. To give Esc a meaning of your own (stop the agent), handle it and call preventDefault():
<TextArea aria-label="Message" rows={1} maxRows={8} placeholder="Ask the agent" value={draft} onChange={setDraft}
  onSubmit={send} onKeyDown={(e) => { if (e.key === 'Escape' && working) { e.preventDefault(); stop() } }} />
```

### Select

A compact dropdown for choosing one option (a custom list styled like the menus, not the native select). Keyboard:
↑, ↓, Enter or Space open the list; in the list ↑ / ↓ / Home / End move, typing jumps to a label, Enter or Space
chooses, Esc closes. Typing while the list is closed changes the value directly.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `value` | `T \| null` | required | `null`, or a value that is not among the options, shows the placeholder. |
| `options` | `{ value: T; label: string; description?: string; icon?: ReactNode; disabled?: boolean }[]` | required | `description` is a second, quieter line in the open list ("Installed"); the closed select shows the label only. |
| `onChange` | `(value: T) => void` | required | |
| `placeholder` | `string` | `'Choose'` | |
| `side` | `Side` | `'bottom'` | Which side of the select the list opens on (`'top'` for a select in a bar that floats above what it is about). It flips when there is no room there. |
| `size`, `disabled`, `className`, `id`, `aria-label` | | | |

`T` is inferred from the options (`Select<ShapeKind>`).

```tsx
<Field label="Kind">
  <Select value={kind} onChange={setKind} options={[
    { value: 'roundedBox', label: 'Rounded box', icon: <SquareRoundCorner /> },
    { value: 'diamond', label: 'Diamond', icon: <Diamond /> },
  ]} />
</Field>
```

### Segmented

A few mutually exclusive options side by side (a radio group). One Tab stop; ← / → (and ↑ / ↓) move to the
neighbouring option and choose it; Home / End jump to the ends. Inside a `Toolbar` the arrows carry on to the next
toolbar control at either end.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `value` | `T` | required | |
| `options` | `{ value: T; label?: string; icon?: ReactNode; title?: string; shortcut?: string; disabled?: boolean }[]` | required | No `label` = icon-only: give it a `title`. `title` / `shortcut` show in a tooltip. |
| `onChange` | `(value: T) => void` | required | |
| `size` | `'sm' \| 'md'` | `'md'` | |
| `fill` | `boolean` | `false` | Stretch to the container with equal-width options. |
| `wrap` | `boolean` | `false` | Let the options go onto a second row where one row has no room for them. |
| `disabled`, `className`, `aria-label` | | | |

```tsx
<Segmented aria-label="View mode" value={mode} onChange={setMode} options={[
  { value: '2d', label: '2D', title: 'Flat view', shortcut: '2' },
  { value: '3d', label: '3D', title: 'Walk around in 3D', shortcut: '3' },
]} />
```

### Tabs, TabPanel

**`Tabs`**: a strip of tabs across the top of a panel; each shows a different view of the same space (the side
panel's Design and Agent). One Tab stop; ← / → move to the neighbouring tab and show it, Home / End jump to the ends.
Use `Segmented` instead for a setting with a few values.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `value` | `T` | required | The tab that is showing. |
| `tabs` | `{ value: T; label: string; icon?: ReactNode; title?: string; shortcut?: string; disabled?: boolean }[]` | required | `title` / `shortcut` show in a tooltip. |
| `onChange` | `(value: T) => void` | required | |
| `id` | `string` | | Ties the strip to its `TabPanel`s. |
| `size` | `'sm' \| 'md'` | `'md'` | 30 / 36px tall. |
| `className`, `aria-label` | | | |

**`TabPanel`**: the view a tab shows. Props: `tabs` (the `id` of its `Tabs`), `value` (the tab that shows it), plus
`<div>` attributes. Keep every panel mounted and set `hidden` on the ones that are not showing, so each keeps its
state (scroll position, a draft) while another tab is open.

```tsx
<Tabs id="side" aria-label="Side panel" value={tab} onChange={setTab} tabs={[
  { value: 'design', label: 'Design' },
  { value: 'agent', label: 'Agent', shortcut: 'J' },
]} />
<TabPanel tabs="side" value="design" hidden={tab !== 'design'} className="side__panel">…</TabPanel>
<TabPanel tabs="side" value="agent" hidden={tab !== 'agent'} className="side__panel">…</TabPanel>
```

### Switch, Checkbox

`Switch`: an on / off setting that takes effect immediately. `Checkbox`: an option in a list or form. Space toggles;
so does Enter.

| Prop | Type | |
| --- | --- | --- |
| `checked` | `boolean` | required |
| `onChange` | `(checked: boolean) => void` | required |
| `label` | `ReactNode` | Text after the control; clicking it toggles too. Leave it out inside a `Field`. |
| `indeterminate` | `boolean` | Checkbox only: a dash instead of a tick. |
| `disabled`, `className`, `id`, `aria-label` | | |

```tsx
<Field label="Pulse on arrival"><Switch checked={pulse} onChange={setPulse} /></Field>
<Checkbox checked={transparent} onChange={setTransparent} label="Transparent background" />
```

### ColorField, Swatch

**`ColorField`**: a colour chip that opens a palette popover: swatches, an optional "Auto", a hex field and the
system colour picker. In the palette the arrow keys move between swatches, Space or a click applies one and keeps the
palette open (to try several), Enter applies it and closes.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `value` | `string` | required | `#rgb` / `#rrggbb`, or `'auto'`. |
| `onChange` | `(value: string) => void` | required | Called with lower-case `#rrggbb`, or `'auto'`. |
| `onChangeStart`, `onChangeEnd` | `() => void` | | Bracket a session in the system colour picker (one undo step). |
| `label` | `string` | required | What the colour is for (`'Fill'`): accessible name, tooltip, popover name. |
| `swatches` | `{ id?: string; name: string; color: string }[]` | required | Hex colours. `PALETTE` and `LINE_COLORS` from `model/defaults.ts` fit as they are. |
| `allowAuto` | `boolean` | `false` | Offer "Auto" (value `'auto'`). |
| `autoPreview` | `string` | | The colour "Auto" resolves to right now, shown in the chip while the value is `'auto'`. |
| `first` | `FirstChoice` | | A choice under a word of its own before the swatches, in the place of "Auto": `word`, `title` (said at rest), `color` (shown in its chip), `checked` (it alone is ticked then) and `pick`. The fill of a shape begins with "Default" this way. |
| `showValue` | `boolean` | `false` | Show the hex code (or "Auto") beside the chip and stretch to the row: for panel rows. |
| `size` | `'sm' \| 'md'` | `'md'` | |
| `side`, `align` | `Side`, `Align` | `'bottom'`, `'start'` | Where the palette opens. |
| `children` | `ReactNode` | | What else is set of this colour, under the palette, such as how strongly the sheet of a layer wears it. |
| `tooltipSide`, `disabled`, `className` | | | |

What the button is called: `<label>: <swatch name>` when its colour is one of the `swatches` ("Fill: Red", "Layer
colour: Layer amber"), so give the swatches names worth hearing. With `showValue` the code is on screen too, so it
stays in the name, after the swatch's: "Fill: Red, #FF6B63". Any other colour is `<label>: <HEX>`, and "Auto" is
`<label>: Auto`.

**`Swatch`**: one colour chip button, for rows of quick colours in a toolbar. Passes through `<button>` attributes.

| Prop | Type | |
| --- | --- | --- |
| `color` | `string` | required. Any CSS colour. |
| `label` | `string` | required. The colour's name: accessible name and tooltip. |
| `selected` | `boolean` | Tick and ring. |
| `size` | `'sm' \| 'md'` | 16 / 20px. |
| `tooltipSide` | `Side` | |

**`Chip`**: the colour sample alone (16px), which is no button: for a place that is one already, such as the `icon`
of a menu's row (`<Chip color="#f3f5f9" auto={false} />`). `auto` marks it with an A, as in the `ColorField`.

**`ColorPanel`**: the palette a `ColorField` opens, on its own, for a colour that is chosen where there is no chip
to open it from: in a `PopoverAt` with the class `k-colorpop`. It takes what the field takes for its palette
(`ColorPanelProps`: `value`, `onChange`, `onChangeStart`, `onChangeEnd`, `label`, `swatches`, `allowAuto`,
`autoPreview`, `first`) and `close`, which Enter on a swatch calls.

```tsx
<Field label="Fill"><ColorField label="Fill" value={fill} onChange={setFill} swatches={PALETTE} showValue /></Field>
<ColorField label="Outline" value={stroke} onChange={setStroke} swatches={LINE_COLORS} allowAuto
  autoPreview={resolveStroke(node, background)} />
<Swatch color="#ff6b63" label="Red" selected={fill === '#ff6b63'} onClick={() => setFill('#ff6b63')} />
```

### TileGrid

A grid of picture tiles with their names: a shape family, a set of themes. One Tab stop; the arrow keys walk the grid
in both directions (← / → carry on into the next row, disabled tiles are stepped over), Home / End go to the ends of
the row and, with Ctrl or ⌘, of the grid, typing jumps to a name, Enter or Space chooses. The pictures are fitted
into their box, never stretched; a name takes two lines at most.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `tiles` | `{ id: string; label: string; picture: ReactNode; description?: string; disabled?: boolean }[]` | required | `description` shows in a tooltip and is read by screen readers. |
| `columns` | `number` | `3` | Tiles per row. |
| `value` | `string \| null` | | The tile shown as current (the armed shape). |
| `onSelect` | `(id, event) => void` | required | A click, Enter or Space. The event carries `shiftKey`. |
| `tileProps` | `(tile) => button attributes` | | Extra attributes for each tile's `<button>`: pointer handlers for dragging a tile out, `draggable`, `data-…`. |
| `size` | `'sm' \| 'md'` | `'md'` | Picture box 32 / 44px. |
| `className`, `aria-label`, `ref` | | | `ref` is the grid element; the tiles are its `button`s. |

To narrow the tiles by typing, put a `TextField` above the grid, filter the `tiles` you pass, and mark the field
`data-autofocus` when the grid is in a `Flyout`.

```tsx
<TileGrid aria-label="Agents" columns={3} value={armedId}
  tiles={concepts.map((c) => ({ id: c.id, label: c.name, picture: <ConceptPicture concept={c} /> }))}
  onSelect={(id, e) => arm(id, { keep: e.shiftKey })}
  tileProps={(tile) => ({ onPointerDown: (e) => startDrag(tile.id, e) })} />
```

### Section, Field, Row, Divider

**`Section`**: a titled block of a side panel. Sections stack with a hairline between them; the body stacks its
children with an 8px gap.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `title` | `string` | required | |
| `level` | `2 \| 3 \| 4` | `3` | Heading level of the title. `3` suits a section inside a panel that has an `h2` title of its own; pass `2` when the section is the panel (the layers panel), so the page's headings stay in order. |
| `actions` | `ReactNode` | | Right of the header: small icon buttons. |
| `collapsible` | `boolean` | `false` | The header folds the section away (its content stays mounted). |
| `defaultOpen` | `boolean` | `true` | Collapsible only. Where a section that keeps its own state starts. |
| `open` | `boolean` | | Collapsible only. Folds the section from outside: when given, the section shows what this says and no longer folds by itself. |
| `onOpenChange` | `(open: boolean) => void` | | Collapsible only. Called once for each press on the header, with the state that press asks for. |
| `className`, `children` | | | |

Leave `open` out and a collapsible section keeps its own state, starting from `defaultOpen` (`onOpenChange` alone
only listens). Give `open` and the section is yours to fold: a press on its header calls `onOpenChange` and nothing
else, so hold the state and hand it back. Either way the content stays mounted while folded, the header is the same
button (`aria-expanded`, Enter and Space), and a change of `open` moves keyboard focus only when it was in a control
of the section that is being folded: the header takes it then, so a field hands over what was typed and the keyboard
is not lost to the page.

```tsx
const [loadOpen, setLoadOpen] = useState(true)

<Switch checked={loadOpen} onChange={setLoadOpen} label="Show the load" />
<Section title="Load" collapsible open={loadOpen} onOpenChange={setLoadOpen}>…</Section>
```

**`Field`**: one form row: label on the left (40%), control(s) on the right. Kit controls inside are named by the
label automatically. Props: `label` (required), `hint` (a line under the control), `stack` (label above the control,
for text areas and wide controls), `className`, `children`.

**`Row`**: a horizontal group. Props: `gap` (`0`–`4`, a spacing-token step; default `2` = 8px), `align`
(`'start' | 'center' | 'end' | 'baseline' | 'stretch'`, default `'center'`), `justify`
(`'start' | 'center' | 'end' | 'between'`, default `'start'`), `wrap`, plus `<div>` attributes.

**`Divider`**: a hairline. Props: `vertical`, `className`.

```tsx
<Section title="Shape" collapsible
  actions={<IconButton size="sm" icon={<RotateCcw />} label="Reset shape" onClick={reset} />}>
  <Field label="Rotation"><NumberField value={angle} step={15} suffix="°" onChange={setAngle} /></Field>
  <Field label="Delay" hint="How long a packet waits inside this shape.">
    <NumberField value={delay} step={10} suffix="ms" onChange={setDelay} />
  </Field>
  <Row justify="end"><Button size="sm">Reset</Button><Button size="sm" variant="primary">Apply</Button></Row>
</Section>
```

### EmptyState, Progress, Spinner, StatusLine

**`EmptyState`**: fills a list or panel that has nothing in it yet and points at the next step. Props: `title`
(required; what is missing, plainly), `hint`, `action` (one button), `icon`, `className`.

**`Progress`**: a progress bar. Props: `value` (0..1; leave undefined or `null` while the amount of work is unknown
and the bar just shows activity), `label` (what is in progress; the percentage shows beside it), `className`.

**`Spinner`**: a small activity indicator. Props: `label` (for screen readers, default `'Loading'`), `size`,
`className`.

**`StatusLine`**: a quiet line that says what is going on, with a spinner while it is. The text is a polite status:
screen readers hear it when it changes, so keep it short and change it only when there is news. Props: `busy`
(shows the spinner), `icon` (in front of the text when not busy), `tone` (`'muted'` by default, `'ok'`, `'danger'`),
`action` (one small control at the end: "Show details"), `children` (the words), `className`.

```tsx
<EmptyState icon={<Bookmark />} title="No saved views yet" hint="Save a camera angle to come back to it with one key."
  action={<Button size="sm" shortcut="Alt+Shift+S" onClick={saveView}>Save this view</Button>} />
<Progress value={done / total} label="Rendering video" />
<Spinner size="sm" label="Saving" />
<StatusLine busy>Adding 3 shapes and 2 connectors</StatusLine>
<StatusLine icon={<Check />} tone="ok" action={<Button size="sm" variant="ghost" onClick={show}>Show details</Button>}>
  Changed 14 things
</StatusLine>
```

### MessageList

A scrolling log that follows its end: while content arrives it stays scrolled to the bottom, unless the person has
scrolled up to read; then it stays where they are and a "Jump to latest" button appears. It fills the space its
parent gives it (put it in a flex column, or give it a height through `className`) and stacks its children with an
8px gap. It can be focused with Tab and scrolled with the arrow keys, Page Up / Down, Home and End. "Jump to
latest" pressed from the keyboard leaves focus on the list (the button is gone by then), so the next Tab goes on to
whatever follows it. It is not a live region: announce finished answers yourself in a polite one beside it.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `children` | `ReactNode` | | The rows. |
| `pinKey` | `string \| number` | | Change it to jump to the end again and follow from there (pass the number of messages the person has sent). |
| `jumpLabel` | `string` | `'Jump to latest'` | |
| `className` | `string` | | On the outer box. |
| `aria-label`, `ref`, other `<div>` attributes | | | On the scrolling element (`role="region"` by default). |

```tsx
<MessageList aria-label="Conversation" pinKey={sentCount}>
  {messages.map((m) => <Message key={m.id} message={m} />)}
  {working && <StatusLine busy>{activity}</StatusLine>}
</MessageList>
```

### Toolbar, ToolbarGroup

**`Toolbar`**: a bar of controls with `role="toolbar"`: floating by default (`--bg-panel`, hairline, `--shadow-pop`),
or `flat` when docked in the shell. It is one Tab stop: inside, ← / → (↑ / ↓ when vertical) move between the
controls, Home / End jump to the ends, Tab leaves, and coming back returns to the control used last. Give it an
`aria-label`. You position it; the kit only draws it.

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `orientation` | `'horizontal' \| 'vertical'` | `'horizontal'` | Direction of the bar and of its arrow keys. |
| `flat` | `boolean` | `false` | No background, border or shadow (tool rail, top bar). |
| `aria-label`, `className`, `ref`, … | | | `<div>` attributes pass through. |

**`ToolbarGroup`**: a cluster of related controls; neighbouring groups get a hairline between them. `<div>`
attributes pass through (`aria-label`).

```tsx
<Toolbar aria-label="Selection">
  <ToolbarGroup aria-label="Colours">
    <ColorField label="Fill" value={fill} onChange={setFill} swatches={PALETTE} side="top" />
  </ToolbarGroup>
  <ToolbarGroup aria-label="Text">
    <IconButton icon={<Bold />} label="Bold" shortcut="Mod+B" active={bold} onClick={toggleBold} />
  </ToolbarGroup>
</Toolbar>

<Toolbar orientation="vertical" flat aria-label="Tools">…</Toolbar>
```

### cx

`cx(...classes)` joins class names and skips falsy values.

```tsx
<div className={cx('layer-row', active && 'is-active', className)} />
```

---

## 5. Recipes

**A menu from the command registry.** Titles, shortcuts, enabled and checked states all come from the command:

```tsx
import { getCommand, isEnabled, liveChord, runCommand } from '../commands/registry'
import type { MenuItem } from '../ui/kit'

function commandItem(id: string): MenuItem {
  const command = getCommand(id)
  if (!command) return { id, label: id, disabled: true }
  return {
    id,
    label: command.title,
    shortcut: liveChord(id),
    disabled: !isEnabled(command),
    checked: command.checked?.(),
    onSelect: () => runCommand(id),
  }
}

// A function, so the states are read when the menu opens:
<MenuButton label="Edit" items={() => [commandItem('edit.undo'), commandItem('edit.redo'), { type: 'separator' }, commandItem('edit.delete')]} />
```

**A button for a command**, with its shortcut in the tooltip:

```tsx
<IconButton icon={<Copy />} label="Duplicate" shortcut={liveChord('edit.duplicate')}
  onClick={() => runCommand('edit.duplicate')} />
```

**An app dialog.** Drive `open` from the UI store so the registry knows a dialog is up as well:

```tsx
const open = useUI((s) => s.dialog === 'export')
<Dialog open={open} onClose={() => useUI.getState().openDialog(null)} title="Export diagram">…</Dialog>
```

**Styling your own parts next to kit parts.** Use the same tokens and states: rows 28px tall (`--control-h`), hover
`--bg-hover`, current row `--accent-soft`, muted text `--text-muted`, hairlines `--line`. Floating things that are
not kit components should use `z-index: var(--z-popover)`; kit layers opened from inside a `Dialog` stack above it
on their own.
