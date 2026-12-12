# Recorded runs: a trace file becomes a run on the drawing

Everything Observe shows of a scenario is simulated. A **recorded run** is the other kind: what a real system did,
read from a file a person has, placed on the shapes of the drawing and played like any other run.

**Nothing is fetched and nothing is sent anywhere.** A file is read on the machine it is on.

**Not tried with a real export**: whatever shows a recorded run says so. Every sample under
`src/factory/traces/fixtures/` and the one trace that ships (`madeUpTrace()`) are made up, and say so.

## Which files are read

A file is told by **what is in it, after parsing, never by its name**: the whole text as one JSON value; failing
that, every line that is not empty as one (lines end in `\n` or `\r\n`; a byte order mark is passed over). A
line that does not begin and end as a JSON object or list does is counted as one that could not be read without
being handed to the parser, and a text whose first 10,000 lines hold no trace is not read on: a text of millions
of lines that is no trace is refused at once.

| What is in it | It is | Read? |
|---|---|---|
| A top-level `resourceSpans`, in the whole or in the first line that parses | OpenTelemetry's traces as JSON (OTLP): one object, or one a line as the collector's file exporter writes | **Yes** |
| `Traces` with `Segments` | AWS X-Ray's `BatchGetTraces` (where CloudWatch's traces are read from): each segment's `Document` as JSON text inside the JSON, or as an object | **Yes** |
| `format: 'superglass-run'` | A run saved from Superglass | A recorded one (`source: 'recorded'`): **read by `readSavedRun` and `readTrace`**, as it was written ([A saved recorded run](#a-saved-recorded-run)); **the app's door opens one** (a file let go on the app, "Open a recorded run…"); **the automation (the server, the command line, the MCP server) does not open one** and answers "This is a recorded run saved from Superglass. Opening one again is not built yet." A simulated one: refused, "This is a simulated run saved from Superglass. Opening one again is not built yet: play its scenario instead." |
| `format: 'superglass'` | A diagram | Refused: "This is a Superglass diagram: open it with Open diagram." |
| `events` with `message`, or `results` of rows of `field` and `value` | A CloudWatch Logs export | **Staged**: "This looks like a CloudWatch Logs export. Superglass does not read it yet: the shape of its spans has to be confirmed with a real file. What is read today is AWS X-Ray's BatchGetTraces: aws xray batch-get-traces --trace-ids <id> > last-night.json" |
| `data` with `traceID` and `spans`; `batches`; a first value with `context.trace_id`; only `resourceMetrics` or `resourceLogs` | Jaeger's download; Grafana Tempo's answer; an SDK's console print; metrics or logs | Refused, each by its name |
| NUL characters or U+FFFD in the first 200 characters | UTF-16 (Windows PowerShell 5) or a binary file (protobuf, zstd) | Refused: "This file is not UTF-8 text." |
| Anything else | | "This is none of the files Superglass reads as a recorded run: OpenTelemetry traces as JSON (OTLP), or AWS X-Ray's BatchGetTraces." |

**No refusal quotes the file's text or passes on a parser's message.** A model may point the command line or the
MCP server at any file: a refusal must not hand it the head of a key file. `headKind(head)` tells from the first
1,024 characters, before anything is parsed, whether a text is a diagram, a run file, a trace or not known yet.

### How a person comes by a file

- **The collector's file exporter** (`file`, with `format: json`) writes one object a line, one line for each
  batch: the spans of one trace lie in several lines, in any order. A file copied while the collector writes has a
  last line that is cut: the lines before it are read, and the cut one is said.
- **A program's own export**, or a tool's "export as OTLP": one object.
- **For an agent on AWS**, what is read is X-Ray's answer:
  `aws xray get-trace-summaries --start-time <from> --end-time <to>` lists the ids, then
  `aws xray batch-get-traces --trace-ids <id> > last-night.json` writes the file. What that file will not show:
  no tokens, no cost, and no names of agents, tools or models as OpenTelemetry's conventions say them. A program
  that writes OTLP itself, or a collector beside it, shows them.

### What is read of an X-Ray trace

A segment and each of its subsegments, to any depth, is a span: a **step** by its `name`. A subsegment that is a
call of an AWS service (`namespace: 'aws'`) named "Bedrock Runtime" or "Bedrock" is a **model** served by
`aws.bedrock`, so it lands on the one shape of Bedrock (a guess, and said). A segment whose `parent_id` names a
subsegment hangs under it: the call and the function it reached are then one visit where only one of them has a
shape, and where both stand on one shape (rule 6 places a function's segment by its `origin` on the one shape of
AWS Lambda, where the call of Lambda stands). Read, and nothing else: `id`, `name`, `trace_id`, `parent_id`, `start_time` and `end_time` (seconds since
1970 as numbers, rounded to whole microseconds before anything is worked out with them), `in_progress` (still
open), `namespace`, `origin`, `fault`, `error` and `throttle` (a failure), and of `cause` the first exception's
`message` (a `cause` that is a text names a cause elsewhere: no words). **Never read**: `annotations`, `metadata`,
`http`, `sql`, `user` and whatever attributes an exporter put there, `gen_ai` ones too: what was said in a run
could be among them, and whether AgentCore's attributes arrive there is not confirmed. So an X-Ray trace says
"cost and tokens not in the trace". The work a segment does itself (a subsegment with no `namespace`) may stand
on the shape named as its segment is, by its service's name; a call out (`aws`, `remote`) never does. A segment
whose document is not JSON is counted and said.

In OpenTelemetry's files the same holds for a call of an AWS service: a span of an AWS SDK (`rpc.system` is
`aws-api`) carries the service name of the program that made the call, and is not OF that service. It is read
with no service, so it is never placed on its caller's shape by that name (rule 5), and rule 6 lights the AWS
shape, in both formats alike. Every other span of the program keeps its service.

## What is read of a span, and what never is

`resourceSpans[].scopeSpans[].spans[]`. Read leniently in six ways: a time or a count as a decimal string or a
number; a status code as a number or a word; a root with an empty `parentSpanId` or with none; ids in any case, as
opaque text; attributes as a list of `{ key, value }` or as a plain object (not confirmed); `scopeSpans` or
`instrumentationLibrarySpans`. Every key that is not known is ignored.

**Read, and nothing else**: the resource's `service.name`; `gen_ai.operation.name` (else the first word of the
span's name when it is `chat`, `text_completion`, `generate_content`, `embeddings`, `invoke_agent`, `create_agent`
or `execute_tool`); `gen_ai.agent.name`; `gen_ai.tool.name`; `gen_ai.request.model`, else `gen_ai.response.model`;
`gen_ai.provider.name`, else `gen_ai.system`; `gen_ai.usage.input_tokens`, else `gen_ai.usage.prompt_tokens`;
`gen_ai.usage.output_tokens`, else `gen_ai.usage.completion_tokens`; `rpc.service` where `rpc.system` is `aws-api`;
`gen_ai.usage.cost` and the app's own `superglass.cost` (dollars); `superglass.shape` (a shape's id or its text: how a
system of your own lands exactly) and `superglass.why` (one line, 120 characters: why the trace puts it there); `superglass.made_up` on the resource (the file says of itself that no system wrote
it); the status and its message; of the events only `exception`, and of it `exception.message`. The app's own names
are also read with the app's earlier name before the dot, so a system that already sets them needs no change. If a
span has both, the new one counts.

