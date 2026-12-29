import {ShapeGenerator, Generator, ScaleGenerator} from "st/generators"
import {ChordGenerator, MultiKeyChordGenerator} from "st/chord_generators"

import {
  KeySignature, ChromaticKeySignature, ChromaticScale, Chord, MajorScale
} from "st/music"

describe("generators", function() {
  describe("shape generators", function() {
    it("gets inversions of triad", function() {
      let g = new ShapeGenerator()
      expect(g.inversions([0, 2, 4])).toEqual([
        [0, 2, 4],
        [0, 2, 5],
        [0, 3, 5],
      ])
    })


    it("gets inversions of triad out of order", function() {
      let g = new ShapeGenerator()
      expect(g.inversions([4, 0, 2])).toEqual([
        [0, 2, 4],
        [0, 2, 5],
        [0, 3, 5],
      ])
    })

    it("gets inversions of seven", function() {
      let g = new ShapeGenerator()
      expect(g.inversions([0, 2, 4, 6])).toEqual([
        [0, 2, 4, 6],
        [0, 2, 4, 5],
        [0, 2, 3, 5],
        [0, 1, 3, 5],
      ])
    })

  })

  describe("smoothing", function() {
    it("ranks notes using individual minimizer", function() {
      let g = new Generator()
      g.lastNotes = ["C3", "C6"]

      let k = 0
      let available = [
        ["A2", "D6"],
        ["D3", "D6"],
      ]

      let nextNote = () => available[(k++) % available.length]
      let res = g.sortedCandidatesIndividual(2, nextNote)
      expect(res).toEqual([
        [4, available[1]],
        [5, available[0]],
      ])
    })
  })
})


describe("chord generator", function() {
  it("gets all chords for scale", function() {
    let generator = new ChordGenerator(new KeySignature(0))
    let chords = generator.allChords()

    expect(chords).toEqual([
      new Chord("C", "M"),
      new Chord("D", "m"),
      new Chord("E", "m"),
      new Chord("F", "M"),
      new Chord("G", "M"),
      new Chord("A", "m"),
      new Chord("B", "dim"),
    ])
  })

  it("generates some chords without an error", function() {
    let generator = new ChordGenerator(new KeySignature(0))
    for (let i = 0; i < 10; i++) {
      let chord = generator.nextChord()
      expect(chord).toBeTruthy()
    }
  })

  describe("multi key chord generator", function() {
    it("should create generator", function() {
      let generator = new MultiKeyChordGenerator(new KeySignature(0))
      for (let i = 0; i < 10; i++) {
        let chord = generator.nextChord()
        expect(chord).toBeTruthy()
      }
    })
  })

  describe("scale generator", function() {
    let take = (g, n) => [...Array(n)].map(() => g.nextNote()[0])

    it("plays one octave of C major up and down from middle C", function() {
      let g = new ScaleGenerator(new MajorScale("C"))
      expect(take(g, 15)).toEqual([
        "C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6",
        "B5", "A5", "G5", "F5", "E5", "D5",
        "C5",
      ])
    })

    it("plays multiple octaves", function() {
      let g = new ScaleGenerator(new MajorScale("C"), { octaves: 2 })
      expect(g.sequences[0].length).toEqual(28)
      expect(g.sequences[0][0]).toEqual("C5")
      expect(g.sequences[0][14]).toEqual("C7")
    })

    it("starts on the tonic closest to middle C, spelled for the key", function() {
      expect(new ScaleGenerator(new MajorScale("G")).sequences[0].slice(0, 8)).toEqual([
        "G4", "A4", "B4", "C5", "D5", "E5", "F#5", "G5"
      ])

      expect(new ScaleGenerator(new MajorScale("F")).sequences[0].slice(0, 8)).toEqual([
        "F5", "G5", "A5", "Bb5", "C6", "D6", "E6", "F6"
      ])

      expect(new ScaleGenerator(new MajorScale(new KeySignature(-6))).sequences[0][0]).toEqual("Gb4")
    })

    it("plays the left hand an octave lower", function() {
      let g = new ScaleGenerator(new MajorScale("C"), { hand: "left" })
      expect(g.sequences.length).toEqual(1)
      expect(take(g, 3)).toEqual(["C4", "D4", "E4"])
    })

    it("plays both hands together an octave apart", function() {
      let g = new ScaleGenerator(new MajorScale("C"), { hand: "both" })
      expect([...g.nextNote()]).toEqual(["C4", "C5"])
      expect([...g.nextNote()]).toEqual(["D4", "D5"])

      let a = new ScaleGenerator(new MajorScale("C"), {
        hand: "both", arpeggio: true, inversion: 1
      })
      expect([...a.nextNote()]).toEqual(["E4", "E5"])
      expect([...a.nextNote()]).toEqual(["G4", "G5"])
    })

    it("shifts the start by octave offset", function() {
      let g = new ScaleGenerator(new MajorScale("C"), { startOctaveOffset: -1 })
      expect(g.sequences[0][0]).toEqual("C4")
    })

    it("plays arpeggios", function() {
      let g = new ScaleGenerator(new MajorScale("C"), { arpeggio: true })
      expect(g.sequences[0]).toEqual(["C5", "E5", "G5", "C6", "G5", "E5"])

      g = new ScaleGenerator(new MajorScale("D"), { arpeggio: true, octaves: 2 })
      expect(g.sequences[0].slice(0, 7)).toEqual(["D5", "F#5", "A5", "D6", "F#6", "A6", "D7"])
    })

    it("plays arpeggio inversions", function() {
      let first = new ScaleGenerator(new MajorScale("C"), { arpeggio: true, inversion: 1 })
      expect(first.sequences[0]).toEqual(["E5", "G5", "C6", "E6", "C6", "G5"])

      let second = new ScaleGenerator(new MajorScale("C"), { arpeggio: true, inversion: 2 })
      expect(second.sequences[0]).toEqual(["G5", "C6", "E6", "G6", "E6", "C6"])
    })

    it("ignores inversion for scales", function() {
      let g = new ScaleGenerator(new MajorScale("C"), { inversion: 2 })
      expect(g.sequences[0][0]).toEqual("C5")
    })
  })
})
