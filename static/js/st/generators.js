
import {parseNote, noteName, MajorScale, Chord} from "st/music"
import MersenneTwister from "mersennetwister"

import {shuffled} from "st/util"
import {pickWeighted} from "st/practice_weights"
import {
  scaleFingering, arpeggioFingering, triadFingering, fiveFingerFingering, handForNotes
} from "st/fingering"

// takes generator object from data
export function generatorDefaultSettings(generator, staff) {
  let out = {}

  if (!generator.inputs) {
    return out
  }

  let defaultValue = input => {
    if ("default" in input) {
      return input.default
    }

    switch (input.type) {
      case "select":
        return input.values[0].name
      case "range":
        return input.min
      case "noteRange":
        if (staff && input.name == "noteRange") {
          return [
            parseNote(staff.range[0]),
            parseNote(staff.range[1])
          ]
        } else {
          return [input.min, input.max]
        }
    }
  }

  for (let input of generator.inputs) {
    out[input.name] = defaultValue(input)
  }

  return out
}

// strip any values that don't make sense
export function fixGeneratorSettings(generator, settings) {
  let out = {}

  let isPitch = (value, input) =>
    Number.isInteger(value) && value >= input.min && value <= input.max

  if (!generator.inputs) {
    return out
  }

  for (let input of generator.inputs) {
    let currentValue = settings[input.name]
    if (currentValue != null) {
      switch (input.type) {
        case "select": {
          let found = input.values.find(v => v.name == currentValue)
          if (!found) {
            currentValue = null
          }
          break
        }
        case "note": {
          if (!isPitch(currentValue, input)) {
            currentValue = null
          }
          break
        }
        case "noteRange": {
          let [min, max] = Array.isArray(currentValue) ? currentValue : []
          if (!isPitch(min, input) || !isPitch(max, input) || min > max) {
            currentValue = null
          }
          break
        }
        case "toggles": {
          currentValue = Object.fromEntries(
            input.options.map(name => [name, currentValue[name] === true])
          )
          break
        }
        case "range": {
          if (typeof currentValue == "number") {
            currentValue = Math.min(
              input.max,
              Math.max(input.min, +currentValue)
            )
          } else {
            currentValue = null
          }
          break
        }
        case "bool": {
          if (typeof currentValue != "boolean") {
            currentValue = null
          }
          break
        }
      }

      if (currentValue == null) {
        console.warn(`Truncating generator input: ${input.name}`)
        continue
      }

      out[input.name] = currentValue
    }
  }

  return out
}

export function testRandomNotes() {
  let scale = new MajorScale("C")
  // let notes = scale.getLooseRange("A4", "C7")
  let notes = scale.getLooseRange("C3", "C7")

  let r = new RandomNotes(notes, {})

  let totalCount = 0
  let counts = {}
  for (let note of notes) {
    counts[note] = 0
  }

  for (let i = 0; i < 10000; i++) {
    for (let group of r.handGroups()) {
      for (let n of group) {
        counts[n] += 1
      }
    }
    totalCount += 1
  }

  console.log("total", totalCount, counts)
  let ratios = {}

  for (let note of notes) {
    ratios[note] = counts[note] / totalCount * 100
  }

  console.log("ratios", ratios)
}


export function testSkewRand(iterations=1) {
  let r = new RandomNotes([], {})
  let counts = {}

  let totalCount = 0
  for (let i = 0; i < 10000; i++) {
    let k = r.skewRand(5, iterations)
    counts[k] = (counts[k] || 0) + 1
    totalCount++
  }

  console.log(counts)
}


export class Generator {
  constructor(opts={}) {
    this.smoothness = opts.smoothness || 0
    // returns how often a note should come up compared to the others, if they aren't all the same
    this.noteWeight = opts.noteWeight
  }

  // weightOf: for the item, the default is for notes
  pick(items, weightOf=this.noteWeight) {
    return this.noteWeight ?
      pickWeighted(items, weightOf, () => this.generator.random()) :
      items[this.generator.int() % items.length]
  }

  // remember which hand plays the notes, fingers: one for every note if they are known
  withHand(column, hand, fingers=[]) {
    column.fingering = column.map((note, idx) => ({ note, hand, finger: fingers[idx] }))
    return column
  }

