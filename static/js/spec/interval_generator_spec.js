import {IntervalGenerator} from "st/generators"
import {MajorScale} from "st/music"

import MersenneTwister from "mersennetwister"

describe("interval generator", function() {
  let take = (g, n) => [...Array(n)].map(() => g.nextNote())

  let create = (range, names) => new IntervalGenerator(
    new MajorScale("C").getLooseRange(...range),
    { intervals: Object.fromEntries(names.map(n => [n, true])) }
  )

  it("generates a different sequence each time", function() {
    // the random generator is seeded with the current time
    jasmine.clock().install()

    try {
      jasmine.clock().mockDate(new Date(1000))
      let first = take(create(["A4", "C7"], ["2", "3"]), 20)

      jasmine.clock().mockDate(new Date(2000))
      let second = take(create(["A4", "C7"], ["2", "3"]), 20)

      expect(first).not.toEqual(second)
    } finally {
      jasmine.clock().uninstall()
    }
  })

  it("only plays the chosen intervals and stays in the range", function() {
    let examples = [
      [["A4", "C7"], ["2", "3"]],
      [["A4", "C7"], ["7"]],
      [["C5", "G5"], ["4"]], // no fourth is available from E5
      [["C5", "G5"], ["2", "7"]], // sevenths don't fit
      [["C5", "C6"], ["5"]],
    ]

    for (let [range, names] of examples) {
      let steps = names.map(n => +n - 1)

      for (let seed = 0; seed < 50; seed++) {
        let g = create(range, names)
        g.generator = new MersenneTwister(seed)

        let positions = take(g, 30).map(n => g.notes.indexOf(n))
        expect(positions).not.toContain(-1)

        for (let i = 1; i < positions.length; i++) {
          expect(steps).toContain(Math.abs(positions[i] - positions[i - 1]))
        }
      }
    }
  })

  it("still generates notes when no interval fits the range", function() {
    let g = create(["C5", "E5"], ["7"])
    for (let note of take(g, 20)) {
      expect(["C5", "D5", "E5"]).toContain(note)
    }
  })
})
