# BPMN

> Business processes: events, tasks, gateways, pools and lanes. A process drawn with this pack runs in AI factory.

## When to use it

> When you draw who does what in a process and in which order, and want to see where work waits.

## How the shapes go together

> A task stands in the lane of who does it, and lanes in a pool. A sequence flow is a solid arrow, a message flow a dashed arrow, and a default flow an arrow with the word else.

The pack says its author is "Superglass", its version is "1.0.0", its license is "MIT".

16 shapes.

## Shapes

| Shape | Id | What it is for | Drawn as |
| --- | --- | --- | --- |
| Task | task | A piece of work that one person or one system does | An outline |
| Sub-process | sub-process | Work with a process of its own: the command "Create a diagram inside" lets you draw it | Its own picture |
| Start event | start-event | Where a process begins | Its own picture |
| Message start | message-start | The process begins when a message arrives | Its own picture |
| Timer start | timer-start | The process begins at a set time, or again and again | Its own picture |
| Message event | message-event | A message is sent or awaited on the way | Its own picture |
| Timer wait | timer-wait | The flow waits here for a time | Its own picture |
| End event | end-event | Where one path of the process ends | Its own picture |
| Terminate end | terminate-end | Where the whole process ends at once, every path of it | Its own picture |
| Exclusive gateway | exclusive-gateway | A choice: the work goes one way out, never two | Its own picture |
| Parallel gateway | parallel-gateway | Every way out is taken at once; as a join it waits for all | Its own picture |
| Inclusive gateway | inclusive-gateway | One or more ways out are taken: each whose condition holds | Its own picture |
| Pool | pool | One participant: a company, a team or a system | An outline |
| Lane | lane | One role inside a pool: lay its tasks in it | An outline |
| Data object | data-object | A document or a record that a task reads or writes | Its own picture |
| Data store | data-store | Where data stays after the process ends | An outline |