  // a single column for both hands
  withBothHands(left, right) {
    let column = left.concat(right)
    column.fingering = [
      ...this.withHand(left, "left").fingering,
      ...this.withHand(right, "right").fingering,
    ]
    return column
  }

  averagePitch(notes) {
    if (notes.length == 0) {
      throw new Error("trying to find average of empty note list")
    }

    let pitches = notes.map(parseNote)
    return pitches.reduce((a, b) => a + b, 0) / pitches.length
  }

  _nextNote() {
    throw new Error("missing _nextNote implementation")
  }

  nextNote() {
    return this.nextNoteSmooth(this.smoothness + 1, this._nextNote.bind(this))
  }

  // sort by minimizing min pitch difference
  sortedCandidatesIndividual(iterations=1, nextNote) {
    if (iterations == 1) {
      return nextNote()
    }

    if (!this.lastNotes) {
      this.lastNotes = nextNote()
      return this.lastNotes
    }

    let pitches = this.lastNotes.map(parseNote)

    let candidates = []
    for (let i = 0; i < iterations; i++) {
      let c = nextNote()
      let score = 0

      for (let n of c) {
        let scores = pitches.map(p => Math.abs(p - parseNote(n)))
        score += Math.min(...scores)
      }

      candidates.push([score, c])
    }

    candidates.sort(([a], [b]) => a - b)
    return candidates
  }

  // sorts by minimizing average pitch
  sortedCandidatesAverage(iterations, nextNote) {
    let target = this.averagePitch(this.lastNotes)

    let candidates = []
    for (let i = 0; i < iterations; i++) {
      let c = nextNote()
      let avg = this.averagePitch(c)

      candidates.push([
        Math.abs(avg - target), c
      ])
    }

    candidates.sort(([a], [b]) => a - b)
    return candidates
  }

  nextNoteSmooth(iterations=1, nextNote) {
    // not smoothing, don't care
    if (iterations == 1) {
      return nextNote()
    }

    if (!this.lastNotes) {
      this.lastNotes = nextNote()
      return this.lastNotes
    }

    let candidates = this.sortedCandidatesIndividual(iterations, nextNote)
    let out = candidates[0][1] // abandon case

    for (let [diff, notes] of candidates) {
      // no repeats
      if (diff == 0 && notes.sort().join("-") == this.lastNotes.sort().join("-")) {
        continue
      }

      out = notes
      break
    }

    this.lastNotes = out
    return out
  }
}

export class RandomNotes extends Generator {
  handSize = 11

  constructor(notes, opts={}) {
    super(opts)
    this.generator = new MersenneTwister()
    this.notes = notes
    this.notesPerColumn = opts.notes || 1
    this.scale = opts.scale
    this.hands = opts.hands || 2
    this.staffHand = opts.staffHand
  }

  // divide up items into n groups, pick a item from each group
  // items: list of items
  // n: number of groups (and items selected)
  pickNDist(items, n) {
    if (!items.length) {
      return []
    }

    if (n == 0) {
      return []
    }

    if (n == 1) {
      return [this.pick(items)]
    }

    let groups = []

    for (let k = 0; k < items.length; k++) {
      let group = Math.min(n - 1, Math.floor(k / (items.length - 1) * n))

      if (!groups[group]) {
        groups[group] = []
      }

      groups[group].push(items[k])
    }

    return groups.map(g => this.pick(g))
  }

  getNotesForHand(pitches, left) {
    let start = pitches[0] + left
    return pitches.map(p => p - start)
      .filter(p => p >= 0 && p < this.handSize)
      .map(p => p + start) // put it back
  }

  // generate random number [0,n[ with skew towards 0 based on normal dist
  // iterations controls how normal the normal dist is, 1 is flat dist
  skewRand(n, iterations=1) {
    let r = 0

    for (let i = 0; i < iterations; i++) {
      r += this.generator.random()
    }

    // from 0 to 1 with bias towards 0
    r = Math.abs((r / iterations - 0.5) * 2)
    return Math.floor(n * r)
  }

