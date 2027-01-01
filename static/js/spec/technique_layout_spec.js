import {layoutTechniqueLine, GRAND_STAFF_OFFSET} from "st/technique_layout"
import {TECHNIQUE_EXERCISES} from "st/technique"
import {BEAT} from "st/rhythms"

describe("technique layout", function() {
  const WIDTH = 860
  let round = n => Math.round(n * 1000) / 1000

  it("places single-hand treble and bass notes on the right staff lines", function() {
    let rh = layoutTechniqueLine(TECHNIQUE_EXERCISES[0], WIDTH)
    expect(rh.isGrand).toBe(false)
    expect(rh.staves.length).toBe(1)
    expect(rh.symbols.slice(0, 5).map(s => s.y)).toEqual([3, 2.5, 2, 1.5, 1])

    let lh = layoutTechniqueLine(TECHNIQUE_EXERCISES[1], WIDTH)
    expect(lh.isGrand).toBe(false)
    expect(lh.symbols.slice(0, 5).map(s => s.y)).toEqual([0.5, 0, -0.5, -1, -1.5])
  })

  it("aligns simultaneous right- and left-hand notes on a grand staff", function() {
    let ex = TECHNIQUE_EXERCISES.find(item => item.id == "hanon-1")
    let layout = layoutTechniqueLine(ex, WIDTH)

    expect(layout.isGrand).toBe(true)
    expect(layout.staves.map(s => s.clef)).toEqual(["treble", "bass"])
    expect(layout.staves[1].centerY).toBe(GRAND_STAFF_OFFSET)
    expect(layout.staffLeft).toBeGreaterThan(0)

    let rh = layout.symbols.filter(s => s.hand == "right")
    let lh = layout.symbols.filter(s => s.hand == "left")
    expect(rh.length).toBe(lh.length)

    for (let i = 0; i < rh.length; i++) {
      expect(rh[i].row).toBe(lh[i].row)
      expect(round(rh[i].x)).toBe(round(lh[i].x))
      // treble notes sit cleanly above bass notes with room between staves
      expect(lh[i].y - rh[i].y).toBeGreaterThan(2)
    }
  })

  it("beams eighth notes separately per hand in half-measure groups", function() {
    let hanon1 = TECHNIQUE_EXERCISES.find(item => item.id == "hanon-1")
    let layout = layoutTechniqueLine(hanon1, WIDTH)

    let rhBeams = layout.beams.filter(b => b.hand == "right")
    let lhBeams = layout.beams.filter(b => b.hand == "left")
    // Measures 1-3 have two 4-eighth beams each, Measure 4 has one 4-eighth beam = 7 per hand
    expect(rhBeams.length).toBe(7)
    expect(lhBeams.length).toBe(7)
  })

  it("fits every exercise cleanly into desktop and mobile widths", function() {
    for (let ex of TECHNIQUE_EXERCISES) {
      for (let [width, zoom] of [[2200, 1.25], [1400, 1.2], [1100], [WIDTH], [460], [360]]) {
        let layout = layoutTechniqueLine(ex, width, zoom)
        let context = `${ex.id} ${width}px`
        let xs = [...layout.symbols, ...layout.barlines].map(item => item.x)

        expect(Math.min(...xs)).withContext(context).toBeGreaterThan(layout.staffLeft)
        expect(Math.max(...xs)).withContext(context).toBeLessThan(layout.width)

        for (let hand of ["right", "left"]) {
          let voice = layout.symbols.filter(s => s.hand == hand)
          let distances = voice.slice(1)
            .map((symbol, idx) => ({ from: voice[idx], to: symbol }))
            .filter(({from, to}) => from.row == to.row)
            .map(({from, to}) => to.x - from.x)

          if (distances.length) {
            expect(Math.min(...distances)).withContext(`${context} ${hand}`).toBeGreaterThan(1.35)
          }
        }
      }
    }
  })

  it("only has larger notes in wide layouts, and everything on one row", function() {
    for (let ex of TECHNIQUE_EXERCISES) {
      let normal = layoutTechniqueLine(ex, 2200)
      let larger = layoutTechniqueLine(ex, 2200, 1.25)

      expect(round(larger.unit / normal.unit)).withContext(ex.id).toBe(1.25)
      expect(larger.rowCount).withContext(ex.id).toBe(1)
      expect(layoutTechniqueLine(ex, 1400, 1.2).rowCount).withContext(ex.id).toBe(1)
    }
  })

  it("reaches every note in time and moves the playhead strictly forward", function() {
    for (let ex of TECHNIQUE_EXERCISES) {
      let layout = layoutTechniqueLine(ex, WIDTH)

      for (let symbol of layout.symbols) {
        let pos = layout.positionAt(symbol.start)
        expect([pos.row, round(pos.x)]).withContext(ex.id).toEqual([symbol.row, round(symbol.x)])
      }

      let previous = layout.positionAt(0 - BEAT)
      for (let ticks = 1 - BEAT; ticks <= ex.length; ticks++) {
        let pos = layout.positionAt(ticks)
        let dist = pos.x - previous.x
        let valid = pos.row == previous.row ?
          dist > 0 && dist <= 1.8 :
          pos.row == previous.row + 1
        expect(valid).withContext(`${ex.id} tick ${ticks}`).toBe(true)
        previous = pos
      }

      let end = layout.barlines[layout.barlines.length - 1]
      expect(previous).withContext(ex.id).toEqual({ row: end.row, x: end.x })
    }
  })
})
