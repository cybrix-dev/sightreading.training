import * as React from "react"
import * as types from "prop-types"

import {t} from "st/i18n"
import styles from "./level_message.module.css"

// Suggests another level, or tells that the level has just changed by itself
export default class LevelMessage extends React.PureComponent {
  static propTypes = {
    // the level that was started automatically
    started: types.shape({
      number: types.number.isRequired,
      isHarder: types.bool.isRequired,
    }),

    suggested: types.shape({
      number: types.number.isRequired,
      isHarder: types.bool.isRequired,
      name: types.string,
    }),

    onStart: types.func.isRequired,
    onDismiss: types.func.isRequired,
  }

  render() {
    let {started, suggested, onStart, onDismiss} = this.props

    if (started) {
      let {number, isHarder} = started

      return <div className={styles.level_message} role="status">
        {isHarder ? t("levels.moved_up", { number }) : t("levels.moved_down", { number })}
      </div>
    }

    if (!suggested) {
      return null
    }

    let {number, isHarder, name} = suggested

    return <div className={styles.level_message} role="status">
      <span title={name}>
        {isHarder ? t("levels.ready", { number }) : t("levels.go_back", { number })}
      </span>
      <button type="button" onClick={onStart}>{t("levels.start")}</button>
      <button type="button" className="outline" onClick={onDismiss}>{t("levels.not_now")}</button>
    </div>
  }
}
