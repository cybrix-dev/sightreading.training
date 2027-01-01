import * as React from "react"

import {isFullscreen, isFullscreenSupported, listenToFullscreen, toggleFullscreen} from "st/fullscreen"
import {IconFullscreen, IconExitFullscreen} from "st/components/icons"
import {t} from "st/i18n"

import styles from "./fullscreen_button.module.css"

export default class FullscreenButton extends React.Component {
  constructor(props) {
    super(props)
    this.state = { fullscreen: isFullscreen() }
  }

  componentDidMount() {
    this.stopListening = listenToFullscreen(fullscreen => this.setState({ fullscreen }))
  }

  componentWillUnmount() {
    this.stopListening()
  }

  render() {
    if (!isFullscreenSupported()) { return null }

    let {fullscreen} = this.state
    let label = fullscreen ? t("practice.exit_fullscreen") : t("practice.fullscreen")

    return <button
      type="button"
      className={styles.fullscreen_button}
      title={label}
      aria-label={label}
      onClick={event => {
        // the space key would press it again, it's for the exercise
        if (event.detail > 0) { event.currentTarget.blur() }
        toggleFullscreen()
      }}>
      {fullscreen ? <IconExitFullscreen width={18} /> : <IconFullscreen width={18} />}
    </button>
  }
}
