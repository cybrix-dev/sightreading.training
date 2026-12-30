import {LOCALES, LANGUAGES, pickLanguage, t} from "st/i18n"
import {
  noteLabel, keyLabel, majorKeyLabel, minorLabelOfKey, minorKeyLabel, chordLabel, chordName
} from "st/note_labels"
import {KeySignature, ChromaticKeySignature, Chord, MajorScale, noteName} from "st/music"
import {STAVES, GENERATORS} from "st/data"
import {LEVELS, levelName} from "st/levels"
import {AutoChords} from "st/auto_chords"
import {TASKS, KEY_LEVELS} from "st/key_cards"
import {RHYTHM_EXERCISES, RHYTHM_LEVELS, RHYTHM_NOTE_LEVELS, parseLine} from "st/rhythms"
import {countLine} from "st/rhythm_layout"
import {judgeLine} from "st/rhythm_timing"
import {MIDI_BUTTONS} from "st/midi_buttons"
import {POSTURE_CHECKS} from "st/posture"
import {TECHNIQUE_EXERCISES, TECHNIQUE_STAGES} from "st/technique"
import {TECHNIQUE_TIP_TYPES} from "st/technique_timing"

describe("i18n", function() {
  let placeholders = text => (text.match(/\{\w+\}/g) || []).sort()

  it("has the same texts in every language", function() {
    expect(LANGUAGES.map(l => l.value).sort()).toEqual(Object.keys(LOCALES).sort())

    for (let language in LOCALES) {
      expect(Object.keys(LOCALES[language]).sort())
        .withContext(language).toEqual(Object.keys(LOCALES.en).sort())

      for (let key in LOCALES.en) {
        let text = LOCALES[language][key]
        expect(text.trim()).withContext(`${language} ${key}`).not.toBe("")
        expect(placeholders(text)).withContext(`${language} ${key}`)
          .toEqual(placeholders(LOCALES.en[key]))
      }
    }
  })

  it("has texts for everything in the settings", function() {
    let keys = STAVES.map(staff => `staff.${staff.name}`)

    for (let generator of GENERATORS.filter(g => !g.debug)) {
      keys.push(`generator.${generator.name}`)

      for (let input of generator.inputs || []) {
        keys.push(`input.${input.name}`)

        if (input.hint) {
          keys.push(`hint.${input.name}`)
        }

        for (let value of input.values || []) {
          keys.push(`option.${input.name}.${value.name}`)
        }
      }
    }

    keys.push(...LEVELS.map(level => `level.${level.exercise}`))
    expect(keys.filter(key => !(key in LOCALES.en))).toEqual([])
  })

  it("has texts for all kinds of autochords", function() {
    for (let {displayName} of AutoChords.allGenerators) {
      expect(`autochords.${displayName}` in LOCALES.en).withContext(displayName).toBe(true)
    }
  })

  it("has texts for all tasks of the key signature cards", function() {
    let keys = TASKS.flatMap(task => [`keys.tasks.${task}`, `keys.task_details.${task}`])
      .concat(KEY_LEVELS.map(({mode}) => `keys.levels.${mode}`))
    expect(keys.filter(key => !(key in LOCALES.en))).toEqual([])
  })

  it("has texts for all rhythm levels, and for counting", function() {
    let counts = countLine(parseLine(4, "8 8 16 16 16 16 8t 8t 8t 4"))
    let keys = [...RHYTHM_LEVELS, ...RHYTHM_NOTE_LEVELS].map(({id}) => `rhythm_level.${id}`)
      .concat(RHYTHM_EXERCISES.map(name => `rhythm.exercise.${name}`))
      .concat(counts.filter(({syllable}) => syllable).map(({syllable}) => `rhythm.count.${syllable}`))
    expect(keys.filter(key => !(key in LOCALES.en))).toEqual([])
  })

  it("has texts for how a rhythm was played, and for measuring the latency", function() {
    let {counts} = judgeLine(parseLine(4, "1"), [], 60)
    let keys = Object.keys(counts).map(name => `rhythm.result.${name}`)
      .concat(["ready", "failed", "done"].map(name => `rhythm.measuring.${name}`))
      .concat(["failed", "blocked", "inactive"].map(name => `rhythm.sound_error.${name}`))
      .concat(["known", "wrong"].map(name => `rhythm.not_counted.${name}`))
    expect(keys.filter(key => !(key in LOCALES.en))).toEqual([])
  })

  it("has texts for all midi buttons", function() {
    expect(MIDI_BUTTONS.filter(button => !(`midi.button.${button}` in LOCALES.en))).toEqual([])
  })

  it("has texts for all posture checks", function() {
    expect(POSTURE_CHECKS.filter(id => !(`posture.check.${id}` in LOCALES.en))).toEqual([])
  })

  it("has texts for all technique stages, exercises, focus cues, and feedback", function() {
    let keys = TECHNIQUE_STAGES.map(stage => `technique_stage.${stage}`)
      .concat(TECHNIQUE_EXERCISES.flatMap(({id}) => [
        `technique_exercise.${id}`,
        `technique_focus.${id}`,
      ]))
      .concat(TECHNIQUE_TIP_TYPES.map(type => `technique.tip.${type}`))
      .concat(["none", "fixed"].map(src => `technique.velocity_note.${src}`))
      .concat(["left", "right"].flatMap(hand => [
        `technique.hand.${hand}`,
        `technique.hand_noun.${hand}`,
      ]))
    expect(keys.filter(key => !(key in LOCALES.en))).toEqual([])
  })

  it("has texts for all midi library levels and sources", function() {
    let keys = [1, 2, 3, 4].map(n => `songs.level_short.${n}`)
      .concat(["online", "reading", "local"].map(src => `songs.source.${src}`))
    expect(keys.filter(key => !(key in LOCALES.en))).toEqual([])
  })

  it("fills in parameters", function() {
    expect(t("levels.level", { number: 3 }, "en")).toBe("Level 3")
    expect(t("levels.alternating_keys", { first: "G", second: "F" }, "de"))
      .toBe("Wechselt bei jedem Start zwischen G-Dur und F-Dur")
    expect(levelName(LEVELS[0])).toBe("Right hand, five notes")
  })

  it("picks the language", function() {
    expect(pickLanguage("en", ["de-DE"])).toBe("en")
    expect(pickLanguage(undefined, ["de-AT", "en"])).toBe("de")
    expect(pickLanguage(undefined, ["fr-FR", "de"])).toBe("de")
    expect(pickLanguage("nonsense", ["en-US", "de"])).toBe("en")
    expect(pickLanguage(undefined, ["fr"])).toBe("en")
    expect(pickLanguage(undefined)).toBe("en")
  })
})

