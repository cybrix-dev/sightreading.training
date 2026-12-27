
import * as React from "react"

import {t} from "st/i18n"

import styles from "./midi_button.module.css"

export default function MidiButton(props) {
  return <button
    onClick={(e) => {
      e.preventDefault()
      props.pickMidi()
    }}
    className={styles.midi_button}>
      <div>
        <img src="/static/svg/midi.svg" alt="MIDI" />
        <span className={styles.current_input_name}>
          {props.midiInput ? props.midiInput.name : t("midi.select_device")}
        </span>
      </div>
  </button>
}