  handGroups(notes=this.notes) {
    let pitches = notes.map(parseNote)
    pitches.sort((a, b) => a - b)

    let range = pitches[pitches.length - 1] - pitches[0]

    // rake a random hand if we only need one
    if (this.hands == 1) {
      let rootRange = range - this.handSize
      return [
        this.getNotesForHand(pitches, this.generator.int() % rootRange).map(noteName)
      ]
    }

    // how much space between hands if hands are at ends
    let handSpace = range - 2 * this.handSize + 1
    let firstHandMovement = handSpace > 0 ? this.skewRand(handSpace, 2) : 0
    let remainingSpace = handSpace - firstHandMovement
    let secondHandMovement = remainingSpace > 0 ? this.skewRand(remainingSpace, 2) : 0

    let rightHandStart = range - this.handSize + 1
    let moveLeftFirst = this.generator.int() % 2 == 0

    let leftHand, rightHand

    if (moveLeftFirst) {
      leftHand = this.getNotesForHand(pitches, firstHandMovement)
      rightHand = this.getNotesForHand(pitches, rightHandStart - secondHandMovement)
    } else {
      leftHand = this.getNotesForHand(pitches, secondHandMovement)
      rightHand = this.getNotesForHand(pitches, rightHandStart - firstHandMovement)
    }

    // resolve overlaps
    if (leftHand[leftHand.leftHand - 1] > rightHand[0]) {
      console.warn("fixing overlap")
      let mid = leftHand[leftHand.leftHand - 1] + rightHand[0] / 2
      leftHand = leftHand.filter(n => n <= mid)
      rightHand = rightHand.filter(n => n > mid)
    }

    return [
      leftHand.map(noteName),
      rightHand.map(noteName),
    ]
  }

  notesInRandomChord() {
    let degree = 1 + this.generator.int() % this.scale.steps.length
    let steps = this.scale.buildChordSteps(degree, 3) // seven chords
    let chord = new Chord(this.scale.degreeToName(degree), steps)
    this.lastChord = chord
    return this.notes.filter(n => chord.containsNote(n))
  }

  nextNoteWithoutAnnotation() {
    this.lastChord = null
    let notes = this.scale ? this.notesInRandomChord() : this.notes

    if (this.notesPerColumn < (this.hands == 1 ? 2 : 3)) {
      // skip the hand stuff since it messes with the distribution
      let column = this.pickNDist(notes, this.notesPerColumn)

      if (column.length == 2) {
        return this.withBothHands(column.slice(0, 1), column.slice(1))
      }

      return this.withFiveFingers(column)
    }

    let hands = this.handGroups(notes)

    if (hands.length == 1) {
      let column = this.pickNDist(hands[0], this.notesPerColumn)
      return this.withHand(column, handForNotes(column, this.staffHand))
    }

    // take some notes from each hand group
    let notesForLeft = Math.floor(this.notesPerColumn / 2)
    let notesForRight = Math.floor(this.notesPerColumn / 2)

    // odd amount, randomly assign last note
    if (this.notesPerColumn % 2 == 1) {
      if (this.generator.int() % 2 == 0) {
        notesForLeft += 1
      } else {
        notesForRight += 1
      }
    }

    return this.withBothHands(
      this.pickNDist(hands[0], notesForLeft),
      this.pickNDist(hands[1], notesForRight)
    )
  }

  // for a single note, the finger is only known if the hand never has to move
  withFiveFingers(column) {
    if (this.notes.length != 5) {
      return this.withHand(column, handForNotes(column, this.staffHand))
    }

    let hand = handForNotes(this.notes, this.staffHand)
    let fingers = fiveFingerFingering(hand)
    return this.withHand(column, hand, column.map(note => fingers[this.notes.indexOf(note)]))
  }

  _nextNote() {
    let out = this.nextNoteWithoutAnnotation()

    // // how to annotate chords:
    // if (this.lastChord) {
    //   out.annotation = this.lastChord.root + this.lastChord.chordShapeName()
    // }

    return out
  }
}

// for debugging staves
export class SweepRangeNotes {
  constructor(notes) {
    this.notes = notes;
    this.i = 0;
    this.ascending = true;
  }

