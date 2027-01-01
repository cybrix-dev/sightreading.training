import * as React from "react"

import {setTitle} from "st/globals"
import {t} from "st/i18n"
import {trigger} from "st/events"

import ExerciseLayout from "st/components/exercise_layout"
import Hotkeys from "st/components/hotkeys"
import MidiButton from "st/components/midi_button"
import EarTrainingSettings from "st/components/ear_training/settings_panel"
import LayoutSettings from "st/components/layout_settings"
import MelodyRecognitionExercise from "st/components/ear_training/melody_recognition_exercise"
import MelodyPlaybackExercise from "st/components/ear_training/melody_playback_exercise"

import styles from "./ear_training_page.module.css"

const EXERCISES = {
  melody_recognition: MelodyRecognitionExercise,
  melody_playback: MelodyPlaybackExercise,
}

export default class EarTrainingPage extends React.Component {
  constructor(props) {
    super(props)

    this.exerciseRef = React.createRef()

    // the same as the buttons of a midi keyboard
    this.keyMap = {
      " ": event => {
        // it scrolls the page otherwise
        event.preventDefault()
        this.midiButtons?.play()
      },
      "right": () => this.midiButtons?.next(),
      "esc": event => {
        // true if there was something to stop, nothing else happens then
        if (this.midiButtons?.stop?.()) { event.preventDefault() }
      },
    }
  }

  componentDidMount() {
    setTitle(t("nav.ear_training"))
  }

  onMidiMessage(message) {
    // not every exercise can be played
    this.exerciseRef.current?.onMidiMessage?.(message)
  }

  // see st/midi_buttons
  get midiButtons() {
    return this.exerciseRef.current?.midiButtons
  }

  render() {
    if (!this.props.midiOutput) {
      return this.renderIntro()
    }

    let Exercise = EXERCISES[this.props.exercise]
    if (!Exercise) {
      throw new Error(`Unknown exercise: ${this.props.exercise}`)
    }

    // the keys are first so that the layout knows if escape has stopped something
    return <>
      <Hotkeys keyMap={this.keyMap} />
      <Exercise
        ref={this.exerciseRef}
        midi={this.props.midi}
        midiOutput={this.props.midiOutput} />
    </>
  }

  renderIntro() {
    return <ExerciseLayout
      className={styles.ear_training_page}
      title={<strong>{t("nav.ear_training")}</strong>}
      renderSettings={close => <EarTrainingSettings close={close}>
        <LayoutSettings />
      </EarTrainingSettings>}
    >
      <div className={styles.card}>
        <h3>{t("ear.no_output")}</h3>
        <p>{t("ear.no_output_details")}</p>

        <MidiButton
          midiInput={this.props.midiOutput}
          pickMidi={() => trigger(this, "pickMidi")} />
      </div>
    </ExerciseLayout>
  }
}
