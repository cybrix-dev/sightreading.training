// Levels and settings of the flash cards for identifying chords.
//
// The settings are the same as what's shown on the page:
//
//   keySignatures: the keys the chords are from, { "-1": true }, by number of
//     sharps, negative for flats
//   inversions: if the root isn't always the lowest note

import {KeySignature, MajorScale, parseNote} from "st/music"
import {readConfig, writeConfig} from "st/config"
import {shuffled} from "st/util"
import {STAGES, stageKeys} from "st/key_cards"
import MersenneTwister from "mersennetwister"

const CONFIG_NAME = "flash_cards:chords"

// Ordered from easy to hard, with the keys that have up to stage sharps or flats.
// Every level adds a single new thing: first the keys, then their inversions
export const CHORD_LEVELS = [0, ...STAGES].flatMap(stage => [
  { stage, inversions: false },
  { stage, inversions: true },
])

export function chordLevelSettings({stage, inversions}) {
  return {
    keySignatures: Object.fromEntries(stageKeys(stage).map(count => [count, true])),
    inversions,
  }
}

function selectedKeys({keySignatures}) {
  return KeySignature.allKeySignatures()
    .map(key => key.count)
    .filter(count => keySignatures[count])
}

// index of the level with the settings, -1 if there is none
export function findChordLevel(settings) {
  let describe = settings => JSON.stringify([selectedKeys(settings), !!settings.inversions])
  let description = describe(settings)
  return CHORD_LEVELS.findIndex(level => describe(chordLevelSettings(level)) == description)
}

// All the different chords, with the keys they are in: { chord, keys }. The same
// chord in another key or inversion isn't a different one
export function allChords(settings) {
  let chords = new Map()

  for (let count of selectedKeys(settings)) {
    let key = new KeySignature(count)

    for (let chord of new MajorScale(key).allChords(3)) {
      let name = chord.toString()

      if (!chords.has(name)) {
        chords.set(name, { chord, keys: [] })
      }
      chords.get(name).keys.push(key)
    }
  }

  return [...chords.values()]
}

// For the next level every chord has to be right twice, without a mistake in between
export function levelUpCount(settings) {
  return allChords(settings).length * 2
}

// Decides which card comes next. Every chord is shown once before they start over
export class ChordCardDeck {
  constructor(settings, rand=new MersenneTwister()) {
    this.rand = rand
    this.chords = allChords(settings).map(chord => ({ ...chord, inversions: [] }))
    this.inversions = settings.inversions ? [0, 1, 2] : [0]
    this.queue = []
  }

  // { chord, keySignature, inversion }, undefined if there are no chords
  next() {
    if (!this.chords.length) { return }

    if (!this.queue.length) {
      // never the same chord twice in a row
      do {
        this.queue = shuffled(this.chords, this.rand)
      } while (this.queue[0] == this.last)
    }

    let next = this.last = this.queue.shift()

    // a chord has another inversion every time until there were all of them
    if (!next.inversions.length) {
      next.inversions = shuffled(this.inversions, this.rand)
    }

    return {
      chord: next.chord,
      keySignature: next.keys[this.rand.int() % next.keys.length],
      inversion: next.inversions.shift(),
    }
  }
}

// where the keys are on the piano, by pitch. Black keys are between the white key
// with the same position and the next one
const WHITE_KEYS = [0, 2, 4, 5, 7, 9, 11]
const BLACK_KEYS = [1, 3, null, 6, 8, 10]

// The roots of all chords that are asked for, ordered like on the piano:
// { root: "F#", isBlack: true, position: 3 }. There can be two for the same key,
// eg. F# and Gb
export function chordRoots(settings) {
  let pitch = root => (parseNote(`${root}5`) + 12) % 12
  let accidentals = ["", "#", "b"]
  let order = root => pitch(root) * 3 + accidentals.indexOf(root.slice(1))

  return [...new Set(allChords(settings).map(({chord}) => chord.root))]
    // F comes before E#, and F# before Gb
    .sort((a, b) => order(a) - order(b))
    .map(root => {
      let isBlack = !WHITE_KEYS.includes(pitch(root))
      return { root, isBlack, position: (isBlack ? BLACK_KEYS : WHITE_KEYS).indexOf(pitch(root)) }
    })
}

export function loadChordCardSettings() {
  let {keys, inversions} = readConfig(CONFIG_NAME) || {}

  let settings = {
    keySignatures: Object.fromEntries((Array.isArray(keys) ? keys : []).map(count => [count, true])),
    inversions: inversions === true,
  }

  // there'd be no cards without a key
  return selectedKeys(settings).length ? settings : chordLevelSettings(CHORD_LEVELS[0])
}

export function saveChordCardSettings(settings) {
  writeConfig(CONFIG_NAME, { keys: selectedKeys(settings), inversions: !!settings.inversions })
}
