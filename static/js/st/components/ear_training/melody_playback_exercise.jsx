import * as React from "react"
import classNames from "classnames"
import * as types from "prop-types"

import MersenneTwister from "mersennetwister"

import NoteList from "st/note_list"
import Slider from "st/components/slider"
import Select from "st/components/select"

import {MajorScale, parseNote } from "st/music"

import {parseMidiMessage} from "st/midi"

import {RandomNotes} from "st/generators"
import {STAVES} from "st/data"

import Keyboard from "st/components/keyboard"

import {setTitle} from "st/globals"
import {t} from "st/i18n"
import {noteLabel} from "st/note_labels"

import pageContainerStyles from "../page_container.module.css"
import parentStyles from "../pages/ear_training_page.module.css"
import styles from "./melody_playback_exercise.module.css"
import sharedStyles from "st/components/shared.module.css"

export default class MelodyPlaybackExercise extends React.Component {
  static exerciseName = "Melody Playback"
  static exerciseId = "melody_playback"

  static ROOTS = [
    "C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"
  ]

  constructor(props) {
    super(props)
    this.setNotesPerMelody = value => this.setState({ notesPerMelody: value })

    this.state = {
      noteHistory: new NoteList([]),
      touchedNotes: {},
      keyboardHeldNotes: {},
      notesPerMelody: 3,
      notesPerColumn: 1,
      continuousMelody: false,
      melodyDirection: "any",

      melodyRange: ["C4", "C6"],
      melodyScaleRoot: "random",

      rand: new MersenneTwister(),
      successes: 0,
    }

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.playNext(),
      next: () => this.state.playing || this.state.locked || this.pushMelody(),
    }