One name that is **not sure** is read, leniently: `gen_ai.usage.total_tokens`, only where a span has neither count
of its own. It is kept as a third sum (a total alone), never added to tokens in or out.

**What a span is, and the name its row goes by**: an agent by its agent's name, a tool by its tool's name, a model
by the model asked (else the one that answered); else a step by the span's own name.

**What was said in a run is never read**: `gen_ai.input.messages`, `gen_ai.output.messages`,
`gen_ai.system_instructions`, `gen_ai.prompt`, `gen_ai.completion`, `gen_ai.tool.call.arguments`,
`gen_ai.tool.call.result`, `input.value`, `output.value`, and every message event. The reader looks for the names
under "Read, and nothing else" and for no other, so a prompt of a hundred thousand characters leaves no word in a
record, a report or a saved run.

**Names are data.** An attribute is found by walking the list and comparing keys, never by turning the list into
an object, and whatever is keyed by something the file wrote (a name, a trace's id, a span's id) is a `Map`. Of a
key that is twice in a list the first value counts; of a key that is twice in a plain object `JSON.parse` has
kept the last. A name is compared whole and kept as one line: control characters and the marks that turn the
direction of text are taken out, and it is cut so that it is 200 characters in all, its true length among them
("ABCDEFGHIJKLMNOPQRSTUVWX… (10,000 characters)"). Two long names that begin alike and are as long are kept alike
and are still two names: each is a row of its own, on its own shape.

