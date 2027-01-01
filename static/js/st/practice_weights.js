// Decides how often something should be practiced, from the results that are remembered in
// the browser, see st/note_results

import {readConfig, writeConfig} from "st/config"

// what's always wrong comes up that much more often than what's always right
export const MAX_WEIGHT = 4

// how much less a result counts than the one after it
const DECAY = 0.9

// As if there had been that many right results before. A single mistake shouldn't make a
// big difference
const PRIOR_COUNT = 4

// the share of mistakes where the highest weight is reached
const MAX_WEIGHT_RATE = 0.5

// From 0 for no mistakes to almost 1. results: "0111", the last one is the newest
export function missRate(results="") {
  let misses = 0
  let total = PRIOR_COUNT

  for (let i = 0; i < results.length; i++) {
    let weight = DECAY ** (results.length - 1 - i)
    total += weight
    if (results[i] == "0") { misses += weight }
  }

  return misses / total
}

// 1 if it isn't difficult, or if nothing is known about it
export function practiceWeight(results) {
  return 1 + (MAX_WEIGHT - 1) * Math.min(1, missRate(results) / MAX_WEIGHT_RATE)
}

// weightOf: returns how likely an item is compared to the others, random: from 0 to 1
export function pickWeighted(items, weightOf, random) {
  let weights = items.map(weightOf)
  let rest = random() * weights.reduce((sum, weight) => sum + weight, 0)
  let idx = weights.findIndex(weight => (rest -= weight) < 0)
  return items[Math.max(0, idx)]
}

// if difficult things should come up more often
// page: "sight_reading" or "rhythm", flash cards have it in their settings
export function loadPracticeWeak(page) {
  return readConfig(`${page}:practiceWeak`) === true
}

export function savePracticeWeak(page, practiceWeak) {
  writeConfig(`${page}:practiceWeak`, practiceWeak)
}
