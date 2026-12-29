import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {t} from "st/i18n"
import styles from "./level_bar.module.css"

// How close the level is to changing: starts in the middle, green to the right for
// the next level and red to the left for the one before
export default class LevelBar extends React.PureComponent {
  static propTypes = {
    position: types.number.isRequired, // from -1 to 1, see st/level_progress
    remaining: types.number.isRequired, // right answers in a row until the next level

    // numbers of the levels at the ends, if there are any
    previous: types.number,
    next: types.number,
  }

  render() {
    let {position, remaining, previous, next} = this.props

    let half = (className, number, amount) =>
      <div className={classNames(styles.half, className, { [styles.unavailable]: !number })}>
        <div className={styles.fill} style={{ width: `${Math.max(0, amount) * 100}%` }}></div>
      </div>

    return <div
      className={styles.level_bar}
      title={next && position < 1 ? t("levels.until_next", { number: next, count: remaining }) : null}
      role="meter"
      aria-label={t("levels.progress")}
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(position * 100)}>
      <span className={styles.number}>{previous}</span>
      {half(styles.previous, previous, -position)}
      {half(styles.next, next, position)}
      <span className={styles.number}>{next}</span>
    </div>
  }
}
