# What makes a text hard

A script can count. Whether a text is hard for its readers takes reading. This page has both: the signals the scan finds, and what the agent judges.

## Where this comes from

WCAG 2.2 has one criterion for it, [3.1.5 Reading Level](https://www.w3.org/WAI/WCAG22/Understanding/reading-level.html) (AAA): when a text needs more reading ability than lower secondary education (about nine years of school, without names and titles), there's supplemental content or an easier version. W3C names no formula and no tool, so **nothing in this skill can say that a text passes or fails 3.1.5**.

The CEFR levels (A1 to C2) describe what people can do in a language they learn. "B1" for a text is a convention, for example of the Dutch government. Tools calculate it each in their own way. So **this skill never gives a text a level either**.

One law does name a level: consumer banking information in the EU can't be harder than B2 ([Directive (EU) 2019/882](https://eur-lex.europa.eu/eli/dir/2019/882/oj), Annex I, Section IV(e)). Point it out for a bank and leave the verdict to a specialist.

## Signals the scan finds

| Signal | Found by | Often a false alarm when |
| --- | --- | --- |
| `long-sentence` | More words than the limit: 20 in Dutch (the most [IPLO](https://iplo.nl/digitaal-stelsel/toepasbare-regels/maken-testen/schrijfwijzer/schrijftips-taalniveau-b1/) advises), 25 in English ([G153](https://www.w3.org/WAI/WCAG22/Techniques/general/G153)) | It's one clear cause and effect, or opening hours and addresses |
| `stacked-conditions` | Two or more words such as "als", "mits", "tenzij", "if", "unless", "provided that" in one sentence | "als" means "as": "als je ouder bent als ..." |
| `formal-word` | A word or phrase from the list in `scripts/texts.js`, with a plainer one | It's part of a law's name or a term the reader needs |
| `long-word` | 16 letters or more in Dutch, 14 in English, once per passage | Everyone knows it ("arbeidsongeschikt"), or the text explains it |
| `passive` | "wordt" or "worden" with a participle; "is" or "be" with a participle in English | It doesn't matter who does it, or the participle is an adjective |
| `noun-style` | "het betalen van", "na ontvangst van", "the submission of" | There's no simple verb for it |
| `double-negative` | "niet ongebruikelijk", "not uncommon" | It means something else than the positive |
| Abbreviations | Capitals the page never writes out | It's the organization's own name, or everyone knows it |

The word lists and the passive check are ours and incomplete. A sentence with more than four commas that is mostly names or single items counts as a list, not as a long sentence.

A team with its own writing guide changes the limits and allows words in the plan (`limits`, `allow`).

## What only reading shows

Read every chosen passage as the reader would, with their question in mind. Look for:

- **A late answer.** The reader's question is only answered after the background, the exceptions or the definitions.
- **An unexplained term.** A word the audience doesn't use, without an explanation where it first appears. Common words with a special meaning count too ("natura", "restitutie", "excess").
- **Knowledge the text assumes**: which insurance, which form, which step comes first.
- **Words far apart** that belong together, or a "deze" or "it" that could point at two things.
- **Too much new in one sentence.** Count what the reader has to take in: a law, a group, a condition on that group, a date, an amount, a term. Three or more new things in one sentence is hard, also when it's short. "Met dit wetsvoorstel krijgen alle informele pgb-zorgverleners mét een arbeidsovereenkomst vanaf 1 januari 2026 dezelfde rechten" has 16 words and no signal for its length. The idea has support: in the Dutch readability formula [LiNT](https://www.gebruikercentraal.nl/hulpmiddelen/lint-leesbaarheidsinstrument-voor-nederlandse-teksten/), more content words per conjugated verb make a text harder, and W3C's [Making Content Usable](https://www.w3.org/TR/coga-usable/) (4.4.5) advises one point per sentence. The number three is our rule of thumb, not a measured limit.
- **A clause inside a clause.** "The form that came with the letter we sent in May is no longer valid" makes the reader hold "the form" until the end. It happens in short sentences too, and the scan doesn't see it. Making Content Usable (4.4.3) advises against it. Two sentences usually solve it.
- **Missing structure.** A long text without subheadings, or a series of items written as one sentence. Suggest the headings, or a list ([G153](https://www.w3.org/WAI/WCAG22/Techniques/general/G153) advises lists for a long series).
- **Unnecessary words.** Words and sentences the reader can miss without losing anything, such as "Wij willen u er graag op wijzen dat". G153 advises removing them.
- **Conditions to remember.** The reader has to hold several until the end of the sentence.
- **A broken sentence.** Grammar that doesn't add up. The scan never sees this.
- **No next step.** The reader understands it and still doesn't know what to do.
- **Figurative language** that fails for literal readers and people who are learning the language.
- **Dense lists.** Dozens of terms in one item. The sentences aren't long, and it's still hard to find your own case.

Short sentences can be hard, and a long one can be clear. Don't call a text hard because of a signal, or easy because there is none.

## Audience

A verdict is always for an audience. The default is the general public: people with dyslexia, a cognitive disability or low literacy, people who are still learning the language, and anyone in a hurry or under stress.

For a professional audience, their own terms are fine. Long sentences, stacked conditions and a late answer still aren't: professionals can have reading disabilities too.

## Verdicts

| Verdict | When |
| --- | --- |
| **Probably too hard** | A reader from the audience is likely to miss something they need: whether it applies to them, what it costs, what to do, or by when. In a text that only informs, that's the main message. Name what they'd miss |
| **Worth a look** | It takes more effort than needed, but the reader gets there. Or you can't tell without knowing the audience better |
| **No problems found** | You read it and found nothing worth changing. It isn't proof that readers understand it |

A text that is clear except for one part gets a verdict per part: name the hard part, quote it, and say that the rest is fine. One hard paragraph doesn't make the whole text hard, and a clear text around it doesn't excuse it.

## Alternatives that are already there

3.1.5 accepts a hard text when something easier stands next to it. The scan lists leads per page. Open each one and judge it:

- **Summary (G86)**: does it cover what the reader needs, and is it easy itself? Judge it like any other text.
- **Easier version (G153)**: can the reader find it from the hard text?
- **Image or diagram (G103)**: does it explain the text? A photo for decoration doesn't count.
- **Explained terms**: a term in the sentence that opens an explanation. Does it open with the keyboard, and is the explanation easy itself? It solves one word, not a hard sentence around it.
- **Spoken version (G79)** or **sign language (G160)**: is it for this text? A "read aloud" button that a browser plug-in adds isn't on the page.

A hard text with a good alternative keeps its verdict, with the alternative named: the author may leave the text as it is.
