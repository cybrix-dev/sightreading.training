import * as React from "react"
import styles from "./midi_instrument_picker.module.css"

import MidiSelector from "st/components/midi_selector"
import Slider from "st/components/slider"
import Select from "st/components/select"

import {MidiChannel} from "st/midi"

import * as types from "prop-types"

import {t} from "st/i18n"

// program numbers of General MIDI
const INSTRUMENTS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 100]

export default class MidiInstrumentPicker extends React.PureComponent {
  static propTypes = {
    midi: types.object.isRequired,
    defaultChannel: types.object,
  }

  constructor(props) {
    super(props)
    this.state = {
      outputIdx: null,
      outChannel: 0,
      outInstrument: 0,
    }

    let c = this.props.defaultChannel
    if (c) {
      this.state.outChannel = c.channel
      this.state.outInstrument = c.lastProgramNumber
      this.midiOutputs().map((output, idx) => {
        if (output == c.output) {
          this.state.outputIdx = idx
        }
      })
    }
  }

  render() {
    return <div className={styles.midi_instrument_picker_component}>
      <div className={styles.midi_options}>
        <label onDoubleClick={() => this.setState({ outChannel: 0 })}>
          <span>{t("midi.channel")}</span>
          <Slider
            min={1}
            max={16}
            defaultValue={1}
            onChange={(value) => {
              this.setState({outChannel: value - 1})
            }}
            value={this.state.outChannel + 1} />
          <span>{this.state.outChannel + 1}</span>
        </label>
        <label>
          <span>{t("midi.instrument")}</span>
          <Select
            className={styles.select_component}
            value={this.state.outInstrument}
            onChange={v => this.setState({ outInstrument: v})}
            options={INSTRUMENTS.map(value => ({ name: t(`instrument.${value}`), value }))}/>
        </label>
      </div>

      <MidiSelector
        defaultIdx={this.state.outputIdx}
        onChange={idx => this.setState({ outputIdx: idx })}
        midiOptions={this.midiOutputs()} />

      <div className={styles.midi_instrument_test_buttons}>
        <button
          onClick={e => {
            e.preventDefault()
            this.getCurrentChannel().testNote()
          }}
          disabled={this.state.outputIdx == null}>{t("midi.test_note")}</button>
      </div>
    </div>
  }

  getCurrentChannel() {
    if (this.state.outputIdx == null || this.state.outInstrument == null) {
      return null
    }

    let output = this.midiOutputs()[this.state.outputIdx]
    let channel = new MidiChannel(output, this.state.outChannel)
    channel.setInstrument(this.state.outInstrument)
    return channel
  }

  getSelectedIdx() {
    return this.state.outputIdx
  }

  midiOutputs() {
    if (!this.props.midi) return []
    return [...this.props.midi.outputs.values()]
  }

}
