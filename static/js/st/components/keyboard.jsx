
import * as React from "react"
import classNames from "classnames"

import {parseNote, noteName, LETTER_OFFSETS} from "st/music"
import {noteLabel} from "st/note_labels"
import {
  noteForKey, keysForNote, computerKeyLabel, loadKeyboardLayout, loadShowComputerKeys
} from "st/keyboard_input"
import * as types from "prop-types"

import styles from "./keyboard.module.css"

// the computer keys are needed for typing in these
const TEXT_INPUTS = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"])'

export default class Keyboard extends React.PureComponent {
  static propTypes = {
    lower: types.oneOfType([types.string, types.number]),
    upper: types.oneOfType([types.string, types.number]),
    heldNotes: types.object,
    className: types.string,
    showComputerKeys: types.bool, // uses the saved setting by default
    computerKeysRoot: types.string, // the note of the first key on the computer keyboard
  }

  static defaultProps = {
    computerKeysRoot: "C5",
  }

  defaultLower = "C5"
  defaultUpper = "B6"

  constructor(props) {
    super(props);
    this.state = {
      // used for showing :active effect on keys when using touch device
      activeNotes: {},
      layoutLoaded: false,
    }
    this.savedShowComputerKeys = loadShowComputerKeys()
    this.heldKeyboardKeys = {} // event.code to the note it has started
    this.activeTouches = {}

    this.onMouseDown = this.onMouseDown.bind(this)
    this.onTouchStart = this.onTouchStart.bind(this)
    this.onTouchEnd = this.onTouchEnd.bind(this)
  }

  isBlack(pitch) {
    return LETTER_OFFSETS[pitch % 12] === undefined;
  }

  isC(pitch) {
    return LETTER_OFFSETS[pitch % 12] === 0;
  }

  componentDidMount() {
    this.mounted = true
    loadKeyboardLayout().then(layout => {
      if (this.mounted) {
        this.setState({ layout, layoutLoaded: true })
      }
    })

    this.downListener = event => {
      if (event.shiftKey || event.altKey || event.ctrlKey) {
        return
      }

      if (event.target.matches(TEXT_INPUTS)) {
        return
      }

      const note = noteForKey(this.props.computerKeysRoot, event.code)

      if (!note) {
        return
      }

      // a select that was used last would jump to the option with that letter
      if (event.target.matches("select")) {
        event.preventDefault()
      }

      // held keys repeat the event
      if (this.heldKeyboardKeys[event.code]) {
        return
      }

      // some notes have two keys
      const playing = this.isHeldByKeyboard(note)
      this.heldKeyboardKeys[event.code] = note

      if (!playing) {
        this.triggerNoteDown(note, event.timeStamp)
      }
    }

    this.upListener = event => {
      // the root might have changed since the key was pressed
      const note = this.heldKeyboardKeys[event.code]
      delete this.heldKeyboardKeys[event.code]

      if (note && !this.isHeldByKeyboard(note)) {
        this.triggerNoteUp(note, event.timeStamp)
      }
    }

    window.addEventListener("keydown", this.downListener)
    window.addEventListener("keyup", this.upListener)
  }

  componentWillUnmount() {
    this.mounted = false
    window.removeEventListener("keydown", this.downListener)
    window.removeEventListener("keyup", this.upListener)
  }

  isHeldByKeyboard(note) {
    return Object.values(this.heldKeyboardKeys).includes(note)
  }

  // time: of the event, like performance.now()
  triggerNoteDown(note, time) {
    if (this.props.onKeyDown) {
      this.props.onKeyDown(note, time);
    }

    if (this.props.midiOutput) {
      this.props.midiOutput.noteOn(parseNote(note), 100)
    }
  }

  triggerNoteUp(note, time) {
    if (this.props.onKeyUp) {
      this.props.onKeyUp(note, time);
    }

    if (this.props.midiOutput) {
      this.props.midiOutput.noteOff(parseNote(note), 100)
    }
  }

  onTouchStart(e) {
    let note = e.target.dataset.note;

    this.setState((s) => ({
      activeNotes: Object.assign({}, s.activeNotes, { [note]: true })
    }))

    for (let i = 0; i < e.changedTouches.length; i++) {
      let touch = e.changedTouches[i]
      this.activeTouches[note] = touch.identifier
    }

    this.triggerNoteDown(note, e.timeStamp)
  }

  onTouchEnd(e) {
    e.preventDefault()

    for (let i = 0; i < e.changedTouches.length; i++) {
      let touch = e.changedTouches[i]
      for (let [note, tid] of Object.entries(this.activeTouches)) {
        if (tid == touch.identifier) {
          delete this.activeTouches[note]

          this.setState((s) => {
            let activeNotes = Object.assign({}, s.activeNotes)
            delete activeNotes[note]
            return { activeNotes }
          })

          this.triggerNoteUp(note, e.timeStamp)
        }
      }
    }
  }

  onMouseDown(e) {
    e.preventDefault();
    let note = e.target.dataset.note;
    this.triggerNoteDown(note, e.timeStamp)

    if (this.props.onKeyUp) {
      let onUp = e => {
        e.preventDefault();
        this.triggerNoteUp(note, e.timeStamp)

        document.removeEventListener("mouseup", onUp);
      }

      document.addEventListener("mouseup", onUp);
    }
  }

  render() {
    let keys = [];
    let lower = this.props.lower || this.defaultLower;
    let upper = this.props.upper || this.defaultUpper;

    if (typeof lower == "string") {
      lower = parseNote(lower);
    }

    if (typeof upper == "string") {
      upper = parseNote(upper);
    }

    if (lower >= upper) {
      throw "lower must be less than upper for keyboard";
    }

    for (let pitch = lower; pitch <= upper; pitch++) {
      let black = this.isBlack(pitch);
      let name = noteName(pitch);


      let classes = classNames(styles.key, {
        [styles.labeled]: this.isC(pitch),
        [styles.white]: !black,
        [styles.black]: black,
        [styles.held]: this.props.heldNotes && this.props.heldNotes[name],
        [styles.active]: this.state.activeNotes[name]
      })

      keys.push(<div key={pitch} className={styles.key_wrapper}>
        <div
          onMouseDown={this.onMouseDown}
          onTouchStart={this.onTouchStart}
          onTouchEnd={this.onTouchEnd}
          data-note={name}
          data-label={noteLabel(name)}
          className={classes}>{this.renderComputerKeys(name)}</div>
      </div>)
    }

    return <div className={classNames(styles.keyboard, "keyboard", this.props.className)}>{keys}</div>
  }

  // the keys on the computer keyboard that play the note
  renderComputerKeys(note) {
    if (!(this.props.showComputerKeys ?? this.savedShowComputerKeys)) { return }
    if (!this.state.layoutLoaded) { return }

    let codes = keysForNote(this.props.computerKeysRoot, note)
    if (!codes.length) { return }

    return <span className={styles.computer_keys}>
      {codes.map(code => <kbd key={code}>{computerKeyLabel(code, this.state.layout)}</kbd>)}
    </span>
  }

}
