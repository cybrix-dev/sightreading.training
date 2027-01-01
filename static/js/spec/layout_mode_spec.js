import {
  LAYOUT_CHOICES, resolveLayout, noteColumnCount, loadLayoutChoice
} from "st/layout_mode"
import {LOCALES} from "st/i18n"

describe("layout mode", function() {
  let modeAt = (width, choice="auto") => resolveLayout(choice, { width, height: 1080 }).mode

  it("depends on the width of the window", function() {
    expect([400, 1599, 1600, 2399, 2400, 3440].map(width => modeAt(width)))
      .toEqual(["standard", "standard", "wide", "wide", "ultrawide", "ultrawide"])
  })

  it("can be chosen for any window", function() {
    for (let choice of ["standard", "wide", "ultrawide"]) {
      expect([1280, 1920, 3440].map(width => modeAt(width, choice))).toEqual([choice, choice, choice])
    }
  })

  it("has larger notes when there's enough room", function() {
    let scale = (width, height, choice="auto") => resolveLayout(choice, { width, height }).scale

    expect(scale(1280, 1080)).toBe(1)
    expect(scale(1920, 1080)).toBe(1.2)
    expect(scale(2560, 1080)).toBe(1.25)

    expect(scale(1920, 899)).toBe(1)
    expect(scale(2560, 1080, "standard")).toBe(1)
    // the same as before in small windows
    expect(scale(999, 1080)).toBe(0.8)
    expect(scale(999, 1080, "wide")).toBe(0.8)
  })

  it("is automatic when nothing was saved", function() {
    expect(loadLayoutChoice()).toBe("auto")
  })

  it("has a name for every choice", function() {
    for (let choice of LAYOUT_CHOICES) {
      for (let texts of Object.values(LOCALES)) {
        expect(texts[`settings.width.${choice}`]).withContext(choice).toBeTruthy()
      }
    }
  })

  it("fills the staff with notes", function() {
    let count = (mode, width, noteWidth) => noteColumnCount({ mode, width, noteWidth, start: 286 })

    expect(count("wide", 1400, 120)).toBe(11)
    expect(count("ultrawide", 2200, 125)).toBe(17)
    expect(count("ultrawide", 2200, 100)).toBe(21)
    // scrolling needs more room for each of them
    expect(count("ultrawide", 2200, 250)).toBe(10)
  })

  it("doesn't need more notes than before in the standard mode", function() {
    for (let width of [360, 900, 1100, 3000]) {
      expect(noteColumnCount({ mode: "standard", width, noteWidth: 80, start: 286 })).toBe(10)
    }
  })
})
