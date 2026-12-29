import * as React from "react"
import classNames from "classnames"
import * as types from "prop-types"
import {Link} from "react-router-dom"

import {t} from "st/i18n"
import Lightbox from "st/components/lightbox"
import MidiSelector from "st/components/midi_selector"
import MidiInstrumentPicker from "st/components/midi_instrument_picker"
import MidiButtonSettings from "st/components/midi_button_settings"
import Select from "st/components/select"
import {MidiChannel} from "st/midi"
import styles from "./device_picker_lightbox.module.css"

export default class DevicePickerLightbox extends Lightbox {
  static className = styles.device_picker_lightbox

  static propTypes = {
    midi: types.object,
    midiButtons: types.object.isRequired, // see st/midi_buttons
  }

  constructor(props) {
    super(props)
    this.state = {
      selectedInput: this.props.selectedInputIdx,
      selectedOutput: this.props.selectedOutputIdx,
      outputDeviceType: this.props.selectedOutputDeviceType,
      forwardMidi: this.props.forwardMidi || false,
    }

    this.instrumentPickerRef = React.createRef()
    this.buttonSettingsRef = React.createRef()
  }

  midiConfiguration() {
    let instrumentPicker = this.instrumentPickerRef.current

    return {
      forwardMidi: this.state.forwardMidi,
      inputIdx: this.state.selectedInput,
      outputIdx: instrumentPicker ? instrumentPicker.getSelectedIdx() : null,
      outputChannel: instrumentPicker ? instrumentPicker.getCurrentChannel() : null,
      outputDeviceType: this.state.outputDeviceType,
      // they can only be changed with midi
      midiButtons: this.buttonSettingsRef.current?.getControllers() ?? this.props.midiButtons,
    }
  }

  midiInputs() {
    if (!this.props.midi) return []
    return [...this.props.midi.inputs.values()]
  }

  renderOutputPicker() {
    let outputDetails

    if (this.state.outputDeviceType == "midi") {
      let channel = this.props.selectedOutputChannel

      // don't let sample output go into midi picker
      if (!(channel instanceof MidiChannel)) {
        channel = null
      }

      outputDetails = <MidiInstrumentPicker
        midi={this.props.midi}
        defaultChannel={channel}
        ref={this.instrumentPickerRef}
      />
    }

    let devices = [
      {value: "internal", name: t("midi.output.internal")},
      {value: "none", name: t("midi.output.none")},
    ]

    if (this.props.midi) {
      devices.push({value: "midi", name: t("midi.output.midi")})
    }

    return <section>
      <h4>{t("midi.select_output")}</h4>
      <p>{t("midi.output_details")}</p>
      <div className={classNames(styles.input_row, styles.device_type_picker)}>
        <span className={styles.label}>{t("midi.output_type")}</span>
        {" "}
        <Select
          value={this.state.outputDeviceType}
          onChange={(value) => this.setState({outputDeviceType: value})}
          options={devices}
        />
      </div>

      {outputDetails}
    </section>
  }

  renderContent() {
    let midiSetup

    if (this.props.midi) {
      midiSetup = <div>
        <h4>{t("midi.select_input")}</h4>
        <p>{t("midi.input_details")}</p>

        <MidiSelector
          defaultIdx={this.state.selectedInput}
          onChange={idx => this.setState({ selectedInput: idx })}
          midiOptions={this.midiInputs()} />
        <div className={styles.input_row}>
          <label>
            <input
              onChange={e => this.setState({forwardMidi: e.target.checked })}
              type="checkbox" checked={this.state.forwardMidi}
            />
            {" "}
            <span className={styles.label}>{t("midi.forward")}</span>
          </label>
        </div>
      </div>
    } else {
      midiSetup = <div>
        <h4>{t("midi.select_input")}</h4>
        <p><strong>{t("midi.not_supported")}</strong> {t("midi.not_supported_details")}</p>
      </div>

    }

    return <div>
      <h2>{t("midi.setup")}</h2>

      {midiSetup}
      {this.renderOutputPicker()}

      {this.props.midi && <MidiButtonSettings
        ref={this.buttonSettingsRef}
        midi={this.props.midi}
        defaultControllers={this.props.midiButtons} />}

      <p>
        <button onClick={this.close.bind(this)}>{t("midi.save")}</button>
      </p>

      {this.props.midi ?
        <p className={styles.monitor_link}>
          {t("midi.nothing")}
          {" "}
          <Link to="/midi-monitor" onClick={() => this.close()}>{t("midi.open_monitor")}</Link>
        </p> : null}
    </div>
  }

}