**Time.** A time is a string of 1 to 20 digits, or a JSON number that is whole and not negative: nanoseconds since
1970. 0 is the earliest start within the 366 days that hold the most spans, so one time written in seconds does
not empty the file. Where two stretches of 366 days hold as many spans the later one is read (a file of two spans,
one of them written in seconds: a real trace is of today, and a time that was written wrong is nearly always too
early). Every moment is said in **UTC**, as the trace wrote it, and the record's clock is UTC, so that
one file is one record everywhere. A span with no end, or an end of 0, is still open. A child that begins before
its parent is kept as written.

**Never in silence.** Each of these is counted and said in one sentence: a line that is not JSON, by its number
and never by what is in it ("1 line could not be read. The file may have been copied while it was being written.
Line 4."; the first ten are numbered, the rest counted); a line of metrics or logs; a time that cannot be used; a
span more than 366 days from the rest; a span with no end; an end before its start (it has no length); a parent
that is not in the file; a span that is there twice (the first counts); a ring of parents (cut at the span that
began first); spans past a limit; a span that is shown under the span that was open when it began, though no span
over it has a shape; tokens and a cost that only spans with no shape say.

## Placing: one row a name

Every shape that takes part in a run can hold spans, a shape inside a shape too. A row of the table is **one name
of the trace**, and all its spans go to one shape. Names are compared folded: lower case, every run of characters
that are neither letters nor digits one space, and a first word "Amazon" or "AWS" left off both sides
("billing-agent" is "Billing agent"; "DynamoDB" is the shape "AWS DynamoDB"). The first rule wins:

1. **Your word**: the shape you chose for a name, or no shape; and the names you left out before.
2. **Kept with the diagram**: the name is among those in the fact "Trace names" of exactly one shape (names
   separated by commas).
3. **The trace's own word**: spans with `superglass.shape` are a row of their own, on the shape with that id, else on
   the one shape with that text. Where the trace also says why (`superglass.why`), the row says it. The word
   `superglass:none` is the trace saying that the span stands on no shape: the row has none, says why, and no later
   rule guesses (a drawing whose shapes stand for AWS resources writes both: `docs/live-aws.md`). The same word
   with the app's earlier name before the colon means the same.
4. **By its name**: the name is the text on exactly one shape. On several it has no shape, and the row says why
   ("3 shapes are called Search").
5. **By its service's name**, for a step whose spans are all of one service.
6. **By its AWS service**, for a step whose spans are all calls of one AWS service (OpenTelemetry: `rpc.service`
   where `rpc.system` is `aws-api`; X-Ray: a subsegment with `namespace: 'aws'` by its `name`, a segment by the
   service in its `origin`, "AWS::Lambda::Function" being Lambda): the service's word is the label or the name of
   exactly one AWS concept of the catalogue, and exactly one shape of the drawing is of that concept. So a call
   of "DynamoDB" lands on the shape you made from AWS DynamoDB whatever you named it, and the function a
   call of Lambda reached stands with that call on the one shape of AWS Lambda.
7. **By who serves it**, for a model: the AWS concept the provider's word names (`aws.bedrock` is AWS
   Bedrock), when exactly one shape is of it.
8. **By its kind**, for a model: the one shape of the catalogue's family of models. Never for a tool or an agent:
   a wrong shape lit is worse than a row that asks.

