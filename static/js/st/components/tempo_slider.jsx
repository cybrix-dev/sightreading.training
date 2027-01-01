import * as React from "react"
import * as types from "prop-types"

import {t} from "st/i18n"
import Slider from "st/components/slider"
import styles from "st/components/slider.module.css"

// how fast an exercise is, always on the right of the toolbar
export default class TempoSlider extends React.PureComponent {
  static propTypes = {
    min: types.number.isRequired,
    max: types.number.isRequired,
    defaultValue: types.number.isRequired, // for a double click
    value: types.number.isRequired,
    onChange: types.func.isRequired,
    isBpm: types.bool, // otherwise it's relative
    disabled: types.bool,
  }

  render() {
    let {min, max, defaultValue, value, onChange, isBpm, disabled} = this.props

    return <span
      className={`${styles.slider_input} ${styles.tempo_slider}`}
      title={isBpm ? t("practice.bpm_hint") : undefined}
      onDoubleClick={() => disabled || onChange(defaultValue)}
    >
      <span className={styles.slider_label}>{t("practice.speed")}</span>
      <Slider
        min={min}
        max={max}
        defaultValue={defaultValue}
        onChange={onChange}
        disabled={disabled}
        value={value} />
      <span className={styles.slider_value}>{isBpm ? t("practice.bpm", { bpm: value }) : value}</span>
    </span>
  }
}
