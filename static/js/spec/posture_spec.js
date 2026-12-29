import {POSTURE_CHECKS, loadChecklistOpen, saveChecklistOpen} from "st/posture"

describe("posture checklist", function() {
  let originalWindow, stored

  beforeEach(function() {
    stored = {}
    originalWindow = globalThis.window
    globalThis.window = {
      localStorage: {
        getItem: name => name in stored ? stored[name] : null,
        setItem: (name, value) => { stored[name] = String(value) },
        removeItem: name => { delete stored[name] },
      }
    }
  })

  afterEach(function() {
    globalThis.window = originalWindow
  })

  it("lists five unique pre-practice checks", function() {
    expect(POSTURE_CHECKS.length).toBe(5)
    expect(new Set(POSTURE_CHECKS).size).toBe(5)
  })

  it("starts open by default and remembers when hidden or shown", function() {
    expect(loadChecklistOpen()).toBe(true)

    saveChecklistOpen(false)
    expect(loadChecklistOpen()).toBe(false)

    saveChecklistOpen(true)
    expect(loadChecklistOpen()).toBe(true)
  })
})
