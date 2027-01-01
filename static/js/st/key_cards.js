// Flash cards for learning the key signatures of the major and minor keys.
//
// Keys are identified by their number of sharps, negative for flats. A card is a
// plain object, answering it returns a new one:
//
//   count: the key
//   mode: one of MODES, there's a major and a minor key for every key signature
//   task: one of TASKS
//   phase: what has to be answered now: "key", "notes", or "done"
//   played: the notes of the scale that were played so far, names without octave
//   wrongKeys: keys that were picked by mistake
//   mistake: if there was any mistake on the card
//   revealed: if the solution of the phase should be shown, because of a mistake
//   gaveUp: if the solution was shown instead of answering the rest of the card

import {KeySignature, MajorScale, MinorScale, notesSame, parseNote} from "st/music"
import {readConfig, writeConfig} from "st/config"
import {shuffled} from "st/util"
import {addResult, validResults} from "st/note_results"
import {practiceWeight} from "st/practice_weights"

const CONFIG_NAME = "flash_cards:keys"
const RESULTS_CONFIG_NAME = "flash_cards:keyResults"

// The scale has to be played in every task, what's given is different:
//
// recognize: the key signature, the key has to be named first
// scale: the key signature and the name of the key
// recall: only the name of the key
export const TASKS = ["recognize", "scale", "recall"]

export const MODES = ["major", "minor"]

// a stage has the keys with up to that many sharps or flats
export const STAGES = [1, 2, 3, 4, 5, 6]

// a level can also have cards of both modes
const MIXED = "mixed"

// Every level adds a single new thing: first the major keys, then the minor ones. The
// last one has everything
export const KEY_LEVELS = [
  ...STAGES.flatMap(stage => MODES.map(mode => ({ stage, mode }))),
  { stage: STAGES[STAGES.length - 1], mode: MIXED },
]

export const CLEFS = ["treble", "bass"]

// how many other cards at least come before one is repeated after a mistake
const REPEAT_AFTER = 2

// cards with a higher weight are shown twice in a round when practicing what's difficult, but
// not more than that share of all cards
const DIFFICULT_WEIGHT = 2
const DIFFICULT_SHARE = 1 / 3

// ordered by fifths, from flats to sharps
export function stageKeys(stage) {
  let keys = []
  for (let count = 0 - stage; count <= stage; count++) {
    keys.push(count)
  }
  return keys
}

export function keyRoot(count, mode) {
  let keySignature = new KeySignature(count)
  return mode == "minor" ? keySignature.minorName() : keySignature.name()
}

// The keys to choose from. That's all of them in every level, or it would be too easy
// to guess. They are ordered by root, because ordered by fifths the place of a key
// gives away the number of its sharps or flats
export function answerKeys(mode) {
  let order = count => parseNote(`${keyRoot(count, mode)}5`)

  // F# comes before Gb
  return stageKeys(STAGES[STAGES.length - 1]).sort((a, b) => order(a) - order(b) || b - a)
}

export function createCard(count, task, mode="major") {
  return {
    count,
    mode,
    task,
    phase: task == "recognize" ? "key" : "notes",
    played: [],
    wrongKeys: [],
    mistake: false,
    revealed: false,
    gaveUp: false,
  }
}

// the scale that has to be played, from root to root
export function cardNotes({count, mode}) {
  // natural minor, the others have notes that aren't in the key signature
  let Scale = mode == "minor" ? MinorScale : MajorScale
  let keySignature = new KeySignature(count)

  return [...new Scale(keyRoot(count, mode)).getRange(5)]
    .map(note => keySignature.enharmonic(note).replace(/\d+$/, ""))
}

function withMistake(card) {
  return {...card, mistake: true, revealed: true}
}

// shows the solution instead of answering the rest of the card
export function revealCard(card) {
  return card.phase == "done" ? card : {...withMistake(card), phase: "done", gaveUp: true}
}

export function answerKey(card, count) {
  if (card.phase != "key") {
    return card
  }

  if (count != card.count) {
    return {...withMistake(card), wrongKeys: [...card.wrongKeys, count]}
  }

  return {...card, phase: "notes", revealed: false}
}

