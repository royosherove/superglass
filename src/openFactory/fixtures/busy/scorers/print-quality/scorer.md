---
name: Print quality
description: Judges whether the finished copies match the signed proof.
stages:
  - press
  - bind
workers:
  - press-operator
labels:
  - value: match
    score: 1.0
  - value: off
    score: 0.0
passingScore: 0.9
samplingRate: 20
---
Compare the count, the colour and the finishing with the signed proof.
