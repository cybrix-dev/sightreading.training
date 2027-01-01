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

import ExerciseLayout from "st/components/exercise_layout"
import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import LayoutSettings from "st/components/layout_settings"
import EarTrainingSettings, {SettingsGroup} from "st/components/ear_training/settings_panel"

import {setTitle} from "st/globals"
import {t} from "st/i18n"
import {noteLabel} from "st/note_labels"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"

import parentStyles from "../pages/ear_training_page.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import sharedStyles from "st/components/shared.module.css"

export default class MelodyPlaybackExercise extends React.Component {
  static exerciseName = "Melody Playback"
  static exerciseId = "melody_playback"

  static ROOTS = [
    "C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"
  ]

  constructor(props) {
    super(props)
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
      showComputerKeys: loadShowComputerKeys(),
    }

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.playNext(),
      next: () => this.state.playing || this.state.locked || this.pushMelody(),
    }

    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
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

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  render() {
    return <ExerciseLayout
      className={parentStyles.ear_training_page}
      title={<strong>{t("melody.title")}</strong>}
      headerEnd={<div className={sharedStyles.stat_container}>
        <div className={sharedStyles.value}>{this.state.successes}</div>
        <div className={sharedStyles.label}>{t("melody.melodies")}</div>
      </div>}
      toolbar={this.renderToolbar()}
      keyboard={this.renderKeyboard()}
      renderSettings={close => this.renderSettings(close)}
    >
      <div className={parentStyles.card}>
        <strong className={parentStyles.status} role="status">{this.state.statusMessage}</strong>

        {this.state.currentNotes && <details>
          <summary>{t("melody.first_note")}</summary>
          <div className={parentStyles.solution}>
            {this.state.currentNotes[0].map(note => noteLabel(note)).join(" ")}
          </div>
        </details>}

        <details className={parentStyles.instructions}>
          <summary>{t("melody.how")}</summary>
          <p>{t("melody.instructions")}</p>
        </details>
      </div>
    </ExerciseLayout>
  }

  renderToolbar() {
    let locked = !!(this.state.playing || this.state.locked)

    // the one that's usually next stands out
    return <div className={parentStyles.buttons}>
      {this.state.currentNotes && <button
        type="button"
        disabled={locked}
        onClick={() => this.playMelody()}>{t("melody.repeat")}</button>}
      <button
        type="button"
        className={this.state.currentNotes ? "outline" : undefined}
        disabled={locked}
        onClick={() => this.pushMelody()}>{t("melody.new")}</button>
    </div>
  }

  renderSettings(close) {
    let ranges = [
      {
        name: "singing",
        label: t("melody.range.singing"),
        range: ["C4", "C6"]
      },
      ...STAVES.filter(s => s.mode == "notes")
    ]

    let slider = (name, min, max, defaultValue) => <div
      className={parentStyles.slider_row}
      onDoubleClick={() => this.setState({ [name]: defaultValue })}
    >
      <Slider
        min={min}
        max={max}
        defaultValue={defaultValue}
        onChange={value => this.setState({ [name]: value })}
        value={this.state[name]} />
      <code>{this.state[name]}</code>
    </div>

    return <EarTrainingSettings close={close}>
      <SettingsGroup title={t("melody.notes_per_melody")}>
        {slider("notesPerMelody", 2, 8, 3)}
        <label className={classNames(settingsPanelStyles.checkbox_row, parentStyles.checkbox)}>
          <input
            type="checkbox"
            checked={this.state.continuousMelody}
            onChange={e => this.setState({ continuousMelody: e.target.checked })} />
          {" "}
          {t("melody.continuous")}
        </label>
      </SettingsGroup>

      <SettingsGroup title={t("melody.notes_per_column")}>
        {slider("notesPerColumn", 1, 4, 1)}
      </SettingsGroup>

      <SettingsGroup
        title={t("melody.range")}
        hint={this.state.melodyRange.map(note => noteLabel(note)).join(" – ")}
      >
        <div className={settingsPanelStyles.button_group}>
          {ranges.map(({name, label, range}) => <button
            key={name}
            type="button"
            className={classNames(settingsPanelStyles.toggle_option, {
              [settingsPanelStyles.active]: range.join(",") == this.state.melodyRange.join(",")
            })}
            onClick={() => this.setState({ melodyRange: range })}>
            {label || t(`staff.${name}`)}
          </button>)}
        </div>
      </SettingsGroup>

      <SettingsGroup title={t("melody.direction")}>
        <Select
          className={parentStyles.select}
          value={this.state.melodyDirection}
          onChange={melodyDirection => this.setState({ melodyDirection })}
          options={["any", "asc", "desc"].map(value => ({
            name: t(`melody.direction.${value}`), value
          }))} />
      </SettingsGroup>

      <SettingsGroup title={t("melody.scale")}>
        <Select
          className={parentStyles.select}
          value={this.state.melodyScaleRoot}
          onChange={melodyScaleRoot => this.setState({ melodyScaleRoot })}
          options={[
            { name: t("melody.random_scale"), value: "random"},
            ...MelodyPlaybackExercise.ROOTS.map(root => ({
              name: t("key.major", { key: noteLabel(root) }), value: root
            }))
          ]} />
      </SettingsGroup>

      <LayoutSettings />

      <KeyboardSettings
        showComputerKeys={this.state.showComputerKeys}
        setShowComputerKeys={this.setShowComputerKeys} />
    </EarTrainingSettings>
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
      showComputerKeys={this.state.showComputerKeys}
      onKeyDown={this.keyboardPressNote}
      onKeyUp={this.keyboardReleaseNote} />
  }
}
