# UML

> Classes, use cases, components, states and sequences. Inheritance is an arrow with the word extends on it.

## When to use it

> When people who read UML must read your picture of a system's types, its behaviour or its parts.

## How the shapes go together

> Lay each member inside its class, under the name. Implements is a dashed arrow with the word on it; has is a plain line with the word. A message is a solid arrow, its reply a dashed one.

The pack says its author is "Superglass", its version is "1.0.0", its license is "MIT".

17 shapes.

## Shapes

| Shape | Id | What it is for | Drawn as |
| --- | --- | --- | --- |
| Class | class | A type of thing: its name on top, its attributes and operations laid under it as members | An outline |
| Member | member | One attribute or operation of a class: lay it inside the class, under its name | An outline |
| Interface | interface | What a class promises to do, with no state of its own | An outline |
| Package | package | A folder of classes that belong together | An outline |
| Component | component | A part you can replace, with what it offers and what it needs | Its own picture |
| Node | node | A machine or a place where parts run | An outline |
| Actor | actor | Someone or something outside the system that uses it | An outline |
| Use case | use-case | One thing an actor gets done with the system | An outline |
| System | system | The edge of the system: use cases inside, actors outside | An outline |
| State | state | What an object is in for a while, until an event moves it on | An outline |
| Start | start | Where a state machine or an activity begins | Its own picture |
| End | end | Where a state machine or an activity ends | Its own picture |
| Decision | decision | A branch: the condition of each way out stands on its arrow | An outline |
| Fork or join | bar | One flow becomes several at once, or several become one | Its own picture |
| Lifeline | lifeline | One object in a sequence: time runs down its dashed line | Its own picture |
| Note | note | A remark, joined by a dashed line to what it is about | Its own picture |
| Fragment | fragment | A frame around messages that happen only sometimes, or again and again: alt, opt, loop | An outline |
