import {layoutLine, countLine} from "st/rhythm_layout"
import {RHYTHM_LEVELS, RHYTHM_NOTE_LEVELS, BEAT, parseLine, withNotes, randomLine} from "st/rhythms"

describe("rhythm layout", function() {
  const WIDTH = 860

  let round = number => Math.round(number * 1000) / 1000
  let level = id => RHYTHM_LEVELS.find(level => level.id == id)

  describe("counting", function() {
    // what isn't played is in parentheses
    let count = (beats, text) => countLine(parseLine(beats, text))
      .map(({number, syllable, played}) => played ? `${number || syllable}` : `(${number || syllable})`)
      .join(" ")

    it("has a number for every beat", function() {
      expect(count(4, "4 4 4 4 | 2 2 | 1")).toBe("1 2 3 4 1 (2) 3 (4) 1 (2) (3) (4)")
      expect(count(3, "2. | 2 4 | 4 4r 4")).toBe("1 (2) (3) 1 (2) 3 1 (2) 3")
    })

    it("divides the beats with shorter notes", function() {
      expect(count(4, "8 8 4 8 8r 8r 8")).toBe("1 and 2 3 (and) (4) and")
      expect(count(3, "16 16 16 16 8 16 16 16 16 8")).toBe("1 e and a 2 (e) and a 3 e and (a)")
      expect(count(3, "8. 16 4 4")).toBe("1 (e) (and) a 2 3")
    })

    it("divides all beats of a note that ends between them", function() {
      expect(count(4, "4. 8 2")).toBe("1 (and) (2) and 3 (4)")
      expect(count(4, "8 4 8 2")).toBe("1 and (2) and 3 (4)")
    })

    it("has its own syllables for triplets", function() {
      expect(count(3, "4 8t 8t 8t 8 8")).toBe("1 triplet_1 triplet_2 triplet_3 3 and")
    })

    it("knows when the parts are", function() {
      expect(countLine(parseLine(3, "8 8 16 16 16 16 8t 8t 8t")).map(({ticks}) => ticks))
        .toEqual([0, 6, 12, 15, 18, 21, 24, 28, 32])
    })
  })

  describe("beams", function() {
    // the note of every beam where it starts and ends, or how long it is if it's in between
    let beams = (beats, text) => {
      let {beams, symbols} = layoutLine(parseLine(beats, text), WIDTH)
      let find = x => symbols.findIndex(symbol => symbol.x == x)

      return beams.map(({level, from, to}) => {
        let ends = [find(from), find(to)]
        return `${level}: ${ends.map(idx => idx == -1 ? "..." : idx).join("-")}`
      })
    }

    let single = (beats, text) => layoutLine(parseLine(beats, text), WIDTH).symbols
      .map(({isBeamed, value}, idx) => value >= 8 && !isBeamed ? idx : null).filter(idx => idx != null)

    it("connect the notes of a beat", function() {
      expect(beams(4, "8 8 8 8 4 8 8")).toEqual(["0: 0-1", "0: 2-3", "0: 5-6"])
      expect(beams(3, "16 16 16 16 4 4")).toEqual(["0: 0-3", "1: 0-3"])
      expect(beams(3, "8t 8t 8t 2")).toEqual(["0: 0-2"])
    })

    it("have a second one for sixteenth notes", function() {
      expect(beams(3, "8 16 16 16 16 8 4")).toEqual(["0: 0-2", "1: 1-2", "0: 3-5", "1: 3-4"])
    })

    it("point to the note before a single sixteenth note", function() {
      expect(beams(3, "8. 16 2")).toEqual(["0: 0-1", "1: ...-1"])
    })

    it("aren't used across beats or rests", function() {
      expect(beams(4, "8 4 8 4. 8")).toEqual([])
      expect(single(4, "8 4 8 4. 8")).toEqual([0, 2, 4])
      expect(beams(3, "8r 8 8 8r 4")).toEqual([])
      expect(single(3, "8 8 2")).toEqual([])
    })
  })

  describe("positions", function() {
    let eachLine = fn => {
      for (let level of RHYTHM_LEVELS) {
        for (let [width, zoom] of [[2200, 1.25], [1400, 1.2], [1100], [WIDTH], [460], [360]]) {
          for (let i = 0; i < 5; i++) {
            let line = randomLine(level)
            fn(line, layoutLine(line, width, zoom), `${width}px ${line.beats}/4 ${line.text}`)
          }
        }
      }
    }

    it("match the time inside of a measure", function() {
      let {symbols} = layoutLine(parseLine(4, "2 4 8 8 | 8. 16 4 2"), WIDTH)
      let distances = symbols.slice(1).map(({x}, idx) => x - symbols[idx].x)
      let beat = distances[1]

      expect(distances.slice(0, 3).map(d => round(d / beat))).toEqual([2, 1, 0.5])
      expect(distances.slice(4).map(d => round(d / beat))).toEqual([0.75, 0.25, 1])
      // the barline is in between
      expect(distances[3]).toBeGreaterThan(beat * 0.5)
    })

    it("have larger notes in wide layouts, and everything on one row", function() {
      for (let text of ["4 4 4 4 | 2 2 | 4 4 2 | 1", "8 8 4 2 | 8 8 8 8 2 | 1 | 1"]) {
        let line = parseLine(4, text)
        let normal = layoutLine(line, 2200)
        let larger = layoutLine(line, 2200, 1.25)

        expect(round(larger.unit / normal.unit)).toBe(1.25)
        expect([larger.rowCount, layoutLine(line, 1400, 1.2).rowCount]).toEqual([1, 1])
      }
    })

    it("put a whole rest in the middle of the measure", function() {
      let {symbols, barlines} = layoutLine(parseLine(4, "1 | 1r | 1 | 1"), WIDTH)
      expect(round(symbols[1].x)).toBe(round((barlines[0].x + barlines[1].x) / 2))
    })

    it("compute proportional duration bar widths for notes and 0 for rests", function() {
      let {symbols} = layoutLine(parseLine(4, "2 4 4r | 1"), WIDTH)
      let [half, quarter, rest, whole] = symbols
      expect(rest.barWidth).toBe(0)
      expect(quarter.barWidth).toBeGreaterThan(0.6)
      expect(half.barWidth).toBeGreaterThan(quarter.barWidth)
      expect(whole.barWidth).toBeGreaterThan(half.barWidth)
    })

    it("fit into the width, with enough space between the notes", function() {
      eachLine((line, layout, context) => {
        let positions = [...layout.symbols, ...layout.barlines, ...layout.counts].map(({x}) => x)
        expect(Math.min(...positions)).withContext(context).toBeGreaterThan(0)
        expect(Math.max(...positions)).withContext(context).toBeLessThan(layout.width)

        let distances = layout.symbols.slice(1)
          .map((symbol, idx) => ({ from: layout.symbols[idx], to: symbol }))
          .filter(({from, to}) => from.row == to.row)
          .map(({from, to}) => to.x - from.x)
        expect(Math.min(...distances)).withContext(context).toBeGreaterThan(1.4)
      })
    })

    it("have fewer rows when there's more space", function() {
      let rows = (id, width) => layoutLine(randomLine(level(id)), width).rowCount

      expect(["whole-rests", "eighth-rests", "triplets"].map(id => rows(id, WIDTH))).toEqual([1, 2, 2])
      expect(["whole-rests", "eighth-rests", "triplets"].map(id => rows(id, 360))).toEqual([2, 2, 4])
    })

    it("are the same size for all lines of a level", function() {
      for (let level of RHYTHM_LEVELS) {
        let sizes = Array.from({ length: 30 }, () => {
          let {unit, rowCount} = layoutLine(randomLine(level), WIDTH)
          return `${unit} ${rowCount}`
        })
        expect(new Set(sizes).size).withContext(level.id).toBe(1)
      }
    })

    it("reach every note in time", function() {
      eachLine((line, layout, context) => {
        // whole rests are in the middle of the measure
        let symbols = layout.symbols.filter(({rest, value}) => !(rest && value == 1))

        expect(symbols.map(({start}) => {
          let {row, x} = layout.positionAt(start)
          return [row, round(x)]
        })).withContext(context).toEqual(symbols.map(({row, x}) => [row, round(x)]))
      })
    })

    it("only move forward", function() {
      eachLine((line, layout, context) => {
        let previous = layout.positionAt(0 - BEAT)
        let mistakes = []

        for (let ticks = 1 - BEAT; ticks <= line.length; ticks++) {
          let position = layout.positionAt(ticks)
          let distance = position.x - previous.x

          // it doesn't jump, a tick is never more than a small part of a beat
          if (position.row == previous.row ?
            distance <= 0 || distance > 1.6 : position.row != previous.row + 1
          ) {
            mistakes.push(ticks)
          }

          previous = position
        }

        expect(mistakes).withContext(context).toEqual([])

        let end = layout.barlines[layout.barlines.length - 1]
        expect(previous).withContext(context).toEqual({ row: end.row, x: end.x })
      })
    })
  })

  describe("with notes", function() {
    it("places notes on the right lines and spaces, with stems up or down", function() {
      let treble = layoutLine(
        withNotes(parseLine(4, "4 4 4 4 | 4 2."), ["C5", "D5", "E5", "F5", "G5", "C5"], "right"),
        WIDTH
      )
      expect(treble.symbols.map(({y}) => y)).toEqual([3, 2.5, 2, 1.5, 1, 3])
      expect(treble.symbols.map(({stemDir}) => stemDir)).toEqual([-1, -1, -1, -1, -1, -1])

      let bass = layoutLine(
        withNotes(parseLine(4, "4 4 4 4 | 4 2."), ["C4", "D4", "E4", "F4", "G4", "C4"], "left"),
        WIDTH
      )
      expect(bass.symbols.map(({y}) => y)).toEqual([0.5, 0, -0.5, -1, -1.5, 0.5])
      // D4 is on the middle line, so D4 and higher have stems going down
      expect(bass.symbols.map(({stemDir}) => stemDir)).toEqual([-1, 1, 1, 1, 1, -1])
    })

    it("points beams up or down by the group as a whole", function() {
      let line = withNotes(parseLine(4, "8 8 8 8 2"), ["C4", "D4", "E4", "G4", "F4"], "left")
      let {symbols, beams} = layoutLine(line, WIDTH)

      // C4 + D4 are below or on the middle line -> up; E4 + G4 are above -> down
      expect(beams.map(({stemDir}) => stemDir)).toEqual([-1, 1])
      expect(symbols[0].stemDir).toBe(-1)
      expect(symbols[1].stemDir).toBe(-1)
      expect(symbols[0].stemEnd).toBe(symbols[1].stemEnd)
      expect(symbols[2].stemDir).toBe(1)
      expect(symbols[3].stemDir).toBe(1)
      expect(symbols[2].stemEnd).toBe(symbols[3].stemEnd)
    })

    it("fits all note levels into the width with enough room between notes", function() {
      for (let noteLevel of RHYTHM_NOTE_LEVELS) {
        for (let [width, zoom] of [[2200, 1.25], [1400, 1.2], [1100], [WIDTH], [460], [360]]) {
          let line = randomLine(noteLevel)
          let layout = layoutLine(line, width, zoom)
          let context = `${noteLevel.id} ${width}px`
          let positions = [...layout.symbols, ...layout.barlines, ...layout.counts].map(({x}) => x)

          expect(Math.min(...positions)).withContext(context).toBeGreaterThan(0)
          expect(Math.max(...positions)).withContext(context).toBeLessThan(layout.width)

          let distances = layout.symbols.slice(1)
            .map((symbol, idx) => ({ from: layout.symbols[idx], to: symbol }))
            .filter(({from, to}) => from.row == to.row)
            .map(({from, to}) => to.x - from.x)
          expect(Math.min(...distances)).withContext(context).toBeGreaterThan(1.4)
        }
      }
    })
  })
})
