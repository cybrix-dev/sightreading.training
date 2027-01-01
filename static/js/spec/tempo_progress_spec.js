import TempoProgress, {
  FASTER_COUNT, SLOWER_COUNT, FASTER_STEP, SLOWER_STEP
} from "st/tempo_progress"
import {MIN_BPM, MAX_BPM} from "st/rhythms"

describe("tempo progress", function() {
  let progress
  let add = (isRight, count) => { for (let i = 0; i < count; i++) { progress.add(isRight) } }

  beforeEach(function() {
    progress = new TempoProgress()
  })

  it("has no suggestion at first", function() {
    expect(progress.betterBpm(60)).toBe(null)
  })

  it("suggests to go faster after enough tries without a mistake", function() {
    add(true, FASTER_COUNT - 1)
    expect(progress.betterBpm(60)).toBe(null)
    add(true, 1)
    expect(progress.betterBpm(60)).toBe(60 + FASTER_STEP)
  })

  it("suggests to go slower after enough tries with mistakes", function() {
    add(false, SLOWER_COUNT - 1)
    expect(progress.betterBpm(60)).toBe(null)
    add(false, 1)
    expect(progress.betterBpm(60)).toBe(60 - SLOWER_STEP)
  })

  it("only counts tries in a row", function() {
    add(true, FASTER_COUNT - 1)
    add(false, 1)
    add(true, FASTER_COUNT - 1)
    expect(progress.betterBpm(60)).toBe(null)

    // it's gone as soon as it doesn't fit anymore
    add(true, 1)
    add(false, 1)
    expect(progress.betterBpm(60)).toBe(null)
  })

  it("stays within the limits", function() {
    add(true, FASTER_COUNT)
    expect(progress.betterBpm(MAX_BPM - 1)).toBe(MAX_BPM)
    expect(progress.betterBpm(MAX_BPM)).toBe(null)

    progress.reset()
    add(false, SLOWER_COUNT)
    expect(progress.betterBpm(MIN_BPM + 1)).toBe(MIN_BPM)
    expect(progress.betterBpm(MIN_BPM)).toBe(null)
  })

  it("starts over after it was turned down", function() {
    add(true, FASTER_COUNT)
    progress.reset()
    add(true, FASTER_COUNT - 1)
    expect(progress.betterBpm(60)).toBe(null)
  })
})
