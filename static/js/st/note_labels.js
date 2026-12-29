// Names of notes, keys and chords for showing them to the user. Everywhere else
// they have the English names from st/music, no matter what the language is

import {t, getLanguage} from "st/i18n"

// B is H, and Bb is B
function germanName(letter, accidental) {
  if (letter == "B") {
    return { "b": "B", "#": "His" }[accidental] || "H"
  }

  switch (accidental) {
    case "#":
      return `${letter}is`
    case "b":
      return "AE".includes(letter) ? `${letter}s` : `${letter}es`
    default:
      return letter
  }
}

// Middle C (C5) is c′, the octave below that is c, followed by C, C₁, C₂...
function germanOctave(name, octave) {
  if (octave < 4) {
    return name + ["₃", "₂", "₁", ""][octave]
  }

  return name.toLowerCase() + (["", "′", "″", "‴", "⁗"][octave - 4] ?? "′".repeat(octave - 4))
}

// note: with or without octave, eg. "Bb5" or "Bb"
export function noteLabel(note, language=getLanguage()) {
  if (language != "de") {
    return note
  }

  let [, letter, accidental, octave] = note.match(/^([A-G])(#|b)?(\d+)?$/)
  let name = germanName(letter, accidental)
  return octave == null ? name : germanOctave(name, +octave)
}

// short name of a key signature, eg. "Bb"
export function keyLabel(keySignature, language=getLanguage()) {
  if (keySignature.isChromatic()) {
    return t("key.chromatic", {}, language)
  }

  return noteLabel(keySignature.name(), language)
}

// eg. "Bb major"
export function majorKeyLabel(keySignature, language=getLanguage()) {
  return t("key.major", { key: keyLabel(keySignature, language) }, language)
}

// Roots of minor keys and chords are written in lower case in German, eg. "b-Moll"
function minorLabel(root, language) {
  let label = noteLabel(root, language)
  return language == "de" ? label.toLowerCase() : label
}

// short name of the minor key with the key signature, eg. "G" for two flats
export function minorLabelOfKey(keySignature, language=getLanguage()) {
  return minorLabel(keySignature.minorName(), language)
}

// eg. "G minor"
export function minorKeyLabel(keySignature, language=getLanguage()) {
  return t("key.minor", { key: minorLabelOfKey(keySignature, language) }, language)
}

export function chordLabel(chord, language=getLanguage()) {
  return chord.toString().replace(/^[A-G][#b]?/, root => noteLabel(root, language))
}

// spelled out, eg. "Bb minor", for the kinds of chords that have a text
export function chordName(chord, language=getLanguage()) {
  let type = chord.chordShapeName()
  let root = type == "m" ? minorLabel(chord.root, language) : noteLabel(chord.root, language)

  return t(`chord_name.${type}`, { root }, language)
}
