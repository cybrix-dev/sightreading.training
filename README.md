# Sight Reading Trainer

## <https://sightreading.training>

![test](https://github.com/leafo/sightreading.training/workflows/test/badge.svg)

[![Twitch Link](http://leafo.net/dump/twitch-banner.svg)](https://www.twitch.tv/moonscript)

A tool for practicing sight reading, learning songs, and training other musical skills in your browser. The successor to <https://github.com/leafo/mursic>.

Learn more on [the guide](https://sightreading.training/about).

![screenshot](http://leafo.net/shotsnb/2016-05-14_16-30-55.png)

## About this fork

This is a fork of [leafo/sightreading.training](https://github.com/leafo/sightreading.training)
by Leaf Corcoran, extended with practice features for the piano. The original
code and the site linked above are his work.

Different from the original so far:

* Gb major is written with a Cb instead of a B
* Ledger lines match the written note when three or more notes are shown in a flat key
* Scales and arpeggios with fingering for one or both hands, by [Jonny-Skelton](https://github.com/Jonny-Skelton/sightreading.training)
* The notes show which hand plays them, and which finger where that's clear. Both can be turned off
* Flash cards for learning the key signatures of all major and minor keys: name the key and play its scale
* The interval flash cards can be answered with a MIDI keyboard
* The flash cards can show the answer
* The chord flash cards have levels like the key signatures
* F# major, written with an E# instead of an F
* A page for reading rhythms, with 16 rhythm-only levels from quarter notes to triplets and 14 levels combining rhythms with five-note melodies on treble and bass staves with finger numbers. It shows how to count, and plays the line with a metronome. When you play along, it shows which notes were too early, too late, missing or the wrong key. The delay of the speakers and the keyboard is measured for that. There's a page about it in the guide
* A piano technique page (`/technique`) and an illustrated posture guide (`/guide/posture`) for self-taught learners: 5-point pre-practice posture checklist, 14 deterministic four-bar drills across four stages (single hands, both hands on a grand staff, thumb-under scales, and public-domain Hanon Nos. 1, 2, and 5), per-finger timing and dynamic MIDI velocity-balance evaluation, two-hand synchronization metrics, actionable practice hints, level progression, and persisted per-finger history
* External MIDI library under Play Along (`/play-along`) that works without a backend: pure-JS Standard MIDI File parser (`.mid`/`.midi`), recursive local folder browsing including subdirectories (File System Access API with IndexedDB persistence, `<input webkitdirectory>` fallback, and drag-and-drop), plus the open difficulty-sorted online piano catalog [quest-piano-catalog](https://github.com/JeremyAley/quest-piano-catalog) (222 pieces with 4 difficulty levels each and 1,200 graded sight-reading pieces)
* Practice levels that add one new thing at a time. The app suggests a harder or an easier level depending on how it's going, or switches by itself. A bar shows how close the next change is
* The last used level or settings are remembered
* Notes, rhythms and key signatures that often go wrong can come up more often
* The rhythm and technique pages suggest a faster or slower tempo
* Practice sessions of 10, 20 or 30 minutes (`/session`) that mix technique, rhythm, reading notes and key signatures, with more time for what's difficult
* The speed can be changed while notes are scrolling
* The MIDI device for the output is remembered, not only the one for the input
* The play, stop, record and next buttons of a MIDI keyboard control the exercises. Which ones they are can be learned by pressing them
* The intervals exercise is different each time
* The app and the guide are available in German, including German note names
* Log in and register are hidden when the app runs without the backend
* `npm test` runs the frontend specs without a browser or backend

`main` holds this fork's version. `master` is an unchanged copy of the original,
used to bring in its updates:

```bash
git remote add upstream https://github.com/leafo/sightreading.training.git # only once
git fetch upstream
git switch master && git merge --ff-only upstream/master && git push origin master
git switch main && git merge master # then run npm test and push
```

## Frontend development

The frontend is a React app that can be developed without the backend (Lua,
PostgreSQL, tup). All you need is Node:

```bash
npm install
npm run dev
```

Then open <http://localhost:3000/>. The dev server bundles with esbuild,
watches for changes, and reloads the page automatically. Backend-only features
(accounts, stats, saving LML songs on the server) are not available in this mode;
everything else works, including MIDI input and output as well as the local and
online MIDI library under Play Along.

The full site build (backend + minified production assets) uses the
[tup](https://gittup.org/tup/) build system, see the Tupfiles in the repo.

