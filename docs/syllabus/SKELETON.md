# Patchwalk syllabus: skeleton and rules for writing lessons

This file fixes the tracks and units so every lesson file can point at every other. A helper writing one
track may ADD units at the end of its own track (next free number) but must not rename or renumber the units
below. Unit ids are stable; lesson ids are stable once written. A new lesson is appended to its unit with the
next free number, even if it is taught earlier: order comes from position in the list and from prerequisites.

## The course is a map, not a line
Every lesson lists what must be understood first (`requires`). A lesson with an empty `requires` is a place
to start. The app may lock a lesson until its requirements are finished. Requirements point at:
- a lesson id in any track, e.g. `THEORY.5.03`, or
- a whole unit in another track, e.g. `PIANO.2` (meaning: every lesson of that unit).
Use the smallest set that is honestly needed. Do not chain every lesson to the one before it unless it truly
builds on it. Never create a loop.

## Lesson file format (JSON, one file per track: `tracks/<TRACK>.json`)
```json
{
  "track": "THEORY",
  "title": "Music theory",
  "summary": "One or two sentences on what the whole track gives the learner.",
  "units": [
    {
      "id": "THEORY.4",
      "title": "Intervals",
      "summary": "One sentence.",
      "lessons": [
        {
          "id": "THEORY.4.01",
          "title": "Short plain title",
          "teaches": "One or two plain sentences: what the learner will understand or be able to do.",
          "does": "piano | synth | daw | lab | read | quiz | project",
          "requires": ["THEORY.1.03", "PIANO.1"],
          "sources": ["Gotham et al 2022, 'Intervals', pp. 138-141"],
          "status": "sourced | partly | needs-source"
        }
      ]
    }
  ],
  "gaps": ["What this track still needs a text for, and which kind of book would fill it."]
}
```
- `does`: the main activity. `piano` = played along on a MIDI keyboard; `synth` = the built-in synth;
  `daw` = the built-in DAW; `lab` = listening tests and measurements; `read` = reading with pictures;
  `quiz` = a check; `project` = a longer make-something piece.
- `sources`: author, year, chapter or section, and pages. Use the book's printed page numbers where they can
  be seen; otherwise write `pdf p. 123`. Name every document the lesson draws on.
- `status`: `sourced` = the documents cover it; `partly` = some of it; `needs-source` = nothing in the
  folder covers it yet (still list it if the course needs it, and name the gap in `gaps`).

## House rules
- Plain language. Titles short. `teaches` is one or two sentences. No copied text from any book.
- Never say how a named artist made a sound or what they intended. Genre and history lessons may name people
  for what they did and when.
- Never claim what a sound does to the brain or body beyond what a study measured.
- A maker's document (Knowles, Yamaha, Funktion-One) is the maker's view: say so.
- Never use anything in the folder `../Pirated`.
- Lessons can be taken in any order their requirements allow; checkpoints and projects are welcome.

## Tracks and units

### ACOU — Sound and acoustics
ACOU.1 What sound is · ACOU.2 Frequency, period and wavelength · ACOU.3 Level and decibels ·
ACOU.4 Phase, interference and adding sounds · ACOU.5 Harmonics and spectra · ACOU.6 Resonance and damping ·
ACOU.7 Sound in the open: spreading, diffraction, refraction · ACOU.8 Reflection, absorption and diffusion ·
ACOU.9 Reverberation · ACOU.10 Room modes and comb filtering · ACOU.11 Digital audio ·
ACOU.12 Signals: speech, music and noise

### ROOM — Rooms, monitoring and sound systems
ROOM.1 Speakers and where you sit · ROOM.2 Headphones and in-ears · ROOM.3 Treating a home studio ·
ROOM.4 Keeping sound in and out · ROOM.5 How studios and control rooms are designed ·
ROOM.6 Loudspeakers and drivers · ROOM.7 Large sound systems · ROOM.8 Halls and other spaces

### HEAR — Hearing and psychoacoustics
HEAR.1 The ear · HEAR.2 Range of hearing and thresholds · HEAR.3 Frequency selectivity and masking ·
HEAR.4 Loudness · HEAR.5 Hearing in time · HEAR.6 Pitch · HEAR.7 Timbre, sharpness, roughness and fluctuation ·
HEAR.8 Hearing in space · HEAR.9 Auditory scenes: streams and grouping · HEAR.10 Very low frequencies ·
HEAR.11 Illusions and phantom tones · HEAR.12 Protecting your hearing

### EAR — Ear training
EAR.1 Frequency · EAR.2 Level and dynamics · EAR.3 Distortion · EAR.4 Time and space · EAR.5 Stereo ·
EAR.6 Synth settings by ear · EAR.7 Pitch, intervals and chords by ear · EAR.8 Rhythm by ear

