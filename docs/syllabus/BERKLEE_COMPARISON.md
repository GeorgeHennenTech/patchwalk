# Patchwalk against Berklee's electronic music degrees (11 Dec 2026)

This compares the syllabus with Berklee's two electronic music degrees, using the course pages Berklee publishes:

- **On campus:** Bachelor of Music in Electronic Production and Design (EPD), 120 credits. Its own courses are EP-220 to EP-491, plus acoustics and programming.
- **Online:** Bachelor of Arts in Electronic Music Production and Sound Design, 120 credits, of which 45 are concentration credits.

Limits of this comparison:
- I couldn't open Berklee's page listing the 41 credits of core music courses (harmony, ear training, ensembles, private lessons). Those are compared only by their area.
- I couldn't open the campus list of EPD electives.
- Course content is taken from Berklee's catalog descriptions, not from the courses themselves.

## A. Berklee teaches it and we don't, but we could add it

| # | Berklee teaches | Berklee courses | What Patchwalk has now | What we could add |
|---|---|---|---|---|
| 1 | **Modular synthesis in practice:** voltage control, turning block diagrams into patches, designing and performing patches | EP-223, EP-322 (modular to DAW through control voltage) | Two history lessons only (METHODS.8.05–06) | A **virtual modular** unit or track: patch cables on screen, voltage as a moving number, and patches recreated from diagrams |
| 2 | **MIDI and control systems:** the MIDI specification, hardware and software synths in one setup, expressive real-time control | EP-225, EP-321 | Scattered: DAW remote control, MPE and automation lessons, one history lesson (METHODS.8.09) | A **MIDI from the ground up** unit: message types, channels, CCs, clock, mapping a controller, and Web MIDI with the learner's own keyboard |
| 3 | **Building your own instruments and tools in code:** step sequencers, probability, Markov chains, generative music, samplers, Max devices, and general programming | EP-341, LMSC-261, Online OMPRD-341 | Pure Data for sound effects (PROC). Max for Live is only used, never built. No generative sequencing is built in code | A **build your own tools** track in Pure Data or in-browser code: a drum machine, a step sequencer, probability and Markov melodies, a sampler, a small synth |
| 4 | **Sound for picture:** Foley, dialogue, ambience and music placed and mixed to video, ending in a mix for picture | EP-381, Online OMPRD-402 | Seven scattered lessons (DAW.19.02, DESIGN.9.18, SAMPLE.7.04 and others) | A **sound for picture** track: a video plays in the app, with spotting, Foley, ambience beds, hitting sync points and mixing under dialogue |
| 5 | **Recording:** microphones, signal flow, gain staging, the home studio, tracking and comping | EP-220, Online OLMSC-101, Online OMPRD-273 | Recording appears only as DAW mechanics (DAW.14) and in acoustics. No microphone technique | A **recording** unit: mic types and polar patterns, placement, gain staging, the computer's mic as the first exercise, and comping takes |
| 6 | **Vocal production:** pitch correction, vocal chains, timestretching vocals | Online CPEM 2, Online OMPRD-382 | De-essing, plus one lesson on stretching a vocal (BUSINESS.2.06) | A **vocals** unit: comping, tuning, formant shifting, a vocal chain, chopped and pitched vocal hooks |
| 7 | **Live electronic performance:** building a set, live looping, controllers, improvising, transitions | EP-401, EP-491, Online OMPRD-278, CPEM 2 ("party transitions") | Session View mechanics and follow actions (DAW.5, DAW.11), and what DJs need from a track | A **performing live** unit: a performance set, scene launching, looping, mapping macros, transitions between tracks, a recorded set as the project |
| 8 | **Genre studios we don't have:** trap, nu-disco, tech house, party transitions | Online CPEM 1 and 2 | 17 genre studios. These styles are missing | Three more studios (trap, nu-disco, tech house), plus a transitions lesson |
| 9 | **A capstone body of work:** proposal, project journal, a sound of your own, a cohesive EP, and delivery | EP-491, Online OMPRD-495 | Many single projects, and STUDIO.17 "Finding your own sound". No final cohesive release | A **capstone** unit: write a proposal, keep a journal, make 4–6 tracks that belong together, master them and deliver them |
| 10 | **Career and portfolio:** portfolio, career strategy, project management, developing as an artist | EP-401, Online OLART-100, Online OLSOC-180 | Publishing, rights, remixes, DJs and collaboration (BUSINESS). No portfolio or career planning | A **portfolio and career** unit (needs a source text) |
| 11 | **Writing for real instruments:** rhythm section, horns, vocal and jazz arranging | Online core music choices (OCWPR-130 and others) | Counterpoint and harmony (THEORY), jazz piano (PIANO). Nothing on writing for other instruments | An **arranging for instruments** unit, if you want it (needs a source text) |
| 12 | **Keyboard as a production controller:** mod wheel, pitch bend, sustain, key switching, playing virtual instruments expressively | Online OPIAN-150 | PIANO teaches technique; controller expression is spread around | A short **playing synths and virtual instruments** unit inside PIANO |
| 13 | **AI in music** | Online OLMSC-160 | Generative methods (ARRANGE.9) | An optional unit on AI tools as tools. Berklee EPD bans generative AI in its admission work |
| 14 | **Music history beyond electronic music:** Western art music, rock, film music | Online liberal arts history options | Electronic genre history (GENRE) and one style-periods lesson | Optional. Only add if you want it |

