# Incident response

Draw an incident response playbook as a diagram: who answers, what they do and in which order, and what
is involved. Walk it as an exercise, then track a real response on a copy. The app runs no step of a
playbook: people do the steps and mark them on the drawing.

## Draw a playbook

The pack Incident response has four shapes: "Incident", "Response phase", "Response action" and "Evidence".
[Its page](../builtin/incident/README.md) says what each one is and where to find them. The other steps,
the forks, the alarms and the people are shapes of the other packs. Use three layers:

- Above, who answers: one shape for each role, such as "Response lead". Write roles, not names of people.
- In the middle, the response: an "Incident", then the "Response phase" shapes in a row. Put the steps of
  a phase inside it: a "Human step" for what a person does, a "Response action" where the step changes
  the system. Add what must be kept as an "Evidence".
- Below, what is involved: the accounts, keys, programs and stores.

Select a step and type who holds it in the row "Owner" of its panel. A fork is a "Decision" with its
question as its name: each connector that leaves it says one answer, such as "yes" or "not yet".
`superglass response <diagram>` prints what the drawing shows: each Incident, the Response phases in
their order, the steps of each with who holds them, each fork with its ways out, and the Evidence.

## Three examples

Open "Browse examples" in the menu File, or press Ctrl+Alt+O (Option+Cmd+O on a Mac). The tab "Security"
has three playbooks. Each opens flat: press 3 for the "3D view" to see its three layers apart.

- "A stolen access key", a case of spoofing and elevation of privilege: who does what and in which order.
- "Ransomware in a cloud account", a case of tampering and denial of service: stop the damage first, then
  find out whether the backups still hold.
- "Data leaves through a staff account", a case of repudiation and information disclosure: what is kept
  as evidence before anything is switched off, and who decides.

## Walk one as an exercise

Open an example and press Shift+2 for the Story view. Space, the key of "Play or pause the scenario",
plays it. The keys ' and ; go a step on and back, and so do Page Down and Page Up while nothing is
selected. Each step says what happens and has notes for whoever leads the exercise. "Present", Shift+5,
shows it on a bare stage, and the same key stops it.

## Track a real response

Work on a copy: "Save diagram as", Ctrl+Shift+S (Shift+Cmd+S on a Mac). In a real incident the copy is
one board beside the ticket of your team: it shows where the response stands and who holds what.

- A step is done: select it, open the list of commands, Ctrl+K (Cmd+K on a Mac), choose "Set state…"
  and type a state, such as "done". The state shows as a mark on the step.
- Someone else takes a step: change "Owner" in its panel.
- A fork is decided: select it and choose "Add a decision…". Write what was decided, why and by whom. A
  decision keeps its day, not the time of day ([decisions.md](decisions.md)).
- For a report, choose "Save the design document": it counts the states and lists the decisions
  ([design-document.md](design-document.md)).

## The STRIDE mark

The "STRIDE mark" of the pack Threat modelling says which kind of threat is meant. There are six kinds,
and their letters make the word STRIDE:

- S, Spoofing: someone pretends to be someone or something else.
- T, Tampering: something is changed that should not be.
- R, Repudiation: nobody can prove who did it.
- I, Information disclosure: someone reads what they should not.
- D, Denial of service: the service is kept from the people it is for.
- E, Elevation of privilege: someone gets rights they were never given.

Add a mark and type its kinds over it: a letter, letters with spaces between them, such as S E, or the
name of a kind. Put it beside a shape, select the two and group them: "Group", Ctrl+G (Cmd+G on a Mac).
Its kinds then apply to that shape. Grouped with an "Incident", the kinds are the incident's and count
as having a response. A mark that is in no group means nothing, and the app never works out a kind by
itself. `superglass threats <diagram>` lists each kind that is named and at which shapes, which kinds
have a response and which have none ([cli.md](cli.md)).

## Where the examples come from

Each example is drawn after one public playbook of github.com/aws-samples/aws-incident-response-playbooks
(commit 6e2341d) in our own words: IRP-CredCompromise, IRP-Ransomware and IRP-InsiderThreat. The note on
each drawing names its playbook. The third goes further than its playbook in one place, and its note says
where. Which kinds of threat each example shows is our own reading. The
examples are samples, not official advice: save a copy and make it yours.