### PIANO — Piano, played along on a MIDI keyboard (beginner to expert)
PIANO.1 Getting set up and finding the notes · PIANO.2 First tunes in one hand position ·
PIANO.3 Reading while playing · PIANO.4 Scales and fingering · PIANO.5 Chords under the hand ·
PIANO.6 Hands together · PIANO.7 Accompaniment patterns · PIANO.8 Progressions and lead sheets ·
PIANO.9 Sight-reading · PIANO.10 Playing by ear and transposing · PIANO.11 Touch: dynamics, articulation, pedal ·
PIANO.12 Speed and independence · PIANO.13 Pieces and styles · PIANO.14 Jazz and blues piano ·
PIANO.15 Improvising and composing at the keys · PIANO.16 Keys for producers: performing parts into the DAW ·
PIANO.17 Advanced playing: counterpoint, fugue and concert repertoire

### THEORY — Music theory
THEORY.1 Notation and pitch · THEORY.2 Rhythm and meter · THEORY.3 Scales, keys and modes · THEORY.4 Intervals ·
THEORY.5 Chords · THEORY.6 Harmony in a key · THEORY.7 Melody and voice leading · THEORY.8 Counterpoint ·
THEORY.9 Form · THEORY.10 Chromatic harmony and modulation · THEORY.11 Jazz harmony ·
THEORY.12 Popular and electronic music · THEORY.13 Tuning and temperament · THEORY.14 Beyond tonality ·
THEORY.15 Texture and orchestration · THEORY.16 Theory in the piano roll

### SYNTH — Synthesis from the ground up (the built-in synth)
SYNTH.1 Sound on the synth · SYNTH.2 Oscillators and wave shapes · SYNTH.3 Filters · SYNTH.4 Envelopes ·
SYNTH.5 LFOs · SYNTH.6 Modulation and the matrix · SYNTH.7 Macros and performance controls ·
SYNTH.8 Reshaping the wave · SYNTH.9 Voices, unison and glide · SYNTH.10 Effects inside the synth ·
SYNTH.11 When digital sound goes wrong · SYNTH.12 Fixing a broken sound · SYNTH.13 Reading someone else's patch

### METHODS — Synthesis methods
METHODS.1 Virtual analogue in depth · METHODS.2 FM · METHODS.3 Additive · METHODS.4 Wavetable ·
METHODS.5 Sample-based synthesis · METHODS.6 Waveshaping, phase distortion and folding ·
METHODS.7 Spectral methods, vocoders and formants · METHODS.8 A history of synthesizers

### MODEL — Physical modelling and how instruments make sound
MODEL.1 Vibrating systems · MODEL.2 Plucked and struck strings · MODEL.3 Bowed strings · MODEL.4 Piano ·
MODEL.5 Bars, plates and bells · MODEL.6 Membranes and drums · MODEL.7 Reeds, pipes and wind instruments ·
MODEL.8 The voice and vowels · MODEL.9 Bodies and soundboards · MODEL.10 Digital waveguides ·
MODEL.11 Modal and banded-waveguide synthesis · MODEL.12 Numerical simulation · MODEL.13 Physical-model synths

### GRAIN — Microsound and granular
GRAIN.1 Time scales of music · GRAIN.2 A history of tiny sounds · GRAIN.3 Granular synthesis ·
GRAIN.4 Other particle methods · GRAIN.5 Transforming sound at the micro level ·
GRAIN.6 Windowed analysis and resynthesis · GRAIN.7 Composing with grains

### DESIGN — Sound design
DESIGN.1 Method: listen, describe, plan · DESIGN.2 Basses · DESIGN.3 Leads · DESIGN.4 Pads and atmospheres ·
DESIGN.5 Plucks, keys and bells · DESIGN.6 Drums from synthesis · DESIGN.7 Impacts, risers and transitions ·
DESIGN.8 Nature and elements · DESIGN.9 Machines and everyday objects · DESIGN.10 Creatures and voices ·
DESIGN.11 Movement, illusion and the psychedelic · DESIGN.12 Resampling and a design workflow

### PROC — Procedural audio (building sounds from code, Pure Data)
PROC.1 Getting started with Pure Data · PROC.2 Building blocks · PROC.3 Core techniques ·
PROC.4 Practicals: signals and alarms · PROC.5 Practicals: nature · PROC.6 Practicals: machines ·
PROC.7 Practicals: life and creatures · PROC.8 Practicals: weapons, sci-fi and the rest · PROC.9 Sound for games

