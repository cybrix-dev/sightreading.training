import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import NoSleep from "nosleep.js"
import {TransitionGroup, CSSTransition} from "react-transition-group"

import {isMobile} from "st/browser"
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
    keepToolbar: types.bool, // it's needed for the exercise, fullscreen hides it otherwise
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

    this.container = React.createRef()
    this.toggleSettings = this.toggleSettings.bind(this)
    this.toggleKeyboard = this.toggleKeyboard.bind(this)
    this.toggleFullscreen = this.toggleFullscreen.bind(this)
    this.onFullscreenChange = this.onFullscreenChange.bind(this)

    this.state = {
      settingsOpen: window.innerWidth >= MIN_WIDTH_FOR_SETTINGS,
      keyboardOpen: true,
      fullscreen: false,
    }
  }

  componentDidMount() {
    document.addEventListener("webkitfullscreenchange", this.onFullscreenChange)
  }

  componentWillUnmount() {
    document.removeEventListener("webkitfullscreenchange", this.onFullscreenChange)

    if (this.nosleep && this.state.fullscreen) {
      this.nosleep.disable()
    }
  }

  onFullscreenChange() {
    if (document.webkitIsFullScreen) {
      if (isMobile()) {
        this.nosleep = this.nosleep || new NoSleep()
        this.nosleep.enable()
      }
    } else {
      if (this.nosleep) {
        this.nosleep.disable()
      }
    }

    this.setState({ fullscreen: document.webkitIsFullScreen })
  }

  toggleFullscreen() {
    let el = this.container.current
    if (el.webkitRequestFullscreen) {
      if (this.state.fullscreen) {
        document.webkitExitFullscreen()
        return
      }

      el.webkitRequestFullscreen()
      if (window.screen && window.screen.orientation && window.screen.orientation.lock) {
        window.screen.orientation.lock("landscape")
      }
    }
  }

  toggleSettings() {
    this.setState(({settingsOpen}) => ({ settingsOpen: !settingsOpen }))
  }

  toggleKeyboard() {
    this.setState(({keyboardOpen}) => ({ keyboardOpen: !keyboardOpen }))
  }

  render() {
    let {className, children, toolbar, keepToolbar, keyboard, renderSettings} = this.props
    let {settingsOpen, keyboardOpen, fullscreen} = this.state

    // only the exercise and the keyboard are left in fullscreen
    let showSettings = settingsOpen && !fullscreen

    // settings_open and keyboard_open are global, they also move the keyboard
    return <div
      ref={this.container}
      className={classNames(styles.exercise_layout, className, {
        [styles.fullscreen]: fullscreen,
        keyboard_open: !!keyboard && keyboardOpen,
        settings_open: showSettings,
      })}>
      <div className={styles.workspace}>
        <div className={styles.workspace_wrapper}>
          {this.renderHeader()}
          {children}
          <div className={classNames(styles.toolbar, { [styles.keep]: keepToolbar })}>{toolbar}</div>
        </div>
      </div>

      {keyboardOpen && keyboard}

      <TransitionGroup>
        {showSettings && renderSettings &&
          <CSSTransition classNames="slide_right" timeout={{enter: 200, exit: 100}}>
            {renderSettings(this.toggleSettings)}
          </CSSTransition>}
      </TransitionGroup>

      {keyboard && <button
        type="button"
        onClick={this.toggleKeyboard}
        className={styles.keyboard_toggle}>
        {keyboardOpen ? t("practice.hide_keyboard") : t("practice.show_keyboard")}
      </button>}
    </div>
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
        {document.body.webkitRequestFullscreen && !this.state.fullscreen &&
          <button type="button" onClick={this.toggleFullscreen}>{t("practice.fullscreen")}</button>}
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
