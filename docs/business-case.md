# The business case on one page

In a workshop you ask the client three things: how long does a change take you today, how many do you finish a
day, what does one cost. Type the answers and the page stands: today beside the factory as drawn, for ONE change,
in figures large enough for the back of a room, with what it rests on said on the page.

## Where it is

- In Simulate, on the card: **Business case…** (beside "More").
- Ctrl+K (Cmd+K on a Mac), then "business case" (also "budget", "before and after", "one-pager", "ROI").
- **Save the business case as a PDF** saves the page by one press, once today is given.

The dialog opens with the cursor in "A change takes". Tab goes from field to field, Enter saves the PDF, Esc
closes. What you typed is kept in the file, as one undo step, when you leave by "Save as PDF" or "Done". Typed
numbers are never dropped in silence: Esc, the "x" and a press beside the dialog ask once ("Discard them", or go
on typing; Esc again closes without them), and close at once only where nothing was typed. A number you gave opens again as the number you gave ("40 h" as "40 h", a sum with its cents), whatever the page rounds it to: opening the dialog changes no number. "Copy as text" gives the same page as plain lines for a mail.

## What you type

| Field | What it is |
|---|---|
| A change takes | From asked for to done, today. Typed as a time: "9 days", "36 h". A day is 24 hours, a week 7 days, a month 30 days and a year 366 days: "12 months" is 360 days, "1 year" 366. |
| Changes done a day | How many changes the client finishes a day, today. |
| A change costs | What one change costs today, in dollars. |
| People's time a change | How much of people's working time one change takes today. The page says it in hours: "36 h" stays "36 h", never "1.5 days", which would read as working days. |
| An hour of a person costs | Optional. Prices people's time on the page (see "Cost of a change"). |
| Who gave these numbers | Named on the page, so a reader knows whose numbers they are. |
| or use a kept run as today | For when you drew today's factory in this file, ran it and kept the run ("Keep this run to compare with later"), and then redrew it into the new factory. The kept run gives lead time, cost and people's time; changes a day stay as typed. The page never warns that the drawing changed since: that is the use. |
| Working days a year | Optional. Adds one line by the year, shown as the multiplication it is, of the figures as the page prints them: the changes, people's hours where that row says a gain, and money only where the cost row says a difference in money. |
| With the factory: scenario | Which scenario's run is the right column. |

**How a number is read.** One way in every field: "2,5" and "2.5" are two and a half, and a comma before three
digits is a thousand ("1,250"). A point before exactly three digits ("1.000") could be a thousand or one, so the
field asks which. A time names its unit ("9 days", "9 h"): a number alone is asked for its unit, never read as
seconds. Working days are a whole number. NOTHING IS CUT TO FIT: a time over 366 days, a sum over $1,000,000,000,
more than 1,000,000 changes a day or more than 366 working days is refused at its field in a sentence that says
the most the field takes, and until it is put right the page prints no figure for that field and nothing is saved.

## What each row is

- **Lead time of a change.** Today: as given. With the factory: the typical lead time of the changes that were
  done in the run (half took less), and beside it the slow one (19 in 20 took less). Both are elapsed time:
  nights and weekends are counted.
- **Changes done a day.** With the factory: what the run got done of what was sent, as Simulate's card says it
  ("11 of 13"). A day here is a WORKING day: the hours the office was open while the run lasted, over the hours of
  one office day. So a run of one working day in which 11 were done is "11 a day"; Simulate's card says the same
  run by the hour of the clock ("1.4 an hour"). Both are the same run.
- **Cost of a change.** All the money of the run over the changes done; the money spent on work that was not
  finished is in it, and the page says how much that was.
- **People's time a change.** The time people worked on one change, on average over the changes done.

Under each column the page says in one word where its figures come from: "given" (or "a kept run") under Today,
"simulated" under With the factory. The load is "assumed", in its line under "What this rests on".

## What the page never claims

- **No "more a day" where the factory merely kept up.** How many changes arrive is a number you typed in the
  scenario: an assumption, not a result. Where the run finished what was sent, the row says "it kept up with what
  was sent" and prints no gain. Only where more was sent than the factory could finish is its rate what it can do,
  and only then is the difference from today printed.
- **No saving in money between a cost with people in it and one without.** Where people work at shapes that have
  no "Costs an hour", the row reads "$1.52 of machines and 5 min of people" and no difference is printed. Type "An
  hour of a person costs", or set "Costs an hour" on the shapes where people work, and the row is one sum with its
  difference and "of which people".
- **No false exactness.** A difference from a number you typed is said in that number's unit, rounded as you typed
  it: "9 days" against 1 h is "about 9 days sooner".
- **No gain from a figure the run does not have.** A run that says 0 s or $0 has no time or cost set on its
  shapes: the row says so and prints no gain.
- **Nothing by the year** unless you type the working days of a year.
- **No gain from shapes that have no numbers.** Where the run says 0 s or $0 (lead time, cost, people's time), the row says "no gain is said" and why, and the year's line leaves it out.
- **Nothing from a field it cannot read.** While a field's text is no number ("three"), nothing is saved, as a page or in the file: the dialog's last line names the field and what to type, and the greyed buttons say the same.
- **What building and running the factory itself costs** is not in it, and the page says so.

Where a scenario sends one piece of work it has no rate: the row of changes a day is left out and a line says why.
A drawing in which nothing says how work runs has no business case: the dialog says so, and what to add to have one.

## What it does not do

The business case is made in the app only: not by MCP, the API or the command line.