### RHYTHM — Rhythm and drums
RHYTHM.1 Pulse, tempo and the grid · RHYTHM.2 The parts of a drum kit · RHYTHM.3 Core patterns ·
RHYTHM.4 Accents, velocity and ghost notes · RHYTHM.5 Swing and microtiming · RHYTHM.6 What groove research found ·
RHYTHM.7 Breakbeats · RHYTHM.8 Chopping and resequencing · RHYTHM.9 Polyrhythm and odd meters ·
RHYTHM.10 Tal: rhythm in North Indian music · RHYTHM.11 Rhythms of other traditions ·
RHYTHM.12 Learning from real drummers' performances

### SAMPLE — Sampling and audio editing
SAMPLE.1 Audio clips and editing · SAMPLE.2 The sampler · SAMPLE.3 Slicing · SAMPLE.4 Pitch and time ·
SAMPLE.5 Resampling · SAMPLE.6 Vocal chops · SAMPLE.7 Sampling and the law

### FX — Effects and signal processing (what each tool does)
FX.1 EQ · FX.2 Dynamics · FX.3 Distortion and saturation · FX.4 The delay family · FX.5 Reverb ·
FX.6 Modulation effects · FX.7 Stereo and mid/side · FX.8 Pitch and time effects · FX.9 Glitch effects ·
FX.10 Chains, parallel processing and routing · FX.11 EQ and timbre in fine detail

### ARRANGE — Composition and arrangement
ARRANGE.1 From loop to track · ARRANGE.2 Sections and energy · ARRANGE.3 Tension, release and the drop ·
ARRANGE.4 Transitions and variation · ARRANGE.5 Rhythm as a way of composing · ARRANGE.6 Pitch in electronic music ·
ARRANGE.7 Space as part of the music · ARRANGE.8 Form at many scales, and narrative · ARRANGE.9 Generative methods ·
ARRANGE.10 Finishing

### MIX — Mixing (using the tools in a mix)
MIX.1 Monitoring for mixing · MIX.2 Preparing a mix · MIX.3 Balance · MIX.4 Panning · MIX.5 EQ in a mix ·
MIX.6 Compression in a mix · MIX.7 Multiband, sidechain and beyond · MIX.8 Reverb and delay in a mix ·
MIX.9 Width · MIX.10 Automation and the mix buss · MIX.11 Low end for bass music · MIX.12 References and translation ·
MIX.13 Making a mix interesting, and finishing it

### VOCAL — Vocal production (added 11 Dec 2026)
VOCAL.1 Getting a vocal to work with · VOCAL.2 Tuning and pitch · VOCAL.3 The crisp vocal chain · VOCAL.4 Space around a vocal ·
VOCAL.5 Making a vocal unique · VOCAL.6 Vocal projects

### MASTER — Mastering
MASTER.1 What mastering is · MASTER.2 Monitoring and metering · MASTER.3 Digital audio for mastering ·
MASTER.4 EQ in mastering · MASTER.5 Dynamics in mastering · MASTER.6 Loudness and limiting ·
MASTER.7 Depth and dimension · MASTER.8 Putting an album together · MASTER.9 Delivery: streaming, vinyl, CD ·
MASTER.10 Working with a mastering engineer

### GENRE — Genres and their history
GENRE.1 How genres form and get named · GENRE.2 A short history of electronic music · GENRE.3 Funk and breaks at the root ·
GENRE.4 House · GENRE.5 Techno · GENRE.6 Trance · GENRE.7 UK garage and dubstep · GENRE.8 Hip-hop and trip-hop ·
GENRE.9 Ambient and chill-out · GENRE.10 Hardcore, jungle and drum and bass · GENRE.11 Breakbeat and nu-skool breaks ·
GENRE.12 IDM and glitch · GENRE.13 Glitch-hop · GENRE.14 Psydub, psybass and the Tipper lineage ·
GENRE.15 Write a track in a style

### BUSINESS — Releasing and working with others
BUSINESS.1 Publishing and promotion · BUSINESS.2 Remixes and sample clearance · BUSINESS.3 What DJs need from a track ·
BUSINESS.4 Working with other people

### Filled later from the manuals (no lessons yet)
- **DAW — the built-in DAW and Ableton Live 11**: written 10 Dec 2026 from the Ableton Live 11 manual (32 units). Each lesson has an `app` field: matches / differs / not built yet / unknown.
- **SERUM — the built-in synth and Serum 2**: written 10 Dec 2026 from the Serum 2 User Guide (20 units), with the same `app` field.
- **PROJECT — putting it together**: milestone projects that pull tracks together (W1 to W10 in the old plan).

## Units added 11 Dec 2026
DESIGN.13 Ambient textures and soundscapes · PIANO.18 Your MIDI keyboard as a controller · GENRE.16 Trap · STUDIO.18 Trap

## Tracks added 11 Dec 2026 (owner's request)

