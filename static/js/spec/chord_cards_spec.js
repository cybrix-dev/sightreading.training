import {
  CHORD_LEVELS, ChordCardDeck, allChords, chordLevelSettings, chordRoots, findChordLevel,
  levelUpCount, loadChordCardSettings, saveChordCardSettings
} from "st/chord_cards"
import {MajorScale} from "st/music"

describe("chord cards", function() {
  let keys = settings => Object.keys(settings.keySignatures).map(Number).sort((a, b) => a - b)

  it("starts with C major without inversions", function() {
    let settings = chordLevelSettings(CHORD_LEVELS[0])
    expect(keys(settings)).toEqual([0])
    expect(settings.inversions).toBe(false)
  })

  it("adds a single new thing with every level", function() {
    let mostAccidentals = { true: undefined, false: undefined }

    for (let {stage, inversions} of CHORD_LEVELS) {
      let known = mostAccidentals[inversions]
      // starts in C, then there's one more sharp or flat
      expect(stage).toBe(known == null ? 0 : known + 1)
      mostAccidentals[inversions] = stage
    }

    // always without inversions first
    expect(CHORD_LEVELS.map(({stage, inversions}) => `${stage}${inversions ? "i" : ""}`).join(" "))
      .toBe("0 0i 1 1i 2 2i 3 3i 4 4i 5 5i 6 6i")

    // all keys at the end
    expect(keys(chordLevelSettings(CHORD_LEVELS[CHORD_LEVELS.length - 1])).length).toBe(13)
  })

  it("recognizes the levels", function() {
    CHORD_LEVELS.forEach((level, idx) => {
      expect(findChordLevel(chordLevelSettings(level))).toBe(idx)
    })

    // however the settings came about
    expect(findChordLevel({ keySignatures: { "0": true, "1": false } })).toBe(0)
    expect(findChordLevel({ keySignatures: { "1": true, "0": true, "-1": true }, inversions: true })).toBe(3)

    expect(findChordLevel({ keySignatures: { "1": true } })).toBe(-1)
    expect(findChordLevel({ keySignatures: {} })).toBe(-1)
  })

  describe("roots", function() {
    let names = (level, isBlack) => chordRoots(chordLevelSettings(CHORD_LEVELS[level - 1]))
      .filter(root => root.isBlack == isBlack).map(root => root.root).join(" ")

    it("only has the roots of the level", function() {
      expect(names(1, false)).toBe("C D E F G A B")
      expect(names(1, true)).toBe("")

      expect(names(3, false)).toBe("C D E F G A B")
      expect(names(3, true)).toBe("F# Bb")

      expect(names(5, true)).toBe("C# Eb F# Bb")
    })

    it("has both names of a key when they are needed", function() {
      expect(names(14, true)).toBe("C# Db D# Eb F# Gb G# Ab A# Bb")
      expect(names(14, false)).toBe("C D E F E# G A B Cb")
    })

    it("knows where the keys are on the piano", function() {
      let places = chordRoots(chordLevelSettings(CHORD_LEVELS[13]))
        .map(({root, isBlack, position}) => [root, isBlack, position])

      expect(places).toEqual([
        ["C", false, 0], ["C#", true, 0], ["Db", true, 0],
        ["D", false, 1], ["D#", true, 1], ["Eb", true, 1],
        ["E", false, 2],
        ["F", false, 3], ["E#", false, 3], ["F#", true, 3], ["Gb", true, 3],
        ["G", false, 4], ["G#", true, 4], ["Ab", true, 4],
        ["A", false, 5], ["A#", true, 5], ["Bb", true, 5],
        ["B", false, 6], ["Cb", false, 6],
      ])
    })

  })

  it("needs every chord twice for the next level", function() {
    expect(allChords(chordLevelSettings(CHORD_LEVELS[0])).map(({chord}) => chord.toString()))
      .toEqual(["C", "Dm", "Em", "F", "G", "Am", "Bdim"])

    expect(CHORD_LEVELS.map(level => levelUpCount(chordLevelSettings(level)))).toEqual([
      14, 14, 26, 26, 38, 38, 50, 50, 62, 62, 74, 74, 86, 86
    ])
  })

  describe("deck", function() {
    let each = fn => CHORD_LEVELS.forEach((level, idx) =>
      fn(chordLevelSettings(level), `level ${idx + 1}`)
    )

    let draw = (deck, count) => [...Array(count)].map(() => deck.next())

    it("shows every chord twice until the next level", function() {
      each((settings, context) => {
        let deck = new ChordCardDeck(settings)

        for (let i = 0; i < 3; i++) {
          let cards = draw(deck, levelUpCount(settings)).map(({chord}) => chord.toString())
          for (let {chord} of allChords(settings)) {
            expect(cards.filter(name => name == chord.toString()).length)
              .withContext(`${context} ${chord}`).toBe(2)
          }
        }
      })
    })

    it("never shows a chord twice in a row", function() {
      each((settings, context) => {
        let names = draw(new ChordCardDeck(settings), 300).map(({chord}) => chord.toString())
        expect(names.some((name, i) => name == names[i - 1])).withContext(context).toBe(false)
      })
    })

    it("shows chords in keys that have them and can be answered", function() {
      each((settings, context) => {
        let roots = chordRoots(settings).map(({root}) => root)

        for (let {chord, keySignature} of draw(new ChordCardDeck(settings), 200)) {
          let chords = new MajorScale(keySignature).allChords(3).map(c => c.toString())
          expect(settings.keySignatures[keySignature.count]).withContext(context).toBe(true)
          expect(chords).withContext(context).toContain(chord.toString())
          expect(roots).withContext(context).toContain(chord.root)
        }
      })
    })

    it("goes through all inversions of a chord", function() {
      each((settings, context) => {
        let count = allChords(settings).length
        let cards = draw(new ChordCardDeck(settings), count * 3)

        for (let {chord} of allChords(settings)) {
          let inversions = cards.filter(card => card.chord.toString() == chord.toString())
            .map(card => card.inversion).sort()
          expect(inversions).withContext(`${context} ${chord}`)
            .toEqual(settings.inversions ? [0, 1, 2] : [0, 0, 0])
        }
      })
    })

    it("has no cards without a key", function() {
      expect(new ChordCardDeck({ keySignatures: {} }).next()).toBe(undefined)
    })
  })

  describe("settings", function() {
    let originalWindow, items

    beforeEach(function() {
      items = {}
      originalWindow = globalThis.window
      globalThis.window = {
        localStorage: {
          getItem: name => name in items ? items[name] : null,
          setItem: (name, value) => { items[name] = `${value}` },
          removeItem: name => { delete items[name] },
        }
      }
    })

    afterEach(function() {
      globalThis.window = originalWindow
    })

    it("remembers the settings", function() {
      expect(findChordLevel(loadChordCardSettings())).toBe(0)

      saveChordCardSettings(chordLevelSettings(CHORD_LEVELS[5]))
      expect(findChordLevel(loadChordCardSettings())).toBe(5)

      saveChordCardSettings({ keySignatures: { "4": true, "0": false }, inversions: true })
      expect(loadChordCardSettings()).toEqual({ keySignatures: { "4": true }, inversions: true })
    })

    it("starts with the first level when there's nothing to ask for", function() {
      saveChordCardSettings({ keySignatures: { "0": false }, inversions: true })
      expect(findChordLevel(loadChordCardSettings())).toBe(0)

      for (let saved of ["nonsense", "null", "5", '{"keys": 3}', '{"keys": [20]}']) {
        items["flash_cards:chords"] = saved
        expect(findChordLevel(loadChordCardSettings())).withContext(saved).toBe(0)
      }
    })
  })
})