  nextNote() {
    if (this.i < 0) {
      this.i = 1;
      this.ascending = !this.ascending;
    }

    if (this.i >= this.notes.length) {
      this.i = this.notes.length - 2;
      this.ascending = !this.ascending;
    }

    if (this.ascending) {
      return this.notes[this.i++ % this.notes.length];
    } else {
      return this.notes[this.i-- % this.notes.length];
    }
  }
}

export class MiniSteps {
  constructor(notes) {
    this.notes = notes;
    this.generator = new MersenneTwister();
  }

  nextStep() {
    return {
      position: this.generator.int() % this.notes.length,
      remaining: 2 + this.generator.int() % 2,
      direction: this.generator.int() % 2 == 0 ? 1 : -1,
    };
  }

  nextNote() {
    if (!this.currentStep || this.currentStep.remaining == 0) {
      this.currentStep = this.nextStep();
    }

    let position = this.currentStep.position + this.notes.length;
    this.currentStep.position += this.currentStep.direction;
    this.currentStep.remaining -= 1;

    return this.notes[position % this.notes.length];
  }
}

export class ShapeGenerator extends Generator {
  constructor(opts) {
    super(opts)
    this.generator = new MersenneTwister()
  }

  _nextNote() {
    let shape = this.shapes[this.generator.int() % this.shapes.length]
    let shapeMax = Math.max(...shape)

    if (shapeMax > this.notes.length) {
      throw "shape too big for available notes";
    }

    let notesAt = bass => shape.map((offset) => this.notes[(bass + offset) % this.notes.length])

    // a chord is as difficult as its notes are on average
    let bass = this.pick([...Array(this.notes.length - shapeMax).keys()], bass => {
      let weights = notesAt(bass).map(this.noteWeight)
      return weights.reduce((sum, weight) => sum + weight, 0) / weights.length
    })

    return this.addHands(
      notesAt(bass),
      this.shapes.indexOf(shape)
    )
  }

  // override to tell which hands play the notes
  addHands(column, shapeIdx) {
    return column
  }

  // get the shape and all the inversions for it
  inversions(shape) {
    shape = [...shape]
    shape.sort((a,b) => a - b)

    let out = [shape]
    let count = shape.length - 1

    while (count > 0) {
      let dupe = [...out[out.length - 1]]
      dupe.push(dupe.shift() + 7)
      dupe.sort((a,b) => a - b)

      while (dupe[0] > 0) {
        for (let i in dupe) {
          dupe[i] -= 1
        }
      }
      out.push(dupe)
      count--;
    }

    return out
  }
}

export class TriadNotes extends ShapeGenerator {
  constructor(notes, opts) {
    super(opts)
    this.notes = notes
    this.staffHand = opts && opts.staffHand
    this.shapes = this.inversions([0,2,4])
  }

  addHands(column, inversion) {
    let hand = handForNotes(column, this.staffHand)
    return this.withHand(column, hand, triadFingering(inversion, hand))
  }
}

export class SevenOpenNotes extends ShapeGenerator {
  constructor(notes, opts) {
    super(opts)

    this.notes = notes;
    // some random inversions spaced apart
    this.shapes = [
      // root on bottom
      [0, 4, 9, 13],
      [0, 6, 9, 11],

      // third on bottom
      [2 - 2, 6 - 2, 11 - 2, 14 - 2],
      [2 - 2, 7 - 2, 11 - 2, 13 - 2],

      // fifth on bottom
      [4 - 4, 6 - 4, 9 - 4, 14 - 4],
      [4 - 4, 7 - 4, 9 - 4, 13 - 4],

    ]
  }

  // too wide for a single hand
  addHands(column) {
    return this.withBothHands(column.slice(0, 2), column.slice(2))
  }
}

export class ProgressionGenerator extends Generator {
  constructor(scale, range, progression, opts) {
    super(opts)
    this.position = 0
    this.progression = progression
    this.generator = new MersenneTwister()
    this.scale = scale;
    this.range = range;
    this.staffHand = opts && opts.staffHand

    // calculate all the roots we can use to build chords on top of
    let roots = scale.getLooseRange(...range)
    this.rootsByDegree = {}

    for (let r of roots) {
      let degree = scale.getDegree(r)
      this.rootsByDegree[degree] = this.rootsByDegree[degree] || []
      this.rootsByDegree[degree].push(r)
    }
  }

