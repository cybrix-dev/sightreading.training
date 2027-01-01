import {
  MAX_WEIGHT, missRate, practiceWeight, pickWeighted, loadPracticeWeak, savePracticeWeak
} from "st/practice_weights"
import {KeyCardDeck, KeyResults, allCards} from "st/key_cards"
import {LEVELS, startLevel, resolveSetup, generateNotes} from "st/levels"
import {RHYTHM_LEVELS, randomLine} from "st/rhythms"

describe("practicing what's difficult", function() {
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

  describe("weights", function() {
    it("are the same without any results and without mistakes", function() {
      expect(practiceWeight()).toBe(1)
      expect(practiceWeight("1")).toBe(1)
      expect(practiceWeight("1".repeat(20))).toBe(1)
    })

    it("are higher with more mistakes, up to a limit", function() {
      let weights = ["1111111111", "1110111111", "1010111011", "1010101010"].map(practiceWeight)
      expect([...weights].sort((a, b) => a - b)).toEqual(weights)
      expect(new Set(weights).size).toBe(4)
      expect(practiceWeight("0".repeat(20))).toBe(MAX_WEIGHT)
    })

    it("depend more on the last results", function() {
      expect(missRate("1111100000")).toBeGreaterThan(missRate("0000011111"))
    })

    it("don't overrate a single mistake", function() {
      expect(practiceWeight("0")).toBeLessThan(2.5)
    })
  })

  it("picks items by their weight", function() {
    let items = ["a", "b", "c"]
    let weight = item => ({ a: 1, b: 2, c: 1 })[item]
    let pick = value => pickWeighted(items, weight, () => value)

    expect([0, 0.24, 0.26, 0.74, 0.76, 0.999].map(pick)).toEqual(["a", "a", "b", "b", "c", "c"])
  })

  it("is off at first, and remembered for every page", function() {
    expect(loadPracticeWeak("rhythm")).toBe(false)
    savePracticeWeak("rhythm", true)
    expect(loadPracticeWeak("rhythm")).toBe(true)
    expect(loadPracticeWeak("sight_reading")).toBe(false)
  })

  describe("notes", function() {
    let share = (exercise, note, noteWeight) => {
      let level = LEVELS.find(level => level.exercise == exercise)
      let columns = [...generateNotes(resolveSetup(startLevel(level)), 2000, noteWeight)]
      return columns.filter(column => [].concat(column).includes(note)).length / columns.length
    }

    for (let [exercise, note] of [
      ["right-hand-five-notes", "E5"], ["both-staves", "F5"], ["one-note-per-hand", "G5"],
      ["right-hand-triads", "D5"], ["three-notes", "A5"],
    ]) {
      it(`come up more often in ${exercise}`, function() {
        let usual = share(exercise, note)
        let weighted = share(exercise, note, other => other == note ? MAX_WEIGHT : 1)
        expect(weighted).toBeGreaterThan(usual * 1.15)
        // there's still something else
        expect(weighted).toBeLessThan(0.95)
      })
    }
  })

  it("has more of a difficult rhythm", function() {
    let level = RHYTHM_LEVELS.find(({id}) => id == "syncopation")
    let count = eventWeight => {
      let count = 0
      for (let i = 0; i < 300; i++) {
        count += randomLine(level, null, undefined, eventWeight).events
          .filter(({name}) => name == "16").length
      }
      return count
    }

    expect(count(name => name == "16" ? MAX_WEIGHT : 1)).toBeGreaterThan(count() * 1.3)
  })

  describe("keys", function() {
    let draw = (deck, count) => [...Array(count)].map(() => deck.next())

    it("remember their results", function() {
      let results = new KeyResults()
      results.add({ mode: "minor", count: -1 }, false)
      results.add({ mode: "minor", count: -1 }, true)
      results.add({ mode: "major", count: -1 }, true)

      let restored = new KeyResults()
      expect(restored.get({ mode: "minor", count: -1 })).toBe("01")
      expect(restored.get({ mode: "major", count: -1 })).toBe("1")
      expect(restored.get({ mode: "major", count: 2 })).toBeUndefined()
    })

    it("come up twice in a round if they are difficult", function() {
      let results = new KeyResults()
      for (let i = 0; i < 5; i++) { results.add({ mode: "major", count: 2 }, false) }

      let settings = { stage: 3, mode: "major", task: "recognize" }
      let cards = allCards(settings)
      let round = draw(new KeyCardDeck(settings, undefined, results), cards.length + 2)

      // in both clefs
      expect(round.filter(({count}) => count == 2).length).toBe(4)
      for (let card of cards) { expect(round).toContain(card) }
    })

    it("are never the same twice in a row, even if all are difficult", function() {
      let settings = [
        { stage: 1, mode: "major", task: "recognize" },
        { stage: 1, mode: "minor", task: "recall" },
        { stage: 6, mode: "mixed", task: "recognize" },
      ]

      for (let setting of settings) {
        let results = new KeyResults()
        for (let card of allCards(setting)) { results.add(card, false) }

        let drawn = draw(new KeyCardDeck(setting, undefined, results), 200)
        expect(drawn.every((card, i) => card.count != drawn[i - 1]?.count)).toBe(true)
      }
    })
  })
})