    this.keyboardPressNote = this.keyboardPressNote.bind(this)
    this.keyboardReleaseNote = this.keyboardReleaseNote.bind(this)
  }

  componentDidMount() {
    setTitle(t("ear.play_back_melodies"))
  }

  midiOutputs() {
    if (!this.props.midi) return []
    return [...this.props.midi.outputs.values()]
  }

  onMidiMessage(message) {
    let parsed = parseMidiMessage(message)

    if (!parsed) { return }

    let [e, note] = parsed

    if (e == "dataEntry") {
      // use the pitch wheel to trigger new melody or replay
      this.playNext()
    }

    if (e == "noteOn") {
      this.pressNote(note)
    }

    if (e == "noteOff") {
      this.releaseNote(note)
    }
  }


  // the melody again, or the first one
  playNext() {
    // there's a new melody soon when it's locked
    if (this.state.playing || this.state.locked) { return }

    if (this.state.currentNotes) {
      this.playMelody()
    } else {
      this.pushMelody()
    }
  }

  // see if the pressed notes buffer matches the melody
  checkForMatch() {
    if (!this.state.currentNotes || !this.state.noteHistory) {
      return
    }

    if (this.state.noteHistory.length < this.state.currentNotes.length) {
      return
    }

    while (this.state.noteHistory.length > this.state.currentNotes.length) {
      this.state.noteHistory.shift()
    }

    if (this.state.noteHistory.toNoteString() == this.state.currentNotes.toNoteString()) {
      this.setState({
        noteHistory: new NoteList([]),
        locked: true,
        successes: this.state.successes + 1,
        statusMessage: t("melody.correct")
      })

      setTimeout(() => {
        this.setState({
          locked: false,
          statusMessage: null
        })
        this.pushMelody()
      }, 1000)
    }
  }

  playMelody(notes=this.state.currentNotes) {
    // need to add cancel
    if (this.state.playing) {
      console.warn("aborting playing, something is already playing")
      return
    }

    this.setState({ playing: true })
    this.props.midiOutput.playNoteList(notes).then(() => {
      this.setState({ playing: false })
    })
  }

  pushMelody() {
    let scaleRoot = null

    if (this.state.melodyScaleRoot == "random") {
      scaleRoot = MelodyPlaybackExercise.ROOTS[this.state.rand.int() % MelodyPlaybackExercise.ROOTS.length]
    } else {
      scaleRoot = this.state.melodyScaleRoot
    }

    let notes = new MajorScale(scaleRoot).getLooseRange(...this.state.melodyRange)

    let generator
    if (this.state.continuousMelody && this.currentNotes) {
      // reuse the same generator so the melody is smooth
      generator = this.state.currentNotes.generator
      generator.notes = notes // replace notes with the new set generated
      generator.notesPerColumn = this.state.notesPerColumn
    } else {
      generator = new RandomNotes(notes, {
        smoothness: 6,
        notes: this.state.notesPerColumn,
        hands: 1,
      })
    }

    // create a test melody
    let list = new NoteList([], { generator })
    list.fillBuffer(this.state.notesPerMelody)

    if (this.state.melodyDirection == "asc") {
      console.warn("sorted asc")
      list.sort((rowA, rowB) => parseNote(rowA[0]) - parseNote(rowB[0]))
    }

    if (this.state.melodyDirection == "desc") {
      console.warn("sorted desc")
      list.sort((rowA, rowB) => parseNote(rowB[0]) - parseNote(rowA[0]))
    }

    this.props.midiOutput.playNoteList(list).then(() => {
      this.setState({ playing: false })
    })

    this.setState({
      playing: true,
      currentNotes: list
    })
  }

  render() {
    let locked = this.state.playing || this.state.locked || false

    let repeatButton, firstToggle
    if (this.state.currentNotes) {
      repeatButton = <button disabled={locked} onClick={(e) => {
        e.preventDefault()
        this.playMelody()
      }}>{t("melody.repeat")}</button>

      firstToggle = <details>
        <summary>{t("melody.first_note")}</summary>
        {this.state.currentNotes[0].map(note => noteLabel(note)).join(" ")}
      </details>
    }

    let ranges = [
      {
        name: "singing",
        label: t("melody.range.singing"),
        range: ["C4", "C6"]
      },
      ...STAVES.filter(s => s.mode == "notes")
    ]


    let page = <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
      <details className={styles.instructions}>
        <summary>{t("melody.how")}</summary>
        <p>{t("melody.instructions")}</p>
      </details>
      <div className={styles.stat_controls}>
        {repeatButton}
        <button disabled={locked} onClick={(e) => {
          e.preventDefault()
          this.pushMelody()
        }}>{t("melody.new")}</button>
        {firstToggle}

        <strong>{this.state.statusMessage}</strong>

        <div className={styles.stats_row}>
          <div className={sharedStyles.stat_container}>
            <div className={sharedStyles.value}>{this.state.successes}</div>
            <div className={sharedStyles.label}>{t("melody.melodies")}</div>
          </div>
        </div>
      </div>

      <fieldset>
        <legend>{t("melody.notes_per_melody")}</legend>
        <div
          className={parentStyles.slider_group}
          onDoubleClick={() => this.setNotesPerMelody(3)}
        >
          <Slider
            min={2}
            max={8}
            defaultValue={3}
            onChange={this.setNotesPerMelody}
            value={this.state.notesPerMelody} />
          <code>{this.state.notesPerMelody}</code>
        </div>

        <span className={styles.spacer}></span>

        <label>
          <input
            type="checkbox"
            checked={this.state.continuousMelody}
            onChange={e => {
              this.setState({continuousMelody: e.target.checked})
            }} />

          <span className="label">{t("melody.continuous")}</span>
        </label>
      </fieldset>

      <fieldset>
        <legend>{t("melody.notes_per_column")}</legend>
        <div
          className={parentStyles.slider_group}
          onDoubleClick={() => this.setState({ notesPerColumn: 1 })}
        >
          <Slider
            min={1}
            max={4}
            defaultValue={1}
            onChange={(value) => {
              this.setState({ notesPerColumn: value })
            }}
            value={this.state.notesPerColumn} />
          <code>{this.state.notesPerColumn}</code>
        </div>
      </fieldset>

      <fieldset className={parentStyles.range_picker}>
        <legend>{t("melody.range")}</legend>
        {ranges.map(r => {
          return <button
            className={classNames({
              [parentStyles.active]: r.range.join(",") == this.state.melodyRange.join(",")
            })}
            onClick={e => {
              e.preventDefault();
              this.setState({
                melodyRange: r.range
              })
            }}
            key={r.name}>{r.label || t(`staff.${r.name}`)}</button>
        })}
        <span className={parentStyles.current_range}>
          {this.state.melodyRange.map(note => noteLabel(note)).join(" – ")}
        </span>
      </fieldset>

      <fieldset>
        <legend>{t("melody.direction")}</legend>
        <Select
          value={this.state.melodyDirection}
          onChange={(val) => {
            this.setState({
              melodyDirection: val
            })
          }}
          options={["any", "asc", "desc"].map(value => ({
            name: t(`melody.direction.${value}`), value
          }))}
      />

      </fieldset>

      <fieldset>
        <legend>{t("melody.scale")}</legend>
        {this.renderScalePicker()}
      </fieldset>
    </div>

    return <div className={styles.melody_playback_exercise}>
      <div className={parentStyles.exercise_header}>
        {this.props.toggleSidebarButton}
        <h1 className={parentStyles.exercise_label}>{t("melody.title")}</h1>
      </div>
      {page}
      {this.renderKeyboard()}
    </div>
  }

  renderScalePicker() {
    if (!this.props.midi) {
      return;
    }

    return <label>
      <Select
        value={this.state.melodyScaleRoot}
        onChange={(val) => this.setState({ melodyScaleRoot: val})}
        options={[
          { name: t("melody.random_scale"), value: "random"},
          ...MelodyPlaybackExercise.ROOTS.map((r) => ({ name: t("key.major", { key: noteLabel(r) }), value: r }))
        ]}/>
    </label>
  }

  keyboardPressNote(note) {
    if (this.props.midiOutput) {
      this.props.midiOutput.noteOn(parseNote(note), 100)
    }

    this.pressNote(note)
  }

  keyboardReleaseNote(note) {
    if (this.props.midiOutput) {
      this.props.midiOutput.noteOff(parseNote(note))
    }

    this.releaseNote(note)
  }

  pressNote(note) {
    this.setState({
      keyboardHeldNotes: {
        ...this.state.keyboardHeldNotes,
        [note]: true
      }
    })

    this.pressedNotes = this.pressedNotes || {}

    let newColumn = Object.keys(this.pressedNotes) == 0

    if (newColumn) {
      this.state.noteHistory.push([note])
    } else {
      this.state.noteHistory[this.state.noteHistory.length - 1].push(note)
    }

    this.pressedNotes[note] = this.pressedNotes[note] || 0
    this.pressedNotes[note] += 1
  }

  releaseNote(note) {
      if (!this.pressedNotes) { return }
      if (!this.pressedNotes[note]) { return }
      this.pressedNotes[note] -= 1

      if (this.pressedNotes[note] < 1) {
        delete this.pressedNotes[note]
      }

      if (Object.keys(this.pressedNotes).length == 0) {
        this.checkForMatch()
      }

    this.setState({
      keyboardHeldNotes: {
        ...this.state.keyboardHeldNotes,
        [note]: false
      }
    })
  }

  renderKeyboard() {
    return <Keyboard
      lower={this.state.melodyRange[0]}
      upper={this.state.melodyRange[1]}
      heldNotes={this.state.keyboardHeldNotes}
      midiOutput={this.props.midiOutput}
      className={styles.keyboard}
      onKeyDown={this.keyboardPressNote}
      onKeyUp={this.keyboardReleaseNote} />
  }
}
