# Rules for building Patchwalk

The standing rules the assistant follows. The owner asked for this list on 9 Dec 2026 so the rules live in
one place. `CLAUDE.md` holds the history and the detail; when the two disagree, fix both and ask the owner.
Add a rule here when the owner gives one; never drop one without the owner saying so.

## 1. The Studio teaches Ableton (core rule, owner, 9 Dec 2026)
What a learner does in the Studio must carry over to Ableton Live. For every Studio feature:
1. **Look it up first.** Find how Live does it in the manual in the library (`library/ableton-live-11-manual.json`)
   and note the page.
2. **Match it** where a browser allows: the same name, the same place on screen, the same shortcut, the same order of steps.
3. **Say where ours differs**, on the page or in its tooltip, and in the entry written for `CLAUDE.md`.
4. **Record the Ableton way** (menu, key, page number) with the feature, so its lesson can end in "the same thing in Ableton".
5. Never claim to read or write Ableton's own files. Only MIDI and audio files move both ways.
6. Arrangement, names and behaviour may follow Live. Its artwork, fonts, logo and code are never used.

The same idea holds for the synth and Serum: Serum's arrangement and control names, our own look and code, no Xfer content.

## 2. Truth
- The assistant cannot hear. Sound is checked by measurement, and every report says "nobody has heard it" until the owner has.
- Say what was tested and what was not. Never call something verified that was only run with a stand-in.
- Lessons and guide answers state only what a text in the library says, with pages. General knowledge is marked as unsourced.
- Never say what a sound does to the brain or body beyond what a study measured.
- Never say how an artist makes their sounds. History lessons may name people, clubs, labels and records for what they did and when (owner's yes, 15 Dec 2026); nowhere else claims an artist's method.
- Music and the mind (owner, 15 Dec 2026): brain and mind claims only as what a study measured, with the source (who, what, how sure); myths are called myths.
- If something cannot be interpreted, say so. Never invent an explanation.

## 3. Other people's property
- No Xfer content; no "Serum" or "Xfer" in the product name. Never copy a maker's wavetable data: build shapes from published formulas.
- Texts come only from copies the owner bought or borrowed, or that the author gives away. Never from piracy sites.
- Library text and pictures stay in the private repo, are never shown whole, and are never imported under `src/`.
- Licensed sounds (the Splice kits) stay in the private repo. The repo is never made public.
- No GPL or unlicensed code. Everything that is not ours is listed in `docs/THIRD_PARTY.md`.

## 4. Money and access
- Only the `OWNER_EMAIL` account spends the site's API key. The rule fails closed. Never weaken it.
- The password gate fails closed. Never weaken it.
- Passwords and keys are typed into Vercel by the owner, never into chat.
- Ask before spending the owner's credits (Higgsfield, Splice).

## 5. How to work
- One piece at a time. After each: what works, how to see it, what is needed from the owner. Plain words, short.
- Finished, tested work goes live without asking; say the version stamp. Ask first for anything touching who pays, the password, or what is public.
- Before going live: `npm run check`, the browser tests that touch the change, `npm run build`.
- With every push update `CLAUDE.md`, `docs/HANDOFF.md`, `docs/TODO.md` and the owner's To-Do page.
- Diagrams and drawings are made by code, never by an image generator. A drawing must show something words cannot.
- Lesson codes are never shown to the learner.
- Design lessons and layouts with `docs/LEARNING_RESEARCH.md` (the owner has ADHD); the owner's own report of what helps outranks the papers.
