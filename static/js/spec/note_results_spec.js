import NoteResults, {RESULT_COUNT} from "st/note_results"

describe("note results", function() {
  const CONFIG_NAME = "sight_reading:noteResults"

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

  it("remembers results by key and note", function() {
    let results = new NoteResults()
    results.add(-1, ["Bb5"], false)
    results.add(-1, ["Bb5"], true)
    results.add(-1, ["D5", "F5"], true)
    results.add(0, ["D5"], false)
    results.add("chromatic", ["C#5"], true)
    results.save()

    let expected = {
      "-1": { "Bb5": "01", "D5": "1", "F5": "1" },
      "0": { "D5": "0" },
      "chromatic": { "C#5": "1" },
    }
    expect(new NoteResults().keys).toEqual(expected)

    // continues with what was saved
    let more = new NoteResults()
    more.add(-1, ["Bb5"], true)
    more.save()
    expect(new NoteResults().keys["-1"]["Bb5"]).toBe("011")
  })

  it("only keeps the last results", function() {
    let results = new NoteResults()
    results.add(0, ["C5"], false)
    for (let i = 0; i < RESULT_COUNT; i++) {
      results.add(0, ["C5"], true)
    }
    expect(results.keys["0"]["C5"]).toBe("1".repeat(RESULT_COUNT))
  })

  it("only saves when something was played", function() {
    new NoteResults().save()
    expect(CONFIG_NAME in items).toBe(false)
  })

  it("ignores what it can't read", function() {
    for (let saved of ["nonsense", "[1, 2]", "null", "5", '{"0": "x", "1": null}']) {
      items[CONFIG_NAME] = saved
      expect(new NoteResults().keys).withContext(saved).toEqual({})
    }

    items[CONFIG_NAME] = '{"0": {"C5": "012", "D5": 5, "E5": "01"}}'
    expect(new NoteResults().keys).toEqual({ "0": { "E5": "01" } })
  })
})