  _nextNote() {
    let [degree, shape] = this.progression[this.position % this.progression.length]
    this.position += 1

    let name = this.scale.degreeToName(degree)
    let chord = new Chord(name, shape)
    let notes = this.scale.getLooseRange(...this.range).filter(n => chord.containsNote(n))

    let notesPerChord = 4
    let starts = notes.length - notesPerChord

    let p = this.generator.int() % starts

    let column = [...notes.slice(p, p + notesPerChord)]
    return this.withHand(column, handForNotes(column, this.staffHand))
  }

  nextNoteOld() {
    let [degree, chord] = this.progression[this.position % this.progression.length]
    let availableRoots = this.rootsByDegree[degree]
    this.position += 1

    if (!availableRoots) {
      throw new Error("chord doesn't fit in scale range")
    }

    // console.log("availalbe roots", availableRoots)
    // console.log(chord)

    return Chord.notes(availableRoots[this.generator.int() % availableRoots.length], chord)
  }
}

// a generator that generates series of notes from positions
export class PositionGenerator extends Generator {
  constructor(notes, opts) {
    super(opts)
    this.notes = notes
    this.staffHand = opts && opts.staffHand
    this.generator = new MersenneTwister()
  }

  // five notes next to each other with their fingers, from low to high
  positionAt(offset) {
    let notes = [...this.notes.slice(offset, offset + 5)]
    let hand = handForNotes(notes, this.staffHand)
    let fingers = fiveFingerFingering(hand)

    return notes.map((note, i) => this.withHand([note], hand, [fingers[i]]))
  }

  // the lowest note of a position comes first
  getFingerSet() {
    let [first, ...others] = this.positionAt(this.generator.int() % (this.notes.length - 5))
    return [first, ...shuffled(others, this.generator)]
  }

  // the notes of every position, lets the staff size itself up front
  allColumns() {
    return [...Array(this.notes.length - 5).keys()].flatMap(offset => this.positionAt(offset))
  }

  nextNote() {
    let first = false

    if (!this.fingerSet || !this.fingerSet.length) {
      this.fingerSet = this.getFingerSet()
      first = true
    }

    let out = this.fingerSet.shift()
    if (first) {
      out.annotation = `${out.fingering[0].finger}`
    }

    return out
  }
}

// plays a scale (or arpeggio of the tonic triad) up and down over a number
// of octaves. The right hand starts on the tonic closest to middle C (C5),
// the left hand an octave below that
//
// opts:
//   octaves: number of octaves to ascend before turning around
//   arpeggio: only play notes of the tonic triad
//   inversion: 0 = root position, 1 = first, 2 = second (arpeggio only)
//   hand: "right", "left", or "both" (both plays the hands an octave apart)
//   startOctaveOffset: shift the starting note by this many octaves
export class ScaleGenerator extends Generator {
  static INVERSIONS = ["root position", "1st inversion", "2nd inversion"]
  static HANDS = ["right", "left", "both"]

  // octave offset of each hand relative to the right hand
  static HAND_OFFSETS = {
    left: -1,
    right: 0,
  }

  constructor(scale, opts={}) {
    super(opts)
    this.scale = scale
    this.octaves = opts.octaves || 1
    this.arpeggio = !!opts.arpeggio
    this.inversion = this.arpeggio ? (opts.inversion || 0) : 0
    this.hand = opts.hand || "right"
    this.startOctaveOffset = opts.startOctaveOffset || 0

    // ordered low to high so each column is sorted by pitch
    let hands = this.hand == "both" ? ["left", "right"] : [this.hand]

    this.hands = hands
    this.sequences = []
    this.fingerings = []

    for (let hand of hands) {
      let offset = ScaleGenerator.HAND_OFFSETS[hand]
      if (offset == null) {
        throw new Error(`ScaleGenerator: invalid hand ${hand}`)
      }

      let up = this.ascendingNotes(this.startOctaveOffset + offset)
      let upFingers = this.arpeggio ?
        arpeggioFingering(up, hand) : scaleFingering(this.scale, up, hand)

      this.sequences.push(this.upAndDown(up))
      this.fingerings.push(this.upAndDown(upFingers))
    }

    this.position = 0
  }

