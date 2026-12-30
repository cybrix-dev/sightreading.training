import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {
  HAND_SYNC_GOOD_MS,
  HAND_SYNC_WARN_MS,
  FINGER_OFFSET_WARN_MS,
  FINGER_SPREAD_WARN_MS,
  THUMB_LOUD_RATIO,
  WEAK_FINGER_QUIET_RATIO,
  FINGER_LOUD_RATIO,
  FINGER_QUIET_RATIO,
} from "st/technique_timing"
import {t} from "st/i18n"
import styles from "./technique_feedback.module.css"

const SUMMARY_RESULTS = ["right", "early", "late", "wrong", "missed", "extra"]
const HAND_FINGERS = {
  left: [5, 4, 3, 2, 1],
  right: [1, 2, 3, 4, 5],
}

function formatOffset(ms) {
  if (ms == null) { return "–" }
  if (ms == 0) { return "0 ms" }
  return `${ms > 0 ? "+" : ""}${ms} ms`
}

function evennessPercent(spreadMs) {
  if (spreadMs == null) { return 0 }
  // 0 ms spread -> 100%, >= 70 ms spread -> 10%
  return Math.round(Math.max(10, Math.min(100, 100 - spreadMs * 1.3)))
}

function evennessGrade(spreadMs) {
  if (spreadMs == null) { return "neutral" }
  if (spreadMs <= 22) { return "good" }
  if (spreadMs < FINGER_SPREAD_WARN_MS) { return "warn" }
  return "bad"
}

function hitRateGrade(hitRate) {
  if (hitRate >= 0.99) { return "good" }
  if (hitRate >= 0.75) { return "warn" }
  return "bad"
}

function velocityGrade(finger, ratio) {
  if (ratio == null) { return "neutral" }
  let loud = finger == 1 ? THUMB_LOUD_RATIO : FINGER_LOUD_RATIO
  let quiet = finger >= 4 ? WEAK_FINGER_QUIET_RATIO : FINGER_QUIET_RATIO
  if (ratio >= loud || ratio <= quiet) { return "warn" }
  return "good"
}

function formatTip(tip) {
  let params = { ...tip }
  if (tip.hand) {
    params.hand = t(`option.hand.${tip.hand}`)
  }
  if (tip.louderHand) {
    params.louder = t(`technique.hand_noun.${tip.louderHand}`)
  }
  if (tip.quieterHand) {
    params.quieter = t(`technique.hand_noun.${tip.quieterHand}`)
  }
  return t(`technique.tip.${tip.type}`, params)
}

// Compact post-run technique evaluation: summary counts, hand synchronization,
// 1-2 actionable coaching hints, and per-finger timing & MIDI velocity balance
export default class TechniqueFeedback extends React.PureComponent {
  static propTypes = {
    exercise: types.object.isRequired,
    feedback: types.object.isRequired, // see judgeTechnique in st/technique_timing
  }

  render() {
    let {exercise, feedback} = this.props
    let hands = exercise.hand == "both" ? ["left", "right"] : [exercise.hand]
    let byKey = Object.fromEntries(feedback.fingers.map(f => [f.key, f]))

    return <div className={styles.technique_feedback}>
      {this.renderSummary()}
      {this.renderTips()}

      {feedback.playedCount > 0 && <div className={classNames(styles.hands, {
        [styles.two_hands]: hands.length == 2,
      })}>
        {hands.map(hand => this.renderHand(hand, byKey))}
      </div>}

      {feedback.playedCount > 0 && !feedback.hasVelocity &&
        <div className={styles.velocity_note}>
          {t(`technique.velocity_note.${feedback.velocitySource}`)}
        </div>}
    </div>
  }

  renderSummary() {
    let {counts, overallSpreadMs, handSync} = this.props.feedback
    let syncGrade = handSync ?
      (handSync.avgGapMs <= HAND_SYNC_GOOD_MS ? "good" :
        handSync.avgGapMs < HAND_SYNC_WARN_MS ? "warn" : "bad") :
      null

    return <div className={styles.summary}>
      {SUMMARY_RESULTS.filter(name => counts[name]).map(name =>
        <span key={name} className={classNames(styles.count, styles[name])}>
          {t(`rhythm.result.${name}`, { count: counts[name] })}
        </span>
      )}
      {overallSpreadMs != null &&
        <span className={styles.meta}>
          {t("technique.spread", { ms: overallSpreadMs })}
        </span>}
      {handSync &&
        <span className={classNames(styles.sync, styles[`grade_${syncGrade}`])}>
          {t("technique.hand_sync", { ms: handSync.avgGapMs })}
        </span>}
    </div>
  }

