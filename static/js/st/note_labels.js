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

export function chordLabel(chord, language=getLanguage()) {
  return chord.toString().replace(/^[A-G][#b]?/, root => noteLabel(root, language))
}
