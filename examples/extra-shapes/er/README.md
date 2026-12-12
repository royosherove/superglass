# Entity relationship

> Data models: entities, attributes, relationships and tables. A label on each line says how many: 1, N, 0..1.

## When to use it

> When you plan what data a system keeps and how its parts belong together, before or beside the tables.

## How the shapes go together

> Each of the two lines of a relationship says how many: 1, N, 0..1. Two tables joined with no diamond? Write both ends in the one label: 1 : N. The marks for one and many are pictures: a mark does not follow its line when a shape moves.

The pack says its author is "Superglass", its version is "1.0.0", its license is "MIT".

11 shapes and 5 pictures.

## Shapes

| Shape | Id | What it is for | Drawn as |
| --- | --- | --- | --- |
| Entity | entity | A thing the system keeps data about | An outline |
| Weak entity | weak-entity | A thing that cannot be told apart without the entity that owns it | Its own picture |
| Associative entity | associative-entity | A relationship that keeps data of its own, such as an enrolment of a student in a course | Its own picture |
| Attribute | attribute | One fact kept about an entity | An outline |
| Key attribute | key-attribute | The fact that tells one from another, such as a customer number | Its own picture |
| Multivalued attribute | multivalued-attribute | A fact with several values, such as phone numbers | Its own picture |
| Derived attribute | derived-attribute | A fact worked out from others, such as an age from a birthday | Its own picture |
| Relationship | relationship | How two entities belong together, named by a verb | An outline |
| Identifying relationship | identifying-relationship | The relationship that ties a weak entity to its owner | Its own picture |
| Table | table | An entity as a database table: lay its columns inside it, under its name | An outline |
| Column | column | One column of a table: its name, its type, and PK or FK where it is a key | An outline |
