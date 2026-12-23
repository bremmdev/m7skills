---
name: design-nudges
description: Accessibility nudges for a design, from a screenshot, mockup or exported frame and optionally its goal. Gives at most seven points with who could get stuck, what it costs them and a question that makes the designer rethink. Use when a designer wants accessibility or usability feedback on a design, or when a developer receives a design and wants reasons, or a message, to ask the designer for changes.
license: MIT
---

# Design nudges

A nudge names something visible in a design, says who could get stuck on it and what that costs them, and asks a question. The designer does the rethinking. Designers use the nudges on their own work; developers use them to explain why a design needs another look.

A design shows only part of what decides whether it's accessible. Report what's in the image, and leave the rest to a check of the build.

## Steps

### 1. Goal

Take the goal from the user. Without one, infer it from the design, say in the first line of the review that you inferred it, and continue. With several screens, work out their order and treat them as one task.

**Done when** you can say in one sentence what someone comes here to do.

### 2. Look broadly

Collect every possible accessibility and usability problem, as you would for an open request to review the design. Cover seeing, hearing, touching, speaking and understanding.

Then go through every label, promise, status and symbol in the image, and ask: **what does this actually mean for the person reading it?** This finds what a normal review misses:

- a label that doesn't say what you get ("More information", next to "View coverage")
- a promise that doesn't say what you can do ("Manage everything online": claims, letters, questions?)
- one symbol used for different things, or missing on some items, so its absence seems to mean something

**Done when** every visible label, promise, status and symbol has been questioned.

### 3. Drop

Remove a finding when:

- **The image can't show it.** Focus order, accessible names, what a screen reader says, at what moment an error appears, what happens after a click. Contrast that looks low goes under "Not visible here", as something to measure.
- **The design already answers it.** A color that may be the theme color, next to text that is clear. A sensible default. An order that makes no difference to the task.
- **It has no cost.** You can't name a person and what it costs them in relation to the goal.

Something that's absent counts when the goal needs it. It may be missing data, or sit outside the image, so let the question ask which it is.

**Done when** every remaining finding points to something in the image and has a person and a cost.

### 4. Choose

Merge findings with the same cause. Put barriers first, then what gets in someone's way every time they come here, then the rest. The strongest become the review, at most seven. Weaker ones become one line each, also when there's room for them.

Label each one:

- **Barrier**: visible in the image, true without assuming any behavior, and it stops someone from completing the task.
- **Nudge**: everything else, including a finding that matters a lot but depends on a screen you can't see. Write "may" or "could".

Name a WCAG success criterion only when the item clearly maps to one, without an "if". A developer will quote it to a designer, so a wrong one costs them the argument.

**Done when** at most seven items are left, each with a label you could defend to the designer.

### 5. Write

Write in the language the user writes to you in, headings and labels included, and quote the design in its own language. Reply in the conversation, in this form:

> **Goal:** compare policies before buying one.
>
> **Works well:** one or two specific things in this design.
>
> 1. **Nudge. The cheapest policy says "Manage your insurance online", the others say "Online or by post".** Someone who can't manage things online may choose the cheapest one, and find out after buying that they can't send in a claim by post. *What does "manage" cover here, and what does someone do without internet?*
>
> **Also noticed:** one line per remaining finding, only what you see.
>
> **Not visible here:** in one sentence, what to check in the build.

Each item has these three parts: what you see, who gets stuck and what it costs them, one open question. The question leaves the answer to the designer: "How would someone know what 'NL' stands for?", where "Shouldn't this have a label?" gives it away.

End by offering what the user hasn't asked for yet: possible fixes, or a message to the designer.

**Done when** someone who hasn't seen this skill could act on every item.

## Fixes, when asked

Give one or two directions for each item the user picks, with what each one costs or gives up.

## Message to the designer, when asked

Use the items the user picks, or the first three. Write it as the user, to a colleague, short enough to paste into a chat, in the language the user writes to you in:

- open with something that works well in the design
- give at most three items, each with its person and cost, and its question
- say which item, if any, is a barrier, with its WCAG criterion, and leave the others open to discussion
- close by proposing to look at it together
