import {
  extendOctaveFingering, majorScaleFingering, chromaticScaleFingering,
  arpeggioFingering
} from "st/fingering"

import {ScaleGenerator} from "st/generators"
import {MajorScale, ChromaticScale} from "st/music"

describe("fingering", function() {
  describe("scales", function() {
    it("extends one octave fingering with thumb crossings", function() {
      // C right hand, thumb on the inner tonic
      expect(extendOctaveFingering([1, 2, 3, 1, 2, 3, 4, 5], 2)).toEqual([
        1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5
      ])

      // C left hand
      expect(extendOctaveFingering([5, 4, 3, 2, 1, 3, 2, 1], 2)).toEqual([
        5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1
      ])

      // Bb right hand, 4 on every Bb
      expect(extendOctaveFingering([4, 1, 2, 3, 1, 2, 3, 4], 2)).toEqual([
        4, 1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4
      ])
    })

    it("fingers scales by tonic", function() {
      let notes = new MajorScale("F").getRange(5)
      expect(majorScaleFingering(notes, "right")).toEqual([1, 2, 3, 4, 1, 2, 3, 4])

      notes = new MajorScale("B").getRange(4)
      expect(majorScaleFingering(notes, "left")).toEqual([4, 3, 2, 1, 4, 3, 2, 1])
    })

    it("fingers chromatic scale", function() {
      let notes = new ChromaticScale("C").getRange(5)
      expect(chromaticScaleFingering(notes, "right")).toEqual([
        1, 3, 1, 3, 1, 2, 3, 1, 3, 1, 3, 1, 2
      ])
      expect(chromaticScaleFingering(notes, "left")).toEqual([
        1, 3, 1, 3, 2, 1, 3, 1, 3, 1, 3, 2, 1
      ])
    })
  })

  describe("arpeggios", function() {
    let f = (notes, hand) => arpeggioFingering(notes.split(" "), hand)

    it("fingers white key root positions", function() {
      expect(f("C5 E5 G5 C6", "right")).toEqual([1, 2, 3, 5])
      expect(f("C4 E4 G4 C5", "left")).toEqual([5, 4, 2, 1])
      expect(f("C5 E5 G5 C6 E6 G6 C7", "right")).toEqual([1, 2, 3, 1, 2, 3, 5])
      expect(f("C4 E4 G4 C5 E5 G5 C6", "left")).toEqual([5, 4, 2, 1, 4, 2, 1])
    })

    it("fingers white key inversions", function() {
      expect(f("E5 G5 C6 E6", "right")).toEqual([1, 2, 4, 5])
      expect(f("E4 G4 C5 E5", "left")).toEqual([5, 4, 2, 1])
      expect(f("G5 C6 E6 G6", "right")).toEqual([1, 2, 4, 5])
      expect(f("G4 C5 E5 G5", "left")).toEqual([5, 3, 2, 1])
    })

    it("keeps the thumb off black keys", function() {
      expect(f("Eb5 G5 Bb5 Eb6", "right")).toEqual([2, 1, 2, 4])
      expect(f("Eb4 G4 Bb4 Eb5", "left")).toEqual([2, 1, 4, 2])
      expect(f("Ab4 C5 Eb5 Ab5", "right")).toEqual([2, 1, 2, 4])
      expect(f("Db5 F5 Ab5 Db6", "left")).toEqual([2, 1, 4, 2])
      expect(f("Bb4 D5 F5 Bb5", "right")).toEqual([2, 1, 2, 4])
      expect(f("Bb3 D4 F4 Bb4", "left")).toEqual([3, 2, 1, 3])

      expect(f("Eb5 G5 Bb5 Eb6 G6 Bb6 Eb7", "right")).toEqual([2, 1, 2, 4, 1, 2, 4])
      expect(f("Bb3 D4 F4 Bb4 D5 F5 Bb5", "left")).toEqual([3, 2, 1, 3, 2, 1, 3])
    })

    it("fingers all black key chords from the bottom", function() {
      expect(f("Gb4 Bb4 Db5 Gb5", "right")).toEqual([1, 2, 3, 5])
      expect(f("Gb3 Bb3 Db4 Gb4", "left")).toEqual([5, 3, 2, 1])
    })

    // the root position fingerings from Alfred's Complete Book of Scales,
    // Chords, Arpeggios & Cadences
    it("fingers root positions like the scale books", function() {
      let expected = {
        right: {
          "1 2 3 5": ["C", "G", "D", "A", "E", "B", "F", "Gb"],
          "2 1 2 4": ["Bb", "Eb", "Ab", "Db"],
        },
        left: {
          "5 4 2 1": ["C", "G", "F"],
          "5 3 2 1": ["D", "A", "E", "B", "Gb"],
          "2 1 4 2": ["Eb", "Ab", "Db"],
          "3 2 1 3": ["Bb"],
        }
      }

      for (let hand in expected) {
        for (let fingers in expected[hand]) {
          for (let root of expected[hand][fingers]) {
            let g = new ScaleGenerator(new MajorScale(root), { arpeggio: true, hand })
            expect(`${root} ${hand} ${g.fingerings[0].slice(0, 4).join(" ")}`).toBe(`${root} ${hand} ${fingers}`)
          }
        }
      }
    })
  })

  describe("scale generator", function() {
    it("attaches fingering to each column", function() {
      let g = new ScaleGenerator(new MajorScale("C"), { hand: "both" })
      let column = g.nextNote()
      expect([...column]).toEqual(["C4", "C5"])
      expect(column.fingering).toEqual([
        { hand: "left", note: "C4", finger: 5 },
        { hand: "right", note: "C5", finger: 1 },
      ])
    })

    it("uses the same fingers coming back down", function() {
      let g = new ScaleGenerator(new MajorScale("C"))
      let fingers = [...Array(15)].map(() => g.nextNote().fingering[0].finger)
      expect(fingers).toEqual([1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1])
    })

    it("fingers arpeggio inversions", function() {
      let g = new ScaleGenerator(new MajorScale("C"), {
        arpeggio: true, inversion: 2, hand: "left"
      })
      let fingers = [...Array(4)].map(() => g.nextNote().fingering[0].finger)
      expect(fingers).toEqual([5, 3, 2, 1])
    })

    it("fingers every key and inversion without errors", function() {
      for (let root of ["C", "G", "D", "A", "E", "B", "F#", "F", "Bb", "Eb", "Ab", "Db", "Gb"]) {
        for (let hand of ["left", "right", "both"]) {
          for (let octaves of [1, 2, 3]) {
            new ScaleGenerator(new MajorScale(root), { hand, octaves })
            for (let inversion of [0, 1, 2]) {
              let g = new ScaleGenerator(new MajorScale(root), {
                hand, octaves, inversion, arpeggio: true
              })

              for (let fingers of g.fingerings) {
                for (let finger of fingers) {
                  expect(finger >= 1 && finger <= 5).toBe(true)
                }
              }
            }
          }
        }
      }

      new ScaleGenerator(new ChromaticScale("C"), { hand: "both", octaves: 2 })
    })
  })
})