The table of rules 6 and 7 is read from the catalogue of concepts (`src/model/aws.ts`) and holds no row the
catalogue does not state: each AWS concept by its label and by its name, compared folded and with the spaces
taken out ("StepFunctions" is "AWS Step Functions"). An SDK's own word for a part of a service that the catalogue
does not list ("Bedrock Agent Runtime") names nothing. **One such word is read, in both formats, because it is the
call an agent on AWS makes most**: a call of "Bedrock Runtime" ("BedrockRuntime", "Bedrock") is no step but a
**model** served by `aws.bedrock`, named by the service's word where the span names no model: X-Ray's subsegment
of that name, and OpenTelemetry's span with `rpc.system` `aws-api` and that `rpc.service`. It lands on the one
shape of Bedrock by rule 7, as a guess. (Which SDK writes which of the three is not confirmed by a real file.) A step's own name on a shape (rule 4) and its service's name on a
shape (rule 5) come first: a function that has a shape of its own, named as the function is, stands there.

**One collision of rules 4 and 6 is settled apart.** A tool is often named as the function it calls ("send_reply"
and the function "send-reply" are one name, compared folded). The function's own segment hangs under the tool's
call of the AWS service, and by rule 4 it would land on the tool's shape again: a call from the service back into
the tool that made the call, which no drawing has a connector for. So: where a step hangs under a call of an AWS
service, and the shape rule 4 gives it is the shape of a span over that call in the same trace, **the step goes
with the call**, to the shape the call went to, as a guess (said as placed by its AWS service). The call and the
function it reached are then one visit. This holds only where every span of that name is such a span and their
calls all went to one shape; your word, a kept name and the trace's own word come first as always; and where the
call has no shape, the step stays part of the tool's visit as rule 4 has it. Everywhere else a function's own
shape wins.

Rules 5 to 8 are guesses, and the row says so. **The first rule wins before the limit of names is asked**: a name
that a rule places, and a name you have said a word of, always has its row, wherever it stands in the file. The
limit counts the names that ask.

**What leaves the machine: the names you keep with the diagram, and nothing else.** A kept name is written into
the fact "Trace names" of its shape, so that the next trace asks nothing. It is then part of the diagram: saved in
its file, and read by whoever reads the diagram, the agent in the chat too. This is why only plain names are kept
(letters, digits, spaces and `. _ - : / @ + ( ) { }`, 60 characters at most: a route as OpenTelemetry writes it,
"GET /orders/{id}", is plain), and why a name that no longer fits the fact's 200 characters is not kept.

**A kept name moves no other name.** A fact is read folded, and before a shape's own text, so a name is kept only
where the next trace then stands as this one does. The step that went with its call (the function "send-reply"
under the tool "send_reply") is never kept: on AWS Lambda's fact it would take the tool's own spans there with it,
and it needs no fact, since where it hangs decides again with every trace. Nor is a name that reads as another
name of the same trace does while the two stand in different places. **A name that asks is a place too**: a
shape, your "no shape", and no shape with nothing said are three places. (On a drawing with a shape for AWS
Lambda and none for the tool, the function "send-reply" is guessed onto AWS Lambda and the tool "send_reply" asks.
Kept, the function's name would put the tool on AWS Lambda at the next trace, with nothing asked: so it is not
kept, and what the table showed is what is opened.) Names are held against one another whole, as the next trace
compares them: a name that was cut, and a name in the one row that stands for the names past the limit, are no
exceptions. A name with no letter and no digit ("--") is compared as nothing and found by no fact: it is never
kept. A guess that is left out so is guessed again the same way; your own word that is left out so is counted
with the names that cannot be kept.

**Your word for a name that another shape keeps moves the name.** A name is found where exactly ONE shape keeps
it: joined to a second fact it would be found by neither, and every later trace would ask again. So where you
put a name on a shape and another shape's fact holds it, `namesToKeep` answers that other fact too, with the name
taken out in every spelling that reads as it (`removed`), and the door writes both. Where no name is left in that
other fact the answer's value is empty, and the door then takes the fact "Trace names" away from the shape: no
fact is written that says nothing. Only your word does this: a guess for a name that other shapes keep is not
kept, and takes nothing out.

