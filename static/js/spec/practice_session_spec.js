import {
  SESSION_MINUTES, KINDS, KIND_PATHS, weaknessOf, loadWeaknesses, planBlocks, createSession,
  currentBlock, remainingTime, addTime, nextBlock, formatTime, loadSessionMinutes, saveSessionMinutes
} from "st/practice_session"

const UNKNOWN = { technique: null, notes: null, rhythm: null, keys: null }

describe("practice session", function() {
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
    spyOn(console, "warn")
  })

  afterEach(function() {
    globalThis.window = originalWindow
  })

  describe("plan", function() {
    let sum = blocks => blocks.reduce((sum, {minutes}) => sum + minutes, 0)

    it("always has everything, and takes as long as it should", function() {
      let extremes = [
        UNKNOWN,
        { technique: 0, notes: 0, rhythm: 0, keys: 0 },
        { technique: 1, notes: 1, rhythm: 1, keys: 1 },
        { technique: 0, notes: 1, rhythm: 0, keys: 0 },
        { technique: 0.3, notes: 0.11, rhythm: null, keys: 0.77 },
      ]

      for (let minutes of SESSION_MINUTES) {
        for (let weaknesses of extremes) {
          let blocks = planBlocks(minutes, weaknesses)
          expect(blocks.map(({kind}) => kind).sort()).toEqual([...KINDS].sort())
          expect(sum(blocks)).toBe(minutes)
          expect(blocks.every(({minutes}) => minutes >= 2 && Number.isInteger(minutes))).toBe(true)
          expect(blocks[0].kind).toBe("technique")
        }
      }
    })

    it("is about the same for everything without any results", function() {
      for (let minutes of SESSION_MINUTES) {
        let blocks = planBlocks(minutes, UNKNOWN)
        let times = blocks.map(({minutes}) => minutes)
        expect(Math.max(...times) - Math.min(...times)).toBeLessThan(2)
        expect(blocks.some(({isWeakest}) => isWeakest)).toBe(false)
      }
    })

    it("has more of what's difficult, and has it earlier", function() {
      let blocks = planBlocks(20, { technique: 0.05, notes: 0.05, rhythm: 0.1, keys: 0.6 })
      expect(blocks.map(({kind}) => kind)).toEqual(["technique", "keys", "rhythm", "notes"])
      expect(blocks.map(({isWeakest}) => isWeakest)).toEqual([false, true, false, false])
      expect(blocks[1].minutes).toBeGreaterThan(blocks[2].minutes + 1)
    })
  })

  it("finds out what's difficult from the stored results", function() {
    expect(loadWeaknesses()).toEqual(UNKNOWN)
    expect(weaknessOf([])).toBe(null)

    items["sight_reading:noteResults"] = JSON.stringify({ 0: { C5: "1111", D5: "1111" }, 1: { "F#5": "0000" } })
    items["rhythm:results"] = JSON.stringify({ "4": "1111" })
    items["flash_cards:keyResults"] = JSON.stringify({ "major:1": "00000000" })
    items["technique:results"] = JSON.stringify({
      exercises: { "right-five": [{ clean: false, hitRate: 0.5, spreadMs: null, handSyncMs: null, bpm: 60 }] }
    })

    let {technique, notes, rhythm, keys} = loadWeaknesses()
    expect(rhythm).toBe(0)
    expect(technique).toBeGreaterThan(0)
    expect(notes).toBeGreaterThan(0)
    expect(keys).toBeGreaterThan(notes)
  })

  it("goes through the blocks", function() {
    let blocks = planBlocks(10, UNKNOWN)
    let session = createSession(10, blocks)
    expect(currentBlock(session)).toBe(blocks[0])
    expect(remainingTime(session)).toBe(blocks[0].minutes * 60)

    session = addTime(addTime(session, 1), 1.5)
    expect(remainingTime(session)).toBe(blocks[0].minutes * 60 - 2.5)

    // it can take longer
    session = addTime(session, 1000)
    expect(remainingTime(session)).toBe(0)

    session = addTime(nextBlock(session), 5)
    expect(currentBlock(session)).toBe(blocks[1])
    expect(session.times).toEqual([1002.5, 5, 0, 0])

    session = nextBlock(nextBlock(session))
    expect(currentBlock(session)).toBe(blocks[3])
    expect(nextBlock(session)).toBe(null)
  })

  it("has a page for everything", function() {
    expect(Object.keys(KIND_PATHS).sort()).toEqual([...KINDS].sort())
  })

  it("shows the time", function() {
    expect([0, 5, 59.5, 200, 600].map(formatTime)).toEqual(["0:00", "0:05", "1:00", "3:20", "10:00"])
  })

  it("remembers how long it should be", function() {
    expect(loadSessionMinutes()).toBe(10)
    saveSessionMinutes(30)
    expect(loadSessionMinutes()).toBe(30)
    items["session:minutes"] = "17"
    expect(loadSessionMinutes()).toBe(10)
  })
})