  renderTips() {
    let {tips, isClean} = this.props.feedback
    if (!tips || !tips.length) { return null }

    return <ul className={classNames(styles.tips, { [styles.tips_clean]: isClean && tips[0].type == "great_even" })}>
      {tips.map((tip, idx) =>
        <li key={`${tip.type}-${idx}`}>{formatTip(tip)}</li>
      )}
    </ul>
  }

  renderHand(hand, byKey) {
    let {hasVelocity} = this.props.feedback
    let prefix = hand == "left" ? "L" : "R"
    let cols = HAND_FINGERS[hand].map(num => ({ num, stats: byKey[`${prefix}${num}`] }))

    return <section key={hand} className={styles.hand_panel}>
      <div className={styles.hand_title}>{t(`technique.hand.${hand}`)}</div>
      <div className={styles.matrix}>
        <div className={styles.row_label}></div>
        {cols.map(({num, stats}) =>
          <div
            key={`head-${num}`}
            className={classNames(styles.col_head, { [styles.unused]: !stats })}
            title={!stats ? t("technique.finger_unused") : undefined}
          >
            {num}
          </div>
        )}

        <div className={styles.row_label}>{t("technique.label.accuracy")}</div>
        {cols.map(({num, stats}) =>
          <div
            key={`acc-${num}`}
            className={classNames(
              styles.cell,
              styles.hit_rate,
              stats ? styles[`grade_${hitRateGrade(stats.hitRate)}`] : styles.unused
            )}
          >
            {stats ? `${Math.round(stats.hitRate * 100)} %` : "–"}
          </div>
        )}

        <div className={styles.row_label}>{t("technique.label.timing")}</div>
        {cols.map(({num, stats}) => {
          let offsetWarn = stats?.avgOffsetMs != null && Math.abs(stats.avgOffsetMs) >= FINGER_OFFSET_WARN_MS
          return <div
            key={`time-${num}`}
            className={classNames(styles.cell, {
              [styles.grade_warn]: offsetWarn,
              [styles.unused]: !stats,
            })}
          >
            {stats ? formatOffset(stats.avgOffsetMs) : "–"}
          </div>
        })}

        <div className={styles.row_label}>{t("technique.label.evenness")}</div>
        {cols.map(({num, stats}) => {
          let grade = evennessGrade(stats?.spreadMs)
          return <div
            key={`even-${num}`}
            className={classNames(styles.cell, styles.bar_cell, { [styles.unused]: !stats })}
            title={stats?.spreadMs != null ? t("technique.finger_spread_title", { ms: stats.spreadMs }) : undefined}
          >
            <span className={styles.bar_val}>
              {stats?.spreadMs != null ? `±${stats.spreadMs}` : "–"}
            </span>
            {stats && <div className={styles.bar_track}>
              <div
                className={classNames(styles.bar_fill, styles[`fill_${grade}`])}
                style={{ width: `${evennessPercent(stats.spreadMs)}%` }} />
            </div>}
          </div>
        })}

        {hasVelocity && <>
          <div className={styles.row_label}>{t("technique.label.volume")}</div>
          {cols.map(({num, stats}) => {
            let grade = velocityGrade(num, stats?.velocityRatio)
            let width = stats?.velocityRatio != null ?
              Math.max(15, Math.min(100, Math.round(stats.velocityRatio / 1.4))) : 0
            return <div
              key={`vel-${num}`}
              className={classNames(styles.cell, styles.bar_cell, { [styles.unused]: !stats })}
            >
              <span className={classNames(styles.bar_val, stats && styles[`grade_${grade}`])}>
                {stats?.velocityRatio != null ? `${stats.velocityRatio} %` : "–"}
              </span>
              {stats && <div className={styles.bar_track}>
                <div
                  className={classNames(styles.bar_fill, styles[`fill_${grade}`])}
                  style={{ width: `${width}%` }} />
              </div>}
            </div>
          })}
        </>}
      </div>
    </section>
  }
}
