import {
  TASKS, MODES, STAGES, KEY_LEVELS, KeyCardDeck, keyRoot, allCards, levelUpCount, stageKeys, createCard, cardNotes, answerKeys, answerKey, answerNote, revealCard,
  loadKeyCardSettings, saveKeyCardSettings
} from "st/key_cards"
import {KeySignature, noteName, notesSame} from "st/music"

describe("key cards", function() {
  // plays notes one after the other
  let play = (card, notes) => notes.reduce((card, note) => answerNote(card, note), card)

  const G_MAJOR = ["G5", "A5", "B5", "C6", "D6", "E6", "F#6", "G6"]

  it("has the keys of a stage ordered by fifths", function() {
    let names = stage => stageKeys(stage).map(count => new KeySignature(count).name())

    expect(names(1)).toEqual(["F", "C", "G"])
    expect(names(2)).toEqual(["Bb", "F", "C", "G", "D"])
    expect(names(6)).toEqual([
      "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#"
    ])
  })

  it("has all keys to choose from, ordered by root", function() {
    let names = mode => answerKeys(mode).map(count => keyRoot(count, mode)).join(" ")

    expect(names("major")).toBe("C Db D Eb E F F# Gb G Ab A Bb B")
    expect(names("minor")).toBe("C C# D D# Eb E F F# G G# A Bb B")
  })

  it("knows the scales", function() {
    let notes = count => cardNotes(createCard(count, "scale")).join(" ")

    expect(notes(0)).toBe("C D E F G A B C")
    expect(notes(2)).toBe("D E F# G A B C# D")
    expect(notes(6)).toBe("F# G# A# B C# D# E# F#")
    expect(notes(-2)).toBe("Bb C D Eb F G A Bb")
    expect(notes(-6)).toBe("Gb Ab Bb Cb Db Eb F Gb")
  })

  it("knows the natural minor scales", function() {
    let notes = count => cardNotes(createCard(count, "scale", "minor")).join(" ")

    expect(notes(0)).toBe("A B C D E F G A")
    expect(notes(1)).toBe("E F# G A B C D E")
    expect(notes(-1)).toBe("D E F G A Bb C D")
    expect(notes(-3)).toBe("C D Eb F G Ab Bb C")
    expect(notes(6)).toBe("D# E# F# G# A# B C# D#")
    expect(notes(-6)).toBe("Eb F Gb Ab Bb Cb Db Eb")
  })

  it("has the same scale in every task, with the notes of the key signature", function() {
    for (let mode of MODES) {
      for (let count of stageKeys(6)) {
        let context = `${count} ${mode}`
        let [notes, ...others] = TASKS.map(task => cardNotes(createCard(count, task, mode)))
        expect(others).withContext(context).toEqual([notes, notes])

        let accidental = count > 0 ? "#" : "b"
        let changed = [...new Set(notes.filter(note => note.length > 1))]
        expect(changed.sort()).withContext(context)
          .toEqual(new KeySignature(count).accidentalNotes().map(note => note + accidental).sort())

        // every letter once
        expect(new Set(notes.map(note => note[0])).size).withContext(context).toBe(7)
        // from the root to the root
        expect([notes[0], notes[7]]).withContext(context).toEqual([keyRoot(count, mode), keyRoot(count, mode)])
      }
    }
  })

  it("has a level for major and then for minor in every stage", function() {
    expect(KEY_LEVELS.length).toBe(13)
    expect(KEY_LEVELS.slice(0, 4)).toEqual([
      { stage: 1, mode: "major" }, { stage: 1, mode: "minor" },
      { stage: 2, mode: "major" }, { stage: 2, mode: "minor" },
    ])

    // the last one has everything
    expect(KEY_LEVELS[12]).toEqual({ stage: 6, mode: "mixed" })

    // the same number of cards, so minor takes as long as major
    for (let stage of STAGES) {
      expect(levelUpCount({ stage, mode: "minor", task: "recognize" }))
        .toBe(levelUpCount({ stage, mode: "major", task: "recognize" }))
    }
  })

  describe("recognize", function() {
    it("asks for the key, then for the scale", function() {
      let card = createCard(2, "recognize")
      expect(card.phase).toBe("key")

      card = answerKey(card, 2)
      expect(card.phase).toBe("notes")
      expect(card.played).toEqual([])

      // in any octave
      card = play(card, ["D4", "E5", "F#3", "G4"])
      expect(card.phase).toBe("notes")
      expect(card.played).toEqual(["D", "E", "F#", "G"])

      card = play(card, ["A4", "B4", "C#5", "D5"])
      expect(card.phase).toBe("done")
      expect(card.mistake).toBe(false)
    })

    it("has a scale without sharps or flats too", function() {
      let card = answerKey(createCard(0, "recognize"), 0)
      expect(card.phase).toBe("notes")
      expect(play(card, ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6"]).phase).toBe("done")
    })

    it("reveals the key after a mistake", function() {
      let card = answerKey(createCard(-1, "recognize"), 1)
      expect(card.phase).toBe("key")
      expect(card.mistake).toBe(true)
      expect(card.revealed).toBe(true)
      expect(card.wrongKeys).toEqual([1])

      // the notes are a new question, but the card still has a mistake
      card = answerKey(card, -1)
      expect(card.phase).toBe("notes")
      expect(card.revealed).toBe(false)
      expect(card.mistake).toBe(true)
    })

    it("accepts the root of the key instead of its name", function() {
      let card = answerNote(createCard(-2, "recognize"), "A#4")
      expect(card.phase).toBe("notes")

      // that was the first note of the scale already, but it can be played again
      expect(card.played).toEqual(["Bb"])
      expect(play(card, ["A#4"])).toBe(card)
      expect(play(card, ["C5", "D5"]).played).toEqual(["Bb", "C", "D"])
      expect(play(card, ["A#4", "C5"]).mistake).toBe(false)

      let wrong = answerNote(createCard(-2, "recognize"), "D5")
      expect(wrong.phase).toBe("key")
      expect(wrong.wrongKeys).toEqual([2])
    })

    it("has a key for every note", function() {
      for (let mode of MODES) {
        for (let pitch = 60; pitch < 72; pitch++) {
          let note = noteName(pitch)
          let card = answerNote(createCard(0, "recognize", mode), note)
          let isRoot = notesSame(note, keyRoot(0, mode))

          expect(card.phase).withContext(`${note} ${mode}`).toBe(isRoot ? "notes" : "key")
          expect(card.wrongKeys.length).withContext(`${note} ${mode}`).toBe(isRoot ? 0 : 1)
        }
      }
    })

    it("accepts the same root for F# and Gb", function() {
      for (let count of [6, -6]) {
        let card = answerNote(createCard(count, "recognize"), "F#5")
        expect(card.phase).toBe("notes")
        expect(card.mistake).toBe(false)
      }

      // but they are different keys
      expect(answerKey(createCard(6, "recognize"), -6).mistake).toBe(true)
    })

    it("takes the root of the minor key", function() {
      let card = () => createCard(1, "recognize", "minor")

      expect(answerNote(card(), "E4").phase).toBe("notes")
      expect(play(card(), ["E4", "F#4", "G4", "A4", "B4", "C5", "D5", "E5"]).phase).toBe("done")

      // D minor
      expect(answerNote(card(), "D5").wrongKeys).toEqual([-1])
      // the root of the major key with the same key signature is G minor
      expect(answerNote(card(), "G5").wrongKeys).toEqual([-2])

      // D# minor and Eb minor have the same root on the piano
      for (let count of [6, -6]) {
        let answered = answerNote(createCard(count, "recognize", "minor"), "D#5")
        expect(answered.phase).toBe("notes")
        expect(answered.mistake).toBe(false)
      }
    })

    it("reveals the notes after a mistake", function() {
      let card = play(answerKey(createCard(1, "recognize"), 1), ["F#5"])
      expect(card.phase).toBe("notes")
      expect(card.mistake).toBe(true)
      expect(card.revealed).toBe(true)

      // it has to start with the root
      expect(card.played).toEqual([])
      expect(play(card, ["G5"]).played).toEqual(["G"])
    })

    it("takes the keys on the piano, however they are written", function() {
      // E# and Cb are white keys
      let pressed = ["F#5", "G#5", "A#5", "B5", "C#6", "D#6", "F6", "F#6"]
      expect(play(answerKey(createCard(6, "recognize"), 6), pressed).phase).toBe("done")
      expect(play(answerKey(createCard(-6, "recognize"), -6), pressed).phase).toBe("done")
    })
  })

  describe("scale", function() {
    it("has to be played in order", function() {
      let card = createCard(1, "scale")
      expect(card.phase).toBe("notes")

      card = play(card, ["G5", "A5", "B5", "C6", "D6", "E6"])
      expect(card.mistake).toBe(false)

      // F isn't in G major
      card = play(card, ["F6"])
      expect(card.mistake).toBe(true)
      expect(card.played.length).toBe(6)

      card = play(card, ["F#6", "G6"])
      expect(card.phase).toBe("done")
      expect(card.played.join(" ")).toBe("G A B C D E F# G")
    })

    it("doesn't accept skipping or repeating a note", function() {
      let card = play(createCard(0, "scale"), ["C5", "E5"])
      expect(card.mistake).toBe(true)
      expect(card.played).toEqual(["C"])

      card = play(createCard(0, "scale"), ["C5", "D5", "D5"])
      expect(card.mistake).toBe(true)
      expect(card.played).toEqual(["C", "D"])
    })
  })

  it("only asks for the scale when recalling", function() {
    let card = createCard(-1, "recall")
    expect(card.phase).toBe("notes")
    expect(play(card, ["F5", "G5", "A5", "A#5", "C6", "D6", "E6", "F6"]).phase).toBe("done")
    expect(play(card, ["F5", "G5", "A5", "B5"]).mistake).toBe(true)
  })

  it("can be revealed in every phase", function() {
    let cards = [
      createCard(2, "recognize"),
      answerKey(createCard(2, "recognize"), 2),
      play(createCard(2, "scale", "minor"), ["B4", "C#5"]),
      createCard(2, "recall"),
    ]

    for (let card of cards) {
      let revealed = revealCard(card)
      expect(revealed.phase).toBe("done")
      expect(revealed.gaveUp).toBe(true)
      expect(revealed.mistake).toBe(true)
      expect(revealed.revealed).toBe(true)
      // what was right stays
      expect(revealed.played).toEqual(card.played)
      // it waits until going on
      expect(play(revealed, ["F#5"])).toBe(revealed)
    }

    // nothing to reveal anymore
    let done = play(createCard(1, "recall"), G_MAJOR)
    expect(done.phase).toBe("done")
    expect(revealCard(done)).toBe(done)
    expect(done.gaveUp).toBe(false)
  })

  it("ignores answers when the card is done", function() {
    let card = play(createCard(1, "recall"), G_MAJOR)
    expect(play(card, ["C5"])).toBe(card)
    expect(answerKey(card, 3)).toBe(card)
  })

  it("has every key in both clefs", function() {
    let cards = settings => allCards({ task: "recognize", ...settings })
      .map(({count, mode, clef}) => `${count} ${mode} ${clef}`)

    expect(cards({ stage: 1, mode: "minor" }).sort()).toEqual([
      "-1 minor bass", "-1 minor treble", "0 minor bass", "0 minor treble",
      "1 minor bass", "1 minor treble"
    ])

    // there's only the name of the key when recalling
    expect(allCards({ stage: 1, mode: "major", task: "recall" }).map(card => card.count)).toEqual([-1, 0, 1])
  })

  it("has every major and minor key in the last level", function() {
    let cards = task => allCards({ ...KEY_LEVELS[KEY_LEVELS.length - 1], task })

    // 13 key signatures, 2 modes, 2 clefs
    expect(new Set(cards("recognize").map(card => JSON.stringify(card))).size).toBe(52)
    expect(new Set(cards("scale").map(card => JSON.stringify(card))).size).toBe(52)
    expect(new Set(cards("recall").map(card => JSON.stringify(card))).size).toBe(26)

    for (let mode of MODES) {
      let names = cards("recognize").filter(card => card.mode == mode).map(card => keyRoot(card.count, mode))
      expect(new Set(names).size).toBe(13)
    }
  })

  it("needs two rounds for the next level", function() {
    let counts = task => STAGES.map(stage => levelUpCount({ stage, mode: "major", task }))
    expect(counts("recognize")).toEqual([12, 20, 28, 36, 44, 52])
    expect(counts("scale")).toEqual([12, 20, 28, 36, 44, 52])
    expect(counts("recall")).toEqual([6, 10, 14, 18, 22, 26])
  })

  describe("deck", function() {
    let each = fn => {
      for (let {stage, mode} of KEY_LEVELS) {
        for (let task of TASKS) {
          fn({stage, mode, task}, `${stage} ${mode} ${task}`)
        }
      }
    }

    let draw = (deck, count) => [...Array(count)].map(() => deck.next())

    it("shows every card twice until the next level", function() {
      each((settings, context) => {
        let deck = new KeyCardDeck(settings)

        for (let i = 0; i < 5; i++) {
          let cards = draw(deck, levelUpCount(settings))
          for (let card of allCards(settings)) {
            let shown = cards.filter(({count, mode, clef}) =>
              count == card.count && mode == card.mode && clef == card.clef
            )
            expect(shown.length).withContext(`${context}: ${JSON.stringify(card)}`).toBe(2)
          }
        }
      })
    })

    it("never shows a key twice in a row", function() {
      each((settings, context) => {
        let deck = new KeyCardDeck(settings)
        let last

        for (let i = 0; i < 200; i++) {
          let card = deck.next()
          expect(card.count).withContext(context).not.toBe(last)
          last = card.count

          if (i % 5 == 0) {
            deck.repeat(card)
          }
        }
      })
    })

    it("repeats a card soon, but not right away", function() {
      for (let i = 0; i < 50; i++) {
        let deck = new KeyCardDeck({ stage: 6, mode: "major", task: "recognize" })
        draw(deck, 30)

        let card = deck.next()
        deck.repeat(card)

        let next = draw(deck, 6)
        expect(next).toContain(card)
        expect(next[0].count).not.toBe(card.count)
      }
    })
  })

  describe("settings", function() {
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

    it("remembers the level and the task", function() {
      expect(loadKeyCardSettings()).toEqual({ stage: 1, mode: "major", task: "recognize", practiceWeak: false })
      saveKeyCardSettings({ stage: 3, mode: "minor", task: "scale" })
      expect(loadKeyCardSettings()).toEqual({ stage: 3, mode: "minor", task: "scale", practiceWeak: false })
      saveKeyCardSettings({ stage: 6, mode: "mixed", task: "recall" })
      expect(loadKeyCardSettings()).toEqual({ stage: 6, mode: "mixed", task: "recall", practiceWeak: false })
    })

    it("uses major for settings from before there was minor", function() {
      items["flash_cards:keys"] = '{"stage": 2, "task": "recall"}'
      expect(loadKeyCardSettings()).toEqual({ stage: 2, mode: "major", task: "recall", practiceWeak: false })
    })

    it("ignores what it can't use", function() {
      for (let saved of ["nonsense", "null", "5", '{"stage": 9, "mode": "other", "task": "other"}']) {
        items["flash_cards:keys"] = saved
        expect(loadKeyCardSettings()).withContext(saved).toEqual({ stage: 1, mode: "major", task: "recognize", practiceWeak: false })
      }
    })
  })
})
