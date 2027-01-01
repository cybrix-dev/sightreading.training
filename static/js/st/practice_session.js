// A session mixes the exercises for reading notes, keys, rhythm and technique. What's going
// worse gets more time, from the results that are remembered in the browser.
//
// A session is a plain object:
//
//   minutes: one of SESSION_MINUTES
//   blocks: what to practice one after the other, { kind, minutes, isWeakest }
//   index: the current block
//   times: how long every block was practiced so far, in seconds

import {readConfig, writeConfig} from "st/config"
import {missRate} from "st/practice_weights"
import NoteResults from "st/note_results"
import RhythmResults from "st/rhythm_results"
import TechniqueResults from "st/technique_results"
import {KeyResults} from "st/key_cards"

const CONFIG_NAME = "session:minutes"

export const SESSION_MINUTES = [10, 20, 30]

// technique is always first to warm up. That's also the order if nothing is known yet
export const KINDS = ["technique", "notes", "rhythm", "keys"]

// the pages are the same as for practicing without a session
export const KIND_PATHS = {
  technique: "/technique",
  notes: "/",
  rhythm: "/rhythm",
  keys: "/flash-cards/keys",
}

// Part of the time is the same for everything, so that nothing is left out
const MIN_MINUTES = 2
const MIN_SHARE = 1 / 6

// added to the share of mistakes. What's always right still gets some of the rest
const BASE_WEAKNESS = 0.1

// when there are no results yet, it's probably new
const UNKNOWN_WEAKNESS = 0.25

// results: like "0111", see st/note_results. null if there are none
export function weaknessOf(results) {
  return results.length ?
    results.reduce((sum, item) => sum + missRate(item), 0) / results.length : null
}

// how much goes wrong in every kind of exercise, from 0 to 1, null if it's unknown
export function loadWeaknesses() {
  return {
    technique: weaknessOf(Object.values(new TechniqueResults().exercises).map(
      runs => runs.map(({clean}) => clean ? "1" : "0").join("")
    )),
    notes: weaknessOf(Object.values(new NoteResults().keys).flatMap(notes => Object.values(notes))),
    rhythm: weaknessOf(Object.values(new RhythmResults().results)),
    keys: weaknessOf(Object.values(new KeyResults().results)),
  }
}

// weaknesses: see loadWeaknesses
export function planBlocks(minutes, weaknesses) {
  let weakness = kind => weaknesses[kind] ?? UNKNOWN_WEAKNESS
  let [first, ...others] = KINDS
  let kinds = [first, ...others.sort((a, b) => weakness(b) - weakness(a))]

  let minMinutes = Math.max(MIN_MINUTES, Math.floor(minutes * MIN_SHARE))
  let rest = minutes - minMinutes * kinds.length
  let total = kinds.reduce((sum, kind) => sum + weakness(kind) + BASE_WEAKNESS, 0)

  let blocks = kinds.map(kind => {
    let share = rest * (weakness(kind) + BASE_WEAKNESS) / total
    return { kind, minutes: minMinutes + Math.floor(share), missing: share % 1 }
  })

  // only entire minutes, what's left is for those that lost the most of their share
  let left = minutes - blocks.reduce((sum, block) => sum + block.minutes, 0)
  for (let block of [...blocks].sort((a, b) => b.missing - a.missing).slice(0, left)) {
    block.minutes += 1
  }

  let known = kinds.filter(kind => weaknesses[kind] > 0)
  let highest = Math.max(...known.map(weakness))
  let weakest = known.filter(kind => weakness(kind) == highest)

  return blocks.map(({kind, minutes}) => ({
    kind,
    minutes,
    // it's only mentioned when it gets the most time because of that
    isWeakest: weakest.length == 1 && weakest[0] == kind &&
      blocks.every(other => other.kind == kind || other.minutes < minutes),
  }))
}

export function createSession(minutes, blocks) {
  return { minutes, blocks, index: 0, times: blocks.map(() => 0) }
}

export function currentBlock({blocks, index}) {
  return blocks[index]
}

// in seconds, 0 when the time is up
export function remainingTime(session) {
  return Math.max(0, currentBlock(session).minutes * 60 - session.times[session.index])
}

export function addTime(session, seconds) {
  return {
    ...session,
    times: session.times.map((time, idx) => idx == session.index ? time + seconds : time),
  }
}

// null after the last block
export function nextBlock(session) {
  return session.index + 1 < session.blocks.length ? {...session, index: session.index + 1} : null
}

// 200 -> "3:20"
export function formatTime(seconds) {
  let rounded = Math.ceil(seconds)
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`
}

export function loadSessionMinutes() {
  let minutes = readConfig(CONFIG_NAME)
  return SESSION_MINUTES.includes(minutes) ? minutes : SESSION_MINUTES[0]
}

export function saveSessionMinutes(minutes) {
  writeConfig(CONFIG_NAME, minutes)
}