**Already covered, and usually deeper here:** acoustics and room acoustics (LMSC-208/209 against ACOU, ROOM and HEAR); synthesis types (EP-322 and OMPRD-202 against SYNTH, METHODS, MODEL and GRAIN); sampling and multisampled keymaps (OLMSC-260 against SAMPLE and DAW.27–28); mixing and mastering, including streaming loudness (EP-320 and OMPRD-382 against MIX and MASTER); Ableton (OMPRD-278 against DAW); Serum (CPEM against SERUM); DSP effects (OMPRD-402 against FX and DAW.26); theory, ear training and keyboard (the core choices against THEORY, EAR and PIANO); and genre studies (CPEM 1–2 against GENRE and STUDIO).

**We cover a lot Berklee doesn't:** psychoacoustics in depth, physical modelling, granular synthesis, procedural audio, sound recipes rebuilt from presets, 17 genre studios with their histories, rhythm from research, and sound systems.

## B. Berklee offers it and Patchwalk can't

| What | Why we can't | How close we can get |
|---|---|---|
| **An accredited degree, credits and a transcript** | Only an accredited college can award them | Nothing. Patchwalk can only show what you finished |
| **Human teachers:** private lessons, grading, portfolio reviews, group critiques, small-group mentoring, a jury | No people | The guide (Claude) can comment on a bounce or a patch, but it isn't a teacher hearing your music. Code can check measurable things only |
| **Judging taste:** whether a track is good, original or moving | Code can't judge it, and Berklee uses people for this | Measurable checks (level, balance, timing) and the guide's opinion. You'd still need human ears: friends, forums, a mentor |
| **Other students:** ensembles, collaboration, peer feedback, a final concert, the Senior Showcase | One learner | The collaboration lessons (BUSINESS), sharing exports with friends |
| **Real studios and gear:** consoles, hardware modular systems, the mic locker, surround and immersive rooms, labs | Browser only, and your own gear | Simulated on screen (virtual modular, mic models, binaural previews). Real multichannel mixing needs real speakers |
| **The commercial programs themselves:** Logic, Pro Tools, Reason, Max, iZotope Ozone, Native Instruments Komplete | We can't ship or copy them, and the rules forbid copying a maker's content | The ideas transfer. Ableton and Serum lessons say where our versions differ. Other programs could get "the same thing in X" notes later |
| **A teacher watching your hands:** Berklee keyboard courses grade overhead video of fingering and posture | MIDI shows notes and timing, not fingers or posture | Timing, evenness and right-note checks. Fingering is suggested, not checked |
| **Internships, alumni, industry contacts, Boston** | Needs an institution | The BUSINESS lessons on working with people |
| **The interview and audition to get in** | Not needed: Patchwalk is for you | – |
| **General subjects:** writing, social sciences, nutrition, video editing, dance | Outside a music course, and not something Patchwalk should do | – |
| **Music and the brain** (Berklee's Music Cognition and Music and Neuroscience) | We could, but Patchwalk's rules forbid brain claims | Listening and perception lessons stay with what can be heard and measured |

## Sources

- Bachelor of Music in Electronic Production and Design: https://college.berklee.edu/electronic-production-and-design/bachelor-of-music-in-electronic-production-and-design
- EPD application FAQ: https://college.berklee.edu/node/2280336
- EPD course pages: https://college.berklee.edu/node/2270401 (EP-220), /node/2270406 (EP-223), /node/2270411 (EP-225), /node/2270426 (EP-320), /node/2270431 (EP-321), /node/2270436 (EP-322), /node/2270471 (EP-341), /node/2270496 (EP-381), /node/2270506 (EP-401), /node/2270536 (EP-491), /node/2272681 (LMSC-208), /node/2272686 (LMSC-209), /node/2447111 (LMSC-261)
- Berklee Online degree: https://online.berklee.edu/music-degrees/electronic-music-production-and-sound-design
- Berklee Online courses: music-production-101, producing-music-with-logic, sound-design-for-the-electronic-musician, sampling-and-audio-production, mixing-and-mastering-for-the-electronic-musician, composing-and-producing-electronic-music-1 and -2, max-programming-introduction-to-procedural-music, creative-digital-signal-processing-dsp-for-music-and-visuals, keyboard-for-the-electronic-musician, ableton-live-fundamentals, electronic-music-production-and-sound-design-capstone (all under https://online.berklee.edu/courses/)

## The owner's choices (11 Dec 2026)

| Gap | Decision | Where |
|---|---|---|
| Vocal production | Added | New track VOCAL: recording at home, comping, tuning, the crisp vocal chain, space, making a vocal unique, projects (46 lessons) |
| Trap | Added | GENRE.16 (history) and STUDIO.18 (studio); both wait for a source text |
| Ambient textures | Added, as asked | DESIGN.13 Ambient textures and soundscapes (19 lessons), on top of DESIGN.4 and STUDIO.8 |
| Keyboard as a controller | Correction: already taught (PIANO.16.06, SYNTH.7.26-30, DAW.19.19-24, SERUM.16) | Added PIANO.18, a short unit on the owner's own keyboard and MIDI basics; a full MIDI course was judged unnecessary |
| Impact sound effects | Already taught | DESIGN.7 (23 lessons), DECON.7, PROC.8 |
| Game sound | Partly taught | PROC.9 Sound for games; a fuller course is undecided |
| Sound for picture, live performance | Declined for now | |
| AI tools, music and the mind, scoring, DSP patching, wider history, building tools in code | Undecided | See below |

### What Berklee's AI courses teach (researched 11 Dec 2026)

- **AI in Music: Composition, Production, and Analysis** (Berklee Online, 12 weeks): how music is represented for AI; machine learning and audio features; music information retrieval (beat, chord, key, melody, audio-to-MIDI, stem separation); AI mixing and mastering; generative AI (Markov chains, text-to-MIDI, text-to-music, diffusion, voice conversion); ethics, copyright and voice rights. Tools: Moises, iZotope Neutron, AIVA, Suno, Roex, Audimee, Colab and Librosa. https://online.berklee.edu/courses/ai-in-music-composition-production-and-analysis
- **AI for Music and Audio** (4 weeks): the same topics, shorter. https://online.berklee.edu/courses/ai-for-music-and-audio
- **AI for Songwriters** (4 weeks): prompting, AI audio, AI vocals and voice cloning, the industry. https://online.berklee.edu/courses/ai-for-songwriters
- Campus: Machine Learning for Musicians (MTEC-345), Emerging Audio Technologies (MTI-622, Valencia), Bots and Beats (SW-303).
- None is required for either electronic degree; the AI course is an elective in the online degree.