  // pitch of the tonic closest to middle C, preferring the lower one on a tie
  tonicPitch(octaveOffset=0) {
    let middleC = parseNote("C5")
    let pitch = parseNote(`${this.scale.root}5`)

    while (pitch - middleC >= 6) {
      pitch -= 12
    }

    while (middleC - pitch > 6) {
      pitch += 12
    }

    return pitch + octaveOffset * 12
  }

  // all notes available to the exercise, spelled for the scale's key
  availableNotes() {
    let notes = this.scale.getFullRange()

    if (this.arpeggio) {
      let chord = new Chord(this.scale.root, this.scale.buildChordSteps(1, 2))
      notes = notes.filter(n => chord.containsNote(n))
    }

    return notes
  }

  // the notes going up from the starting note, octaves * notes per octave + 1
  ascendingNotes(octaveOffset=0) {
    let notes = this.availableNotes()
    let tonic = this.tonicPitch(octaveOffset)

    let tonicIdx = notes.findIndex(n => parseNote(n) == tonic)
    if (tonicIdx == -1) {
      throw new Error(`ScaleGenerator: could not find tonic ${noteName(tonic)}`)
    }

    // inversions start on a later chord tone above the tonic
    let start = tonicIdx + this.inversion
    let notesPerOctave = this.arpeggio ? 3 : this.scale.steps.length
    let end = start + notesPerOctave * this.octaves

    return notes.slice(start, end + 1)
  }

  // one full cycle: up and back down, without repeating the starting note
  // (the next cycle begins with it). Works for notes or their fingers
  upAndDown(up) {
    return up.concat(up.slice(1, -1).reverse())
  }

  nextNote() {
    let idx = this.position % this.sequences[0].length
    this.position += 1
    return this.columnAt(idx)
  }

  // every column in the repeating cycle, lets the staff size itself up front
  allColumns() {
    return this.sequences[0].map((_, idx) => this.columnAt(idx))
  }

  columnAt(idx) {
    let column = this.sequences.map(sequence => sequence[idx])
    column.fingering = this.hands.map((hand, h) => ({
      hand,
      note: this.sequences[h][idx],
      finger: this.fingerings[h][idx],
    }))

    return column
  }
}

export class IntervalGenerator extends Generator {
  constructor(notes, opts) {
    super(opts)
    this.notes = notes
    this.generator = new MersenneTwister()
    this.opts = opts
  }

  nextNote() {
    // hard code interval for testing
    let inputIntervals = this.opts.intervals || {}
    let intervals = {}
    for (let key of Object.keys(inputIntervals)) {
      if (key.match(/\d+/) && inputIntervals[key]) {
        intervals[key] = true
      }
    }

    if (Object.keys(intervals).length == 0) {
      return "C5"
    }

    let intervalArray = Object.keys(intervals).map(i => +i - 1)

    // the intervals that can be played from a note without leaving the range
    let usableIntervals = idx => intervalArray.filter(i =>
      idx - i >= 0 || idx + i < this.notes.length
    )

    let available = this.currentNote != null ? usableIntervals(this.currentNote) : []

    if (available.length) {
      let interval = available[this.generator.int() % available.length]
      let sign = this.generator.int() % 2 == 0 ? -1 : 1
      let nextNote = this.currentNote + sign * interval

      if (nextNote < 0 || nextNote >= this.notes.length) {
        sign = -sign
      }

      this.currentNote = this.currentNote + sign * interval
    } else {
      // start on a note that has a usable interval. From there on there always
      // is one, since it's possible to go back. If the range is too small for
      // all of the intervals then any note will do
      let all = [...this.notes.keys()]
      let starts = all.filter(idx => usableIntervals(idx).length)
      if (!starts.length) {
        starts = all
      }

      this.currentNote = starts[this.generator.int() % starts.length]
    }

    return this.notes[this.currentNote]
  }
}