**Where your word cannot be kept, the name still leaves the other shape**, so that the next trace asks for it
again, as you are told ("1 name cannot be kept with the diagram: the next trace asks for it again."). Not plain,
no room on the shape you chose, or alike: left in the other shape's fact, the name would stand on the old shape
again with nothing asked. (Asking is what happens where no rule places the name by itself: a name that is the
text on a shape lands on that shape again with the next trace, whatever was taken out.) One case is the other way
round: **a name that reads as another name of the same trace
does, where that other name stands on the shape that keeps it** (you move the tool "LOOKUP" to another shape; the
step "lookup" stays on the shape whose fact holds "lookup"). A fact is read folded, so the diagram cannot keep the
two apart, and taking the name out would move the step, of which you said nothing. So nothing is taken out,
`namesToKeep` answers the name with `stays` (the shape that goes on keeping it), and the sentence says what the
next trace does: `sayNotKept(count, stays)`, "1 name cannot be kept with the diagram: the next trace puts it back
where the diagram keeps it."; of three names of which one stays, "…the next trace asks for 2 of them again and
puts 1 back where the diagram keeps it." (The dialog hands `sayNotKept` the count of the names that stay, so it
says this second form where one stays.) Where two shapes keep such a name no rule reads either of them: nothing
is taken out, and the next trace asks.

**Your "No shape" for a name that a shape keeps is answered by the same rule**, where a caller hands `namesToKeep`
the words of the table (`namesToKeep(placing, graph, { choices })`). No fact keeps a "No shape": it is remembered
in the browser, for that row of the table alone (a tool, not a step that is spelled the same). Left in the fact of
the shape that keeps it, the name would stand on that shape again for whoever opens the diagram next, so it leaves
that fact: every fact that holds it where no other name of the trace reads as it and stands elsewhere; else only
where exactly one shape keeps it and no name of the trace that reads as it stands on that shape. **Where one
stands there** (you say "No shape" of the tool "LOOKUP"; the step "lookup" stays on the shape whose fact holds
"lookup"), nothing is taken out, and the name is answered with `stays` and `noShape`: your word holds for the
trace you have open, and the next trace finds the tool on that shape again, in the browser that heard your word
as in any other. **The fact wins over what a browser remembers**: the app hands the reader no remembered name
that a shape's fact keeps, and forgets it. Such a name is not counted with the names that cannot be kept, and the
dialog says of it: "The diagram still keeps 1 of them, because another name of this trace stands on its shape by
it: the next trace finds it there, in any browser." Only a word of the table does this: a name the browser merely
remembers as left out, of which nothing is said in the table, takes nothing out of the diagram. (The dialog hands
the words of its table in, and has no step of its own for a "No shape".)

## The record

A recorded run is a run like any other (`FactoryRun` with `source: 'recorded'`); no field of a simulated run
changes. **One trace is one piece of work.**

- A span with no shape is not in the record: its tokens and cost go to the nearest placed span over it, and its
  row counts it. A trace of which nothing is placed is no piece of work. A file of which nothing is placed is
  refused, with the table, so that the names can be placed.
- A span on the same shape as the nearest placed span over it is part of that visit (a client span and the server
  span under it are one visit).
- A placed span with no placed span over it is a **stop**. The stops of a trace, in order, are the visits of one
  piece of work, with a move between two of them where a connector is drawn.
- A placed span whose nearest placed span over it stands on another shape is a **call**: it goes out along the
  connector that is drawn from that shape to this one, and its answer comes back along it.
- Where no connector is drawn, no move is made up: the pair is listed, and the list says which case it is. None
  is drawn: "No connector is drawn there." One that carries work runs the other way: "The connector between
  them is drawn the other way round." One is drawn between the two, either way, that carries no work (it says
  that one shape uses the other, or that they belong together): "A connector is drawn there, and it carries no
  work." No move is made along such a connector, and nobody says of the pair that no connector is drawn.
- A stop that begins while the stop before it is open is shown under that stop, with no way drawn, and that is
  said: its parent is not in the file, or no span over it has a shape (two tools that ran side by side under a
  span with no shape are shown one under the other, which the trace never said).
