import {
  extendOctaveFingering, majorScaleFingering, chromaticScaleFingering,
  arpeggioFingering, triadFingering, columnFingering, needsHands, fingerPlace
} from "st/fingering"

import {ScaleGenerator, PositionGenerator, SevenOpenNotes, ProgressionGenerator} from "st/generators"
import {LEVELS, startLevel, resolveSetup, generateNotes} from "st/levels"
import {MajorScale, ChromaticScale, parseNote} from "st/music"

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

  describe("hands", function() {
    let notesOf = (column, hand) => column.fingering
      .filter(f => f.hand == hand).map(f => parseNote(f.note)).sort((a, b) => a - b)

    // every column of a level in all of its keys
    let columnsOf = level => level.keys.flatMap(key =>
      [...generateNotes(resolveSetup({...startLevel(level), key}), 200)]
    )

    it("knows a hand that can play the notes in every level", function() {
      for (let level of LEVELS) {
        for (let column of columnsOf(level)) {
          let context = `${level.id}: ${column}`
          let left = notesOf(column, "left"), right = notesOf(column, "right")

          // every note once
          expect([...left, ...right].sort((a, b) => a - b)).withContext(context)
            .toEqual([].concat(column).map(parseNote).sort((a, b) => a - b))

          // at most an octave for each hand, and they don't cross
          for (let hand of [left, right]) {
            expect(hand.length ? hand[hand.length - 1] - hand[0] : 0).withContext(context).toBeLessThanOrEqual(12)
          }
          if (left.length && right.length) {
            expect(left[left.length - 1]).withContext(context).toBeLessThan(right[0])
          }
        }
      }
    })

    it("only uses the hand of the level when there's a single staff", function() {
      let hands = { treble: "right", bass: "left" }

      for (let level of LEVELS.filter(l => l.staff in hands)) {
        for (let column of columnsOf(level)) {
          expect(column.fingering.every(f => f.hand == hands[level.staff])).withContext(level.id).toBe(true)
        }
      }
    })

    it("has a fixed finger for every key in the levels with five notes", function() {
      let fingers = {
        "right-hand-five-notes": { C: 1, D: 2, E: 3, F: 4, G: 5 },
        "left-hand-five-notes": { C: 5, D: 4, E: 3, F: 2, G: 1 },
      }

      let levels = LEVELS.filter(level => level.exercise in fingers)
      expect(levels.length).toBe(4)

      for (let level of levels) {
        for (let column of columnsOf(level)) {
          let [{note, finger}] = column.fingering
          expect(finger).withContext(`${level.id} ${note}`).toBe(fingers[level.exercise][note[0]])
        }
      }
    })

    it("knows the fingers for triads in every inversion", function() {
      expect([0, 1, 2].map(i => triadFingering(i, "right").join(""))).toEqual(["135", "125", "135"])
      expect([0, 1, 2].map(i => triadFingering(i, "left").join(""))).toEqual(["531", "531", "521"])

      let levels = LEVELS.filter(level => /triads/.test(level.exercise))
      expect(levels.length).toBe(4)

      for (let level of levels) {
        let seen = new Set()

        for (let column of columnsOf(level)) {
          let sorted = [...column.fingering].sort((a, b) => parseNote(a.note) - parseNote(b.note))
          let letters = sorted.map(f => "CDEFGAB".indexOf(f.note[0]))
          // steps between the notes, the fourth is where the inversions differ
          let steps = [(letters[1] - letters[0] + 7) % 7, (letters[2] - letters[1] + 7) % 7].join("")
          let inversion = ["22", "23", "32"].indexOf(steps)
          seen.add(inversion)

          expect(sorted.map(f => f.finger)).withContext(`${level.id} ${column}`)
            .toEqual(triadFingering(inversion, sorted[0].hand))
        }

        expect([...seen].sort()).withContext(level.id).toEqual([0, 1, 2])
      }
    })

    it("has no fingers for notes that can be anywhere", function() {
      let level = LEVELS.find(l => l.id == "wider-range-0")
      expect(columnsOf(level).some(column => column.fingering.some(f => f.finger))).toBe(false)
    })

    it("starts positions with the thumb of the right or the little finger of the left hand", function() {
      let notes = new MajorScale("C").getLooseRange("C3", "E5")

      for (let [staffHand, first] of [["right", 1], ["left", 5]]) {
        let g = new PositionGenerator(notes, { staffHand })

        for (let i = 0; i < 20; i++) {
          let columns = [...Array(5)].map(() => g.nextNote())
          expect(columns.map(c => c.annotation)).toEqual([`${first}`, undefined, undefined, undefined, undefined])

          // neighbors, every finger once, in the direction of the hand
          let fingering = columns.map(c => c.fingering[0]).sort((a, b) => parseNote(a.note) - parseNote(b.note))
          expect(fingering.map(f => f.finger)).toEqual(staffHand == "right" ? [1, 2, 3, 4, 5] : [5, 4, 3, 2, 1])
          expect(fingering[0].note).toBe(columns[0][0])
        }
      }
    })

    it("splits wide chords between the hands", function() {
      let g = new SevenOpenNotes(new MajorScale("C").getLooseRange("C3", "C7"), {})
      for (let i = 0; i < 50; i++) {
        let column = g.nextNote()
        expect([notesOf(column, "left").length, notesOf(column, "right").length]).toEqual([2, 2])
      }
    })

    it("plays the chords of progressions with one hand", function() {
      let g = new ProgressionGenerator(new MajorScale("C"), ["C3", "C7"], [[1, "M7"], [4, "M"]], {})
      for (let i = 0; i < 50; i++) {
        let column = g.nextNote()
        let average = column.map(parseNote).reduce((a, b) => a + b) / column.length
        expect(new Set(column.fingering.map(f => f.hand))).toEqual(new Set([average < 60 ? "left" : "right"]))
      }
    })

    it("falls back to the hand of the staff", function() {
      expect(columnFingering(["C5"], "left")).toEqual([{ note: "C5", hand: "left" }])
      expect(columnFingering("E6", "right")).toEqual([{ note: "E6", hand: "right" }])

      // for both hands it's middle C
      expect(columnFingering(["B4", "C5"], null)).toEqual([
        { note: "B4", hand: "left" }, { note: "C5", hand: "right" }
      ])
    })

    it("points out the hands when they change", function() {
      let columns = [["C5"], ["E5"], ["C4"], ["C4", "C5"], ["D4", "D5"], ["D5"]]
      expect(columns.map((_, i) => needsHands(columns, i, null))).toEqual([true, false, true, true, false, true])
      expect(columns.map((_, i) => needsHands(columns, i, "right"))).toEqual([true, false, false, false, false, false])
    })

    it("points out a hand on the staff of the other one", function() {
      let column = (left, right) => Object.assign([...left, ...right], {
        fingering: [...left.map(note => ({ note, hand: "left" })), ...right.map(note => ({ note, hand: "right" }))]
      })

      let columns = [
        column(["C4"], ["C5"]),
        column(["D4"], ["D5"]),
        // the left hand is above middle C, the right hand below
        column(["C5", "E5"], ["C6"]),
        column(["C4"], ["A4", "E5"]),
        column(["B4"], ["C5"]),
      ]
      expect(columns.map((_, i) => needsHands(columns, i, null))).toEqual([true, false, true, true, false])
    })

    it("puts fingers above the right and below the left hand, and beside chords", function() {
      let right = { note: "C5", hand: "right", finger: 1 }
      let left = { note: "C4", hand: "left", finger: 5 }

      expect(fingerPlace([right], "right")).toBe("above")
      expect(fingerPlace([left], "left")).toBe("below")

      // one note for each hand isn't a chord
      expect(fingerPlace([left, right], "right")).toBe("above")
      expect(fingerPlace([left, right], "left")).toBe("below")

      let chord = [left, right, { note: "E5", hand: "right", finger: 3 }]
      expect(fingerPlace(chord, "right")).toBe("beside")
      expect(fingerPlace(chord, "left")).toBe("below")
    })

    it("knows all the notes of the positions up front", function() {
      let g = new PositionGenerator(new MajorScale("C").getLooseRange("A4", "C7"), { staffHand: "right" })
      let label = column => column.fingering.map(f => `${f.note} ${f.hand} ${f.finger}`).join()
      let all = new Set(g.allColumns().map(label))

      for (let i = 0; i < 200; i++) {
        let column = g.nextNote()
        expect(all.has(label(column))).withContext(label(column)).toBe(true)
      }
    })
  })
})
