// Which hand plays a note, and piano fingering for scales, arpeggios, triads and
// five notes next to each other. Fingers are numbered 1 (thumb) to 5 (pinky). All
// functions for fingers take notes in ascending order and return one finger per
// note; descending passages reuse the same finger for each note.
//
// Generators attach it to the columns of notes they create:
//   column.fingering = [{ note, hand: "left" or "right", finger }]
// finger is only there if it's known. For random notes there's no right one

import {parseNote, MIDDLE_C_PITCH} from "st/music"

const BLACK_KEYS = new Set([1, 3, 6, 8, 10])

export function isBlackKey(note) {
  return BLACK_KEYS.has(pitchClass(note))
}

function pitchClass(note) {
  return ((parseNote(note) % 12) + 12) % 12
}

// One octave of each major scale, ascending from tonic to tonic, keyed by the
// pitch class of the tonic (so F# and Gb share an entry)
export const MAJOR_SCALE_FINGERINGS = {
  // C
  0: {
    right: [1, 2, 3, 1, 2, 3, 4, 5],
    left: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  // G
  7: {
    right: [1, 2, 3, 1, 2, 3, 4, 5],
    left: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  // D
  2: {
    right: [1, 2, 3, 1, 2, 3, 4, 5],
    left: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  // A
  9: {
    right: [1, 2, 3, 1, 2, 3, 4, 5],
    left: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  // E
  4: {
    right: [1, 2, 3, 1, 2, 3, 4, 5],
    left: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  // B
  11: {
    right: [1, 2, 3, 1, 2, 3, 4, 5],
    left: [4, 3, 2, 1, 4, 3, 2, 1],
  },
  // F
  5: {
    right: [1, 2, 3, 4, 1, 2, 3, 4],
    left: [5, 4, 3, 2, 1, 3, 2, 1],
  },
  // Bb
  10: {
    right: [4, 1, 2, 3, 1, 2, 3, 4],
    left: [3, 2, 1, 4, 3, 2, 1, 3],
  },
  // Eb
  3: {
    right: [3, 1, 2, 3, 4, 1, 2, 3],
    left: [3, 2, 1, 4, 3, 2, 1, 3],
  },
  // Ab
  8: {
    right: [3, 4, 1, 2, 3, 1, 2, 3],
    left: [3, 2, 1, 4, 3, 2, 1, 3],
  },
  // Db
  1: {
    right: [2, 3, 1, 2, 3, 4, 1, 2],
    left: [3, 2, 1, 4, 3, 2, 1, 3],
  },
  // Gb / F#
  6: {
    right: [2, 3, 4, 1, 2, 3, 1, 2],
    left: [4, 3, 2, 1, 3, 2, 1, 4],
  },
}

// Extends a one octave fingering (tonic to tonic) over multiple octaves. The
// first and last notes keep their fingers, the tonics in between are where
// the thumb crosses: the thumb if either end uses it, otherwise the finger
// the octave finishes on (eg. Bb right hand: 4 1 2 3 1 2 3 [4] 1 2 ...)
export function extendOctaveFingering(oneOctave, octaves) {
  let perOctave = oneOctave.length - 1
  let first = oneOctave[0]
  let last = oneOctave[perOctave]
  let innerTonic = (first == 1 || last == 1) ? 1 : last

  let out = []
  for (let i = 0; i <= perOctave * octaves; i++) {
    let degree = i % perOctave

    if (i == 0) {
      out.push(first)
    } else if (i == perOctave * octaves) {
      out.push(last)
    } else if (degree == 0) {
      out.push(innerTonic)
    } else {
      out.push(oneOctave[degree])
    }
  }

  return out
}

// major scale starting on the tonic, notes.length must be 7 * octaves + 1
export function majorScaleFingering(notes, hand) {
  let table = MAJOR_SCALE_FINGERINGS[pitchClass(notes[0])]
  let octaves = (notes.length - 1) / 7

  if (!table || !Number.isInteger(octaves)) {
    throw new Error(`no major scale fingering for ${notes.join(" ")}`)
  }

  return extendOctaveFingering(table[hand], octaves)
}

// 3 on black keys, 1 on white keys, and 2 where two white keys are next to
// each other (E-F and B-C): the upper one in the right hand, the lower one in
// the left hand
export function chromaticScaleFingering(notes, hand) {
  let white = i => i >= 0 && i < notes.length && !isBlackKey(notes[i])

  return notes.map((note, i) => {
    if (isBlackKey(note)) {
      return 3
    }

    let neighbor = hand == "right" ? i - 1 : i + 1
    return white(neighbor) ? 2 : 1
  })
}

export function scaleFingering(scale, notes, hand) {
  if (scale.chromatic) {
    return chromaticScaleFingering(notes, hand)
  }

  return majorScaleFingering(notes, hand)
}

// Triad arpeggio in any inversion, notes.length must be 3 * octaves + 1.
//
// The thumb goes on one chord tone, which repeats every octave:
//   right hand going up: thumb, 2, then 3 or 4 before the thumb passes under
//   left hand going up: thumb, then 3 or 4 crossing over, then 2
// The thumb never goes on a black key unless the chord is all black keys. When
// the first note is white the thumb starts there, so the outer note at the
// end of the run (top for right hand, bottom for left hand) gets 5. The
// crossing finger is 3 when it has to stretch a fourth from the thumb, or in the
// left hand a major third to a black key, otherwise 4.
export function arpeggioFingering(notes, hand) {
  if ((notes.length - 1) % 3 != 0) {
    throw new Error(`arpeggio must have 3 notes per octave: ${notes.join(" ")}`)
  }

  let chord = notes.slice(0, 3)
  let allBlack = chord.every(isBlackKey)
  let startsWhite = !isBlackKey(notes[0]) || allBlack

  // index (0-2) into the chord of the note the thumb plays
  let thumb

  if (startsWhite) {
    thumb = 0
  } else if (hand == "right") {
    // first white key going up
    thumb = chord.findIndex(n => !isBlackKey(n))
  } else {
    // first white key going down from the top
    thumb = [2, 1].find(i => !isBlackKey(chord[i]))
  }

  let at = i => chord[((i % 3) + 3) % 3]
  let semitones = (a, b) => (((pitchClass(b) - pitchClass(a)) % 12) + 12) % 12

  let crossingFinger
  let fingerFor // finger by position relative to the thumb (0, 1, 2)

  if (hand == "right") {
    // thumb passes under from the note before it
    let crossNote = at(thumb + 2)
    crossingFinger = semitones(crossNote, at(thumb)) >= 5 ? 3 : 4
    fingerFor = [1, 2, crossingFinger]
  } else {
    // crossing finger goes over the thumb to the next note up
    let crossNote = at(thumb + 1)
    let distance = semitones(at(thumb), crossNote)

    // 3 also reaches a black key a major third up better, eg. D to F#
    crossingFinger = distance >= 5 || (distance == 4 && isBlackKey(crossNote)) ? 3 : 4
    fingerFor = [1, crossingFinger, 2]
  }

  let out = notes.map((note, i) => fingerFor[(((i - thumb) % 3) + 3) % 3])
  let lastIdx = out.length - 1

  if (startsWhite) {
    // the thumb has nowhere to cross at the outer end of the run
    if (hand == "right") {
      out[lastIdx] = 5
    } else {
      out[0] = 5
    }
  } else if (hand == "right" && out[0] == crossingFinger) {
    // starting just before the thumb: no need to reach with the crossing finger
    out[0] = 2
  }

  return out
}

// the hand that usually plays the staff, undefined if it's for both
export function handForStaff(staff) {
  return { treble: "right", bass: "left" }[staff.name]
}

// the hand for notes that are played by a single one, staffHand: see handForStaff
export function handForNotes(notes, staffHand) {
  if (staffHand) {
    return staffHand
  }

  let average = notes.reduce((sum, note) => sum + parseNote(note), 0) / notes.length
  return average < MIDDLE_C_PITCH ? "left" : "right"
}

// Fingers for five notes next to each other, every finger has its own key
export function fiveFingerFingering(hand) {
  return hand == "right" ? [1, 2, 3, 4, 5] : [5, 4, 3, 2, 1]
}

// Closed triads, inversion: 0 for root position. The middle finger moves where the
// fourth is
export function triadFingering(inversion, hand) {
  if (hand == "right") {
    return inversion == 1 ? [1, 2, 5] : [1, 3, 5]
  }

  return inversion == 2 ? [5, 2, 1] : [5, 3, 1]
}

// The hand and the finger for every note of a column, also for columns that come
// without them: then it's the hand of the staff the note is on
export function columnFingering(column, staffHand) {
  return column.fingering || [].concat(column).map(note => ({
    note, hand: handForNotes([note], staffHand)
  }))
}

// If the hands have to be pointed out for the column at the index: for the one that's
// played next, when they are different from the ones before, and when one of them plays
// notes on the staff of the other one
export function needsHands(columns, idx, staffHand) {
  let hands = column => [...new Set(columnFingering(column, staffHand).map(({hand}) => hand))]
    .sort().join(" ")

  return idx == 0 ||
    hands(columns[idx - 1]) != hands(columns[idx]) ||
    columnFingering(columns[idx], staffHand)
      .some(({note, hand}) => hand != handForNotes([note], staffHand))
}

// Where the finger numbers of a hand go in a column: above the notes of the right hand
// and below the ones of the left hand, like in sheet music. In chords they are beside
// the notes, so that it's clear which one they are for
export function fingerPlace(fingering, hand) {
  if (fingering.filter(f => f.hand == hand).length > 1) {
    return "beside"
  }

  return hand == "right" ? "above" : "below"
}