describe("note labels", function() {
  it("doesn't change English names", function() {
    for (let note of ["C5", "Bb4", "F#6", "B", "Cb"]) {
      expect(noteLabel(note, "en")).toBe(note)
    }
  })

  it("has German names", function() {
    let examples = {
      "C": "C", "B": "H", "Bb": "B", "F#": "Fis", "C#": "Cis", "G#": "Gis",
      "E#": "Eis", "B#": "His", "A#": "Ais", "Eb": "Es", "Ab": "As", "Db": "Des",
      "Gb": "Ges", "Cb": "Ces", "Fb": "Fes",
    }

    for (let note in examples) {
      expect(noteLabel(note, "de")).toBe(examples[note])
    }
  })

  it("has German octaves", function() {
    let examples = {
      "C5": "c′", // middle C
      "B4": "h", "C4": "c", "B3": "H", "C3": "C", "A2": "A₁", "C1": "C₂",
      "C6": "c″", "C7": "c‴", "F#5": "fis′", "Bb5": "b′", "Eb6": "es″",
      "Cb6": "ces″",
    }

    for (let note in examples) {
      expect(noteLabel(note, "de")).withContext(note).toBe(examples[note])
    }
  })

  it("has a different German name for every key on the piano", function() {
    let names = [...Array(88)].map((_, i) => noteLabel(noteName(21 + i), "de"))
    expect(new Set(names).size).toBe(88)
  })

  it("names keys", function() {
    let names = KeySignature.allKeySignatures().map(key => majorKeyLabel(key, "de"))
    expect(names).toEqual([
      "C-Dur", "G-Dur", "D-Dur", "A-Dur", "E-Dur", "H-Dur", "Fis-Dur",
      "F-Dur", "B-Dur", "Es-Dur", "As-Dur", "Des-Dur", "Ges-Dur"
    ])

    expect(majorKeyLabel(new KeySignature(-2), "en")).toBe("Bb major")
    expect(keyLabel(new ChromaticKeySignature(), "de")).toBe("chromatisch")
  })

  it("names minor keys", function() {
    let names = KeySignature.allKeySignatures().map(key => minorKeyLabel(key, "de"))
    expect(names).toEqual([
      "a-Moll", "e-Moll", "h-Moll", "fis-Moll", "cis-Moll", "gis-Moll", "dis-Moll",
      "d-Moll", "g-Moll", "c-Moll", "f-Moll", "b-Moll", "es-Moll"
    ])

    expect(minorLabelOfKey(new KeySignature(-5), "de")).toBe("b")
    expect(minorLabelOfKey(new KeySignature(-5), "en")).toBe("Bb")
    expect(minorKeyLabel(new KeySignature(2), "en")).toBe("B minor")
  })

  it("names chords", function() {
    expect(chordLabel(new Chord("Bb", "7"), "de")).toBe("B7")
    expect(chordLabel(new Chord("B", "7"), "de")).toBe("H7")
    expect(chordLabel(new Chord("F#", "m7b5"), "de")).toBe("Fism7b5")
    expect(chordLabel(new Chord("Eb", "M"), "de")).toBe("Es")
    expect(chordLabel(new Chord("Bb", "7"), "en")).toBe("Bb7")
  })

  it("spells out triads", function() {
    let names = (root, language) =>
      new MajorScale(root).allChords(3).map(chord => chordName(chord, language))

    expect(names("C", "de")).toEqual([
      "C-Dur", "d-Moll", "e-Moll", "F-Dur", "G-Dur", "a-Moll", "H vermindert"
    ])
    expect(names("Gb", "de")).toEqual([
      "Ges-Dur", "as-Moll", "b-Moll", "Ces-Dur", "Des-Dur", "es-Moll", "F vermindert"
    ])
    expect(names("C", "en")).toEqual([
      "C major", "D minor", "E minor", "F major", "G major", "A minor", "B diminished"
    ])
  })
})
