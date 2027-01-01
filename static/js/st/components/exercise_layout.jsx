import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import {TransitionGroup, CSSTransition} from "react-transition-group"

import {t} from "st/i18n"

import sharedStyles from "st/components/shared.module.css"
import styles from "./exercise_layout.module.css"

// the settings are open at first unless there'd be no room left for the exercise
const MIN_WIDTH_FOR_SETTINGS = 700

// What the pages for practicing have in common: settings on the left, a keyboard at
// the bottom, and the exercise in between with a header above and a toolbar below
export default class ExerciseLayout extends React.Component {
  static propTypes = {
    className: types.string,
    children: types.node,

    title: types.node, // next to the buttons in the header
    toolbar: types.node,
    keyboard: types.node, // there's a button for hiding it if there is one

    stats: types.shape({
      streak: types.number.isRequired,
      hits: types.number.isRequired,
      misses: types.number.isRequired,
    }),
    onShowStats: types.func,
    statsTitle: types.string, // what's counted, if it isn't clear

    renderSettings: types.func, // gets a function for closing them
  }

  constructor(props) {
    super(props)

    this.toggleSettings = this.toggleSettings.bind(this)
    this.toggleKeyboard = this.toggleKeyboard.bind(this)
    this.onKeyDown = this.onKeyDown.bind(this)

    this.state = {
      settingsOpen: window.innerWidth >= MIN_WIDTH_FOR_SETTINGS,
      keyboardOpen: true,
      // only the exercise, the toolbar and the keyboard are left
      focus: false,
    }
  }

  componentDidMount() {
    window.addEventListener("keydown", this.onKeyDown)
  }

  componentWillUnmount() {
    window.removeEventListener("keydown", this.onKeyDown)
    document.documentElement.classList.remove("focus_mode")
  }

  // The pages are first because their listeners are added before this one. They prevent the
  // default if there was something to stop
  onKeyDown(event) {
    if (event.key != "Escape" || event.defaultPrevented || !this.state.focus) { return }
    if (document.querySelector("dialog[open]")) { return }

    this.setFocus(false)
  }

  setFocus(focus) {
    // the header of the app is hidden too, it isn't part of this
    document.documentElement.classList.toggle("focus_mode", focus)
    this.setState({ focus })
  }

  toggleSettings() {
    this.setState(({settingsOpen}) => ({ settingsOpen: !settingsOpen }))
  }

  toggleKeyboard() {
    this.setState(({keyboardOpen}) => ({ keyboardOpen: !keyboardOpen }))
  }

  render() {
    let {className, children, toolbar, keyboard, renderSettings} = this.props
    let {settingsOpen, keyboardOpen, focus} = this.state

    let showSettings = settingsOpen && !focus

    // settings_open and keyboard_open are global, they also move the keyboard
    return <div
      className={classNames(styles.exercise_layout, className, {
        [styles.focus]: focus,
        keyboard_open: !!keyboard && keyboardOpen,
        settings_open: showSettings,
      })}>
      <div className={styles.workspace}>
        <div className={styles.workspace_wrapper}>
          {this.renderHeader()}
          {children}
          <div className={styles.toolbar}>{toolbar}</div>
        </div>
      </div>

      {keyboardOpen && keyboard}

      <TransitionGroup>
        {showSettings && renderSettings &&
          <CSSTransition classNames="slide_right" timeout={{enter: 200, exit: 100}}>
            {renderSettings(this.toggleSettings)}
          </CSSTransition>}
      </TransitionGroup>

      {this.renderCornerButton()}
    </div>
  }

  // in the corner above the keyboard, it's the only way back from the focus without a keyboard
  renderCornerButton() {
    let {keyboardOpen, focus} = this.state

    if (focus) {
      return <button
        key="focus"
        type="button"
        onClick={() => this.setFocus(false)}
        className={styles.corner_button}>
        {t("practice.exit_focus")}
      </button>
    }

    return this.props.keyboard && <button
      key="keyboard"
      type="button"
      onClick={this.toggleKeyboard}
      className={styles.corner_button}>
      {keyboardOpen ? t("practice.hide_keyboard") : t("practice.show_keyboard")}
    </button>
  }

  renderHeader() {
    let {stats, onShowStats, statsTitle} = this.props

    let stat = (label, value, onClick) =>
      <div className={sharedStyles.stat_container} onClick={onClick}>
        <div className={sharedStyles.value}>{value}</div>
        <div className={sharedStyles.label}>{label}</div>
      </div>

    return <div className={styles.header}>
      <div className={styles.header_buttons}>
        <button type="button" onClick={this.toggleSettings} className="settings_toggle">
          {t("practice.configure")}
        </button>
        {" "}
        <button type="button" title={t("practice.focus_hint")} onClick={() => this.setFocus(true)}>
          {t("practice.focus")}
        </button>
      </div>

      <div className={styles.title}>{this.props.title}</div>

      {stats && <div className={styles.stats} title={statsTitle}>
        {stats.streak > 0 && stat(t("practice.streak"), stats.streak)}
        {stat(t("practice.hits"), stats.hits, onShowStats)}
        {stat(t("practice.misses"), stats.misses, onShowStats)}
      </div>}
    </div>
  }
}