// note: with octave, which one doesn't matter
export function answerNote(card, note) {
  if (card.phase == "key") {
    // Keys can be answered by playing their root, there's one for every note. F# and
    // Gb have the same on the piano
    let keys = [card.count, ...answerKeys(card.mode)]
    let answered = answerKey(card, keys.find(count => notesSame(keyRoot(count, card.mode), note)))

    // it's the first note of the scale too
    return answered.phase == "notes" ? {...answered, played: cardNotes(card).slice(0, 1)} : answered
  }

  if (card.phase != "notes") {
    return card
  }

  let notes = cardNotes(card)
  let next = notes[card.played.length]

  if (!notesSame(next, note)) {
    // it's fine to start with the root again after it was the answer for the key
    let isRootAgain = card.played.length == 1 && notesSame(notes[0], note)
    return isRootAgain ? card : withMistake(card)
  }

  let played = [...card.played, next]
  return {...card, played, phase: played.length == notes.length ? "done" : "notes"}
}

// all the different cards of a level, { count, mode, clef }
export function allCards({stage, mode, task}) {
  let modes = mode == MIXED ? MODES : [mode]
  let keys = modes.flatMap(mode => stageKeys(stage).map(count => ({ count, mode })))

  // there's no clef on the card when recalling
  if (task == "recall") {
    return keys
  }

  return CLEFS.flatMap(clef => keys.map(key => ({ ...key, clef })))
}

// For the next level every card has to be right twice, without a mistake in between
export function levelUpCount(settings) {
  return allCards(settings).length * 2
}

// Remembers in the browser how well every key is going, to be able to practice what's difficult
export class KeyResults {
  constructor() {
    // by mode and number of sharps: { "minor:-1": "0111" }
    this.results = validResults(readConfig(RESULTS_CONFIG_NAME))
  }

  // the last results of a key, undefined if there are none
  get({mode, count}) {
    return this.results[`${mode}:${count}`]
  }

  // correct: if there was no mistake on the card
  add(card, correct) {
    this.results[`${card.mode}:${card.count}`] = addResult(this.get(card), correct)
    writeConfig(RESULTS_CONFIG_NAME, this.results)
  }
}

// Decides which card comes next. Every card is shown once before they start over, and
// difficult ones twice if there are results
export class KeyCardDeck {
  // results: an instance of KeyResults, if what's difficult should come up more often
  constructor(settings, rand, results) {
    this.cards = allCards(settings)
    this.rand = rand
    this.results = results
    this.queue = []
  }

  difficultCards() {
    if (!this.results) { return [] }
    let weight = card => practiceWeight(this.results.get(card))

    // shuffled first, so that it's not always the same ones if they are equally difficult
    return shuffled(this.cards, this.rand)
      .filter(card => weight(card) > DIFFICULT_WEIGHT)
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, Math.floor(this.cards.length * DIFFICULT_SHARE))
  }

  fill() {
    while (this.queue.length < this.cards.length) {
      let cards = [...this.cards, ...this.difficultCards()]
      let previous = this.queue[this.queue.length - 1] || this.last
      let round

      // never the same key signature twice in a row, not even in a different clef
      do {
        round = shuffled(cards, this.rand)
      } while ([previous, ...round].some((card, i, all) => i > 0 && card.count == all[i - 1]?.count))

      this.queue.push(...round)
    }
  }

  next() {
    this.fill()
    this.last = this.queue.shift()
    return this.last
  }

  // show the card again soon
  repeat(card) {
    this.fill()

    let differs = other => !other || other.count != card.count
    let idx = this.queue.findIndex((next, i) =>
      i >= REPEAT_AFTER && differs(this.queue[i - 1]) && differs(next)
    )

    // with only a few keys it's there soon anyway
    if (idx != -1) {
      this.queue.splice(idx, 0, card)
    }
  }
}

export function loadKeyCardSettings() {
  let {stage, mode, task, practiceWeak} = readConfig(CONFIG_NAME) || {}

  return {
    stage: STAGES.includes(stage) ? stage : STAGES[0],
    mode: [...MODES, MIXED].includes(mode) ? mode : MODES[0],
    task: TASKS.includes(task) ? task : TASKS[0],
    practiceWeak: practiceWeak === true,
  }
}

export function saveKeyCardSettings({stage, mode, task, practiceWeak}) {
  writeConfig(CONFIG_NAME, {stage, mode, task, practiceWeak: !!practiceWeak})
}