- **No wait is made up.** A trace says when a span began and ended, not what work waited for: a gap is nothing on
  the bar. There is no hold, no unit in use, no flawed work, and nothing is dropped or merged.
- **Tokens once**: a span's tokens count only where no span under it carries any (an agent's span often repeats
  the sum of its model calls).
- **Cost only where the trace says it.** Where no span does, nothing says "$0.00" or "none": it says "cost not in
  the trace". Tokens are not priced by a shape's own numbers. What only a span with no shape says (and no placed
  span over it carries) is in the trace and not in the record: the record's figures are of what is placed, and
  one sentence says the rest ("7,040 tokens are at spans with no shape: they are not counted.").
- A failed span (a status of error) leaves a mark with the trace's own words, and the visit it stands on says
  failed: its own span's, or the visit it is a part of. Observe says the words under "Worth a look", once for a
  piece of work, where the failure began ("Orders tool failed at 21.2 s: the tool refused order 0"), and on the
  card of the failed visit ("The trace says"). A piece of work is failed only where its first span failed.
- A span that carries `superglass.added` (docs/live-aws.md: a call that no span of the file records) names no piece
  of work, and the count says how many there are: "… 2 added by Superglass, not read from the file."
- `recordOf(…, { only })` makes the record of one trace of a file, with its own 0 (the first start of a span that
  is in the record; a part of a visit that began before the visit sets none): how one run of a file that
  holds a day of them plays over the time it really took. Parents that are not in the file and spans with no end
  are then counted for that run alone; what is counted for the file as a whole (a line, a time that cannot be
  used, a span twice, a ring, a limit) stays the file's count.
- A file's runs are called pieces of work where each of them is one; where some have no span on a shape the file
  is said to hold "runs" ("x.json: 3 spans of 3 runs, …"), and one sentence says how many are no piece of work.

What a recorded run says of itself is in the record (`FactoryRun.recorded`, written only into a run whose `source`
is `'recorded'`): when it was recorded, the file it was read from, how many spans were placed and on how many
shapes, the three sums of tokens, the table of names, the pairs with no connector, what is not known and what a
limit cut. The **report** beside the record carries the same facts whole, with what the record has no field for:
the table as it was applied (with what the door needs to ask again), each visit's own span name, every thing that
was left out with its sentence, and the runs the file holds.

### A saved recorded run

A recorded run saved as a file (`.superglass-run.json`) carries its facts, within the limits of a saved record, and
`readSavedRun(text)` opens it again: the record exactly as it was written, through the same validator that reads
every run file, with the report made again from its facts (`reportOf(run)`). So a saved run says what it said when
its trace was read: "Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is
simulated." There is nothing to place: a saved run holds no spans of a trace and stands on the shapes it was
recorded on; `stillPlaced(run, graph)` says which of them a drawing no longer has. `readTraceFile` answers the
spans of a file to place, so it names a saved run and does not read it; `readTrace` opens one by itself.

**The app's door opens one and writes one; the automation does not open one.** `readSavedRun` and
`readTrace` open a saved recorded run. The app's door (a file let go on the app, "Open a recorded run…") reads
one with `readSavedRun` and puts it on the stage as it was written, with no table of names to ask, since no
trace is behind it; and while a recorded run is on the stage "Save this run as a file" writes that record. The
automation (`importRun` behind the server, the command line and the MCP server) still stops at `readTraceFile`
and answers "This is a recorded run saved from Superglass. Opening one again is not built yet."