### DSP — DSP: building sound from blocks
DSP.1 The patcher: blocks, cables and signals · DSP.2 Numbers that make sound: the phasor and its children · DSP.3 Shaping the wave with maths · DSP.4 Phase tricks: bending the ramp · DSP.5 Modulation from blocks · DSP.6 Delays as building blocks · DSP.7 Filters from scratch · DSP.8 Dynamics from blocks · DSP.9 Space: reverbs from blocks · DSP.10 Pitch and time · DSP.11 Spectral: working on the frequencies · DSP.12 Physical models from blocks · DSP.13 Chaos and feedback as sound design · DSP.14 Voices, polyphony and performance · DSP.15 Bass-music patches from blocks · DSP.16 Translating patches to other environments · DSP.17 Projects and capstones

### M4L — Max for Live: building your own devices (done in Live Suite)
M4L.1 Getting started with Max for Live · M4L.2 Max messages: Pd ideas in Max · M4L.3 MIDI devices · M4L.4 MSP: audio in Max · M4L.5 Building instruments · M4L.6 Interface and parameters · M4L.7 Modulators · M4L.8 The Live API · M4L.9 JavaScript in Max · M4L.10 gen~: one sample at a time · M4L.11 Polishing and sharing · M4L.12 Projects and capstones

### HISTORY — Music history beyond electronic music
HISTORY.1 How to listen historically · HISTORY.2 Medieval chant and early polyphony · HISTORY.3 The Renaissance · HISTORY.4 The Baroque · HISTORY.5 Classical and Romantic · HISTORY.6 The 20th century I: colour and rhythm · HISTORY.7 The 20th century II: systems, noise and chance · HISTORY.8 Minimalism, drones and spectralism · HISTORY.9 Blues and gospel · HISTORY.10 Jazz · HISTORY.11 Soul, R&B, rock and the studio era · HISTORY.12 Jamaica: ska, rocksteady and reggae · HISTORY.13 Latin America and the Caribbean · HISTORY.14 West and Central Africa, and Afrobeat · HISTORY.15 Indian classical music · HISTORY.16 Indonesian gamelan · HISTORY.17 The Middle East, Central Asia and East Asia · HISTORY.18 Folk and drone traditions worldwide · HISTORY.19 A history of recording technology · HISTORY.20 Projects across the traditions

### VOCAL units added 11 Dec 2026
VOCAL.7 The voice as a sound source · VOCAL.8 Recording in depth · VOCAL.9 Editing like a pro · VOCAL.10 Tuning in depth · VOCAL.11 Dynamics in depth · VOCAL.12 Tone in depth · VOCAL.13 Space in depth · VOCAL.14 Stacks and backing vocals · VOCAL.15 Sound-design vocals · VOCAL.16 Genre vocal sounds · VOCAL.17 Ear training for vocals · VOCAL.18 Referencing, translation and the master · VOCAL.19 Mastery

## Units added 11 Dec 2026 (breakbeat pass)
STUDIO.19 Rave hardcore, 1991-1992 · STUDIO.20 Drumfunk: the edited break · STUDIO.21 Breakcore and drill 'n' bass · STUDIO.22 Big beat · STUDIO.23 Florida breaks · STUDIO.24 Electro · STUDIO.25 Tech-funk, acid breaks and nu-funk · STUDIO.26 Breakstep · RHYTHM.13 Break editing at speed

## Unit added 11 Dec 2026 (Live devices pass)
DAW.33 More devices: hardware, Drift, Convolution Reverb and Granulator II (External Audio Effect sourced from the Live 11 manual; the rest from the ideas until Ableton's chapters are in the library). The Drum Synths were already in DAW.19.

## Track added 11 Dec 2026
RIFT: the Rift distortion plugin (Minimal Audio), used in Live alongside the lessons. RIFT.1 What Rift is and how it flows · RIFT.2 Presets · RIFT.3 Play View · RIFT.4 Multi-band · RIFT.5 Advanced View distortion · RIFT.6 Feedback · RIFT.7 The filter · RIFT.8 Modulation · RIFT.9 Follow, LFO and Curves · RIFT.10 Playing Rift with MIDI · RIFT.11 Projects

## Track added 15 Dec 2026
MIND: music and the mind (owner's choice; only what a study measured, with the source). MIND.1 Reading a music study · MIND.2 Expectation and surprise · MIND.3 Groove and the urge to move · MIND.4 Bass, low frequencies and the body · MIND.5 Repetition and loops · MIND.6 Chills and reward · MIND.7 Emotion: what gets measured · MIND.8 Roughness and harsh sounds · MIND.9 Earworms and musical memory · MIND.10 Myths and weak evidence · MIND.11 Applying it to your tracks
