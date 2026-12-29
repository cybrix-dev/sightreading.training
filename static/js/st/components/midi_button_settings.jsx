import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {MIDI_BUTTONS, MAX_CONTROLLER, parseController, parseButton, assignController, assignText} from "st/midi_buttons"
import {t} from "st/i18n"

import styles from "./midi_button_settings.module.css"

// how long a button lights up after it was pressed
const PRESSED_TIME = 600

// Sets the controllers for the buttons of the midi keyboard, by pressing them or with their
// numbers. The result can be read with getControllers
export default class MidiButtonSettings extends React.PureComponent {
  static propTypes = {
    midi: types.object.isRequired,
    defaultControllers: types.object.isRequired, // see st/midi_buttons
  }

  constructor(props) {
    super(props)

    this.state = {
      controllers: props.defaultControllers,
      learning: null, // the button that's waiting to be pressed
      typed: null, // { button, text } while a number is changed, it might not be complete
      pressed: null,
    }

    this.inputs = new Set() // the ones it listens to
    this.listen = this.listen.bind(this)
    this.onMidiMessage = this.onMidiMessage.bind(this)
    this.applyTyped = this.applyTyped.bind(this)
  }

  componentDidMount() {
    this.listen()
    // devices can be connected while this is open
    this.props.midi.addEventListener("statechange", this.listen)
  }

  componentWillUnmount() {
    this.props.midi.removeEventListener("statechange", this.listen)
    this.inputs.forEach(input => input.removeEventListener("midimessage", this.onMidiMessage))
    clearTimeout(this.pressedTimeout)
  }

  // the buttons might use another input than the keys
  listen() {
    for (let input of this.props.midi.inputs.values()) {
      this.inputs.add(input)
      input.addEventListener("midimessage", this.onMidiMessage)
    }
  }

  onMidiMessage(message) {
    let {controller, value} = parseController(message) || {}

    // it's 0 when the button is released
    if (!value) { return }

    this.setState(({controllers, learning}) => {
      if (learning) {
        controllers = assignController(controllers, learning, controller)
      }

      return {
        controllers,
        learning: null,
        pressed: parseButton(controllers, message)?.button,
      }
    })

    clearTimeout(this.pressedTimeout)
    this.pressedTimeout = setTimeout(() => this.setState({ pressed: null }), PRESSED_TIME)
  }

  // also with a number that's still being typed
  getControllers() {
    let {controllers, typed} = this.state
    return typed ? assignText(controllers, typed.button, typed.text) : controllers
  }

  applyTyped() {
    this.setState({ controllers: this.getControllers(), typed: null })
  }

  render() {
    return <section>
      <h4>{t("midi.buttons")}</h4>
      <p>{t("midi.buttons_details")}</p>
      <ul className={styles.midi_buttons}>
        {MIDI_BUTTONS.map(button => this.renderButton(button))}
      </ul>
    </section>
  }

  renderButton(button) {
    let {controllers, learning, typed, pressed} = this.state
    let isLearning = learning == button

    return <li key={button} className={classNames({ [styles.pressed]: pressed == button })}>
      <label>
        <span className={styles.name}>{t(`midi.button.${button}`)}</span>
        <input
          type="number"
          min={0}
          max={MAX_CONTROLLER}
          title={t("midi.controller")}
          value={typed?.button == button ? typed.text : controllers[button] ?? ""}
          onChange={e => this.setState({ typed: { button, text: e.target.value } })}
          onBlur={this.applyTyped} />
      </label>
      <button
        type="button"
        className={classNames({ outline: !isLearning })}
        aria-pressed={isLearning}
        onClick={() => this.setState({ learning: isLearning ? null : button })}
      >{isLearning ? t("midi.learning") : t("midi.learn")}</button>
    </li>
  }
}