- **What a report made again does not have**, because the record has no field for it: a visit's own span name
  (the shape's name stands); the things left out, but for what the record still counts (spans past the limit, the names
  that are one row with no shape, calls too deep to be shown, placed spans whose names found no row, and the runs
  of the file of which nothing is placed, so that the file is said to hold "runs" again), each said with no limit
  named, since the limits a file was read with are not in its record ("10 spans past the limit were not read.");
  the id of a trace (there is no file to make "this piece of work alone" from), and a listed run is named by its
  label, the first stop's name with the last 8 characters of the trace's id ("Support agent 563fa330"), where the
  report of a file says the first stop's name alone; **how many spans of the file each listed run had**: a listed
  run of a report made again counts its visits in the record (9 spans of a trace that stand on 5 visits read 9 in
  the report of the file and 5 here; the record's own count of the file's spans, `recorded.spans`, stays whole),
  and it has no length where a visit of it, or of one of its calls, never ended, as in the report of the file (a
  span with no shape that never ended is in no record: such a run has its length here); **the file's own length**: what is said is the record's, so
  where spans with no shape ran on after the last placed one, "…, 50 s." of the file reads "…, 10 s." of the
  saved run (the sentence as the file was read stays in the record, as its scenario's `about`).
- **A saved record leaves out what is over its limit, and says how many**: it lists 2,000 names and 500 pairs
  at the most, a name and the file's name in 200 characters, a reason in 400. Of a table of more names it keeps
  those that have a shape or your word first, then the names that ask, in the table's order; the rest of the names with
  no shape go into the one row with no shape, and the facts count the names in that row. A name WITH a shape
  that still finds no room (a record of more than 1,999 of them: a service that writes an id into every span's
  name) is left out of the table and is never put into that row; the report made again says how many spans such
  names have: "The names of 52 placed spans are past the limit and are not listed." How many names that is, is
  not in the record.
- **A run file that was changed by hand is refused in one fixed sentence**, which neither quotes the file nor
  passes on what the validator found in it: "This is a recorded run saved from Superglass, and it cannot be opened:
  it is not as Superglass wrote it." One saved by a newer Superglass: "This recorded run was saved by a newer version of
  Superglass: update Superglass to open it."
- A recorded run that was saved before the record carried its facts opens too, and says that its date is not in
  the file. The file of a simulated run has no such part.

## The limits

| What | Limit |
|---|---|
| Text of a file | 64 MB of text (64 × 1024 × 1024 characters): more is refused before anything is parsed |
| Spans | 400,000: the first in the file's order are read, the run says it outgrew the limit, and how many were left |
| A chain of parents | of any length is read; calls are shown 64 deep: a call under more than 63 calls is added to the call above it, counted |
| Attributes of a span | 1,000 are looked at |
| A name | compared whole; kept in 200 characters in all |
| A failure's words | 2,000 characters |
| Names in the table | 2,000 names that ask (no shape, and no word of yours): the rest of them are one row with no shape. A name that a rule places always has its row |
| A value inside a list or a map of values | not followed, and there is no limit for it: of an attribute, what it holds itself is read (text, a whole number, a flag) |
| Lines that hold no trace | 10,000: a text whose first 10,000 lines that are not empty hold neither a trace nor metrics or logs is refused there, however long it goes on |
| Pairs with no connector | 500 listed (never more, whatever limit is handed in: a record lists 500) |
| A saved record's own facts | 2,000 names and 500 pairs listed; a name and the file's name 200 characters, a reason 400. A run file whose facts hold more is refused |
| Runs of a file | 2,000 listed |
| Time | 366 days from the first span to the last |

## The shape of a file

`shapeOf(text)` answers the names of a file's fields and the kinds of their values (text, text of digits, number,
list, object), 200 lines at most. Never a value, never a key that came from a list of attributes, never a key
that does not look like the name of a field. It is what can be pasted to whoever builds a reader from a real
export without a word of the export leaving the machine.

## What is staged

Not read, each for the same reason (the shape has to be confirmed with a real file, or a reader has to be
written): a simulated run saved from Superglass; CloudWatch's `aws/spans` as `aws logs`
or Logs Insights hands it out, and the console's download; an AgentCore trace with its `gen_ai` attributes;
OpenInference's and OpenLLMetry's names; cached and reasoning tokens; cost worked out from tokens; protobuf or
zstd; Jaeger, Zipkin, Tempo, LangSmith, Langfuse, Phoenix, Claude Code's sessions, a console print; links between
traces; waits. Following a system live is another feature (`docs/live-feed.md`). A span that names an AWS resource is
placed by what the shapes stand for (`docs/live-aws.md`), after a person's own choice and the names a drawing keeps;
those names are not confirmed.
