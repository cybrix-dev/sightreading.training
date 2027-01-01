import * as React from "react"
import classNames from "classnames"
import Slider from "st/components/slider"
import Select from "st/components/select"
import KeyboardSettings from "st/components/keyboard_settings"
import LayoutSettings from "st/components/layout_settings"
import PracticeWeakSetting from "st/components/practice_weak_setting"
import {trigger} from "st/events"
import {generatorDefaultSettings, fixGeneratorSettings} from "st/generators"
import styles from "st/components/settings_panel.module.css"

import {KeySignature, ChromaticKeySignature, noteName, parseNote} from "st/music"
import {levelNumber, levelLabel} from "st/levels"
import {t} from "st/i18n"
import {noteLabel, keyLabel} from "st/note_labels"
import * as types from "prop-types"

import {ENABLE_PRESETS} from "st/globals"

import {getSession} from "st/app"

export class SettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    staves: types.array.isRequired,
    generators: types.array.isRequired,
    setStaff: types.func.isRequired,
    setGenerator: types.func.isRequired,
    levels: types.array.isRequired,
    currentLevel: types.object,
    setLevel: types.func.isRequired,
    autoLevel: types.bool.isRequired,
    setAutoLevel: types.func.isRequired,
    practiceWeak: types.bool.isRequired,
    setPracticeWeak: types.func.isRequired,
    inSession: types.bool,
    handHints: types.object.isRequired, // see st/hand_hints
    setHandHints: types.func.isRequired,
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
  }

  constructor(props) {
    super(props)
    this.state = {}
  }

  componentDidMount() {
    if (ENABLE_PRESETS) {
      this.loadPresets()
    }
  }

  render() {
    return <section className={styles.settings_panel}>
      <div className={styles.settings_header}>
        <h3>{t("common.settings")}</h3>
        <button onClick={this.props.close}>{t("common.close")}</button>
      </div>

      {this.renderPresets()}

      <section className={styles.settings_group}>
        <h4>{t("settings.level")}</h4>
        {this.renderLevels()}
      </section>

      <section className={styles.settings_group}>
        <h4>{t("settings.staff")}</h4>
        {this.renderStaves()}
      </section>

      <section className={styles.settings_group}>
        <h4>{t("settings.generator")}</h4>
        {this.renderGenerators()}
      </section>

      {this.renderGeneratorInputs()}

      <section className={styles.settings_group}>
        <h4>{t("settings.key")}</h4>
        {this.renderKeys()}
      </section>

      {this.renderHandHints()}
      <LayoutSettings />
      {this.renderKeyboardSettings()}
    </section>
  }

  savePreset(e) {
    e.preventDefault()
    trigger(this, "saveGeneratorPreset", this.refs.presetForm)
  }

  loadPresets() {
    const session = getSession()
    if (!session.currentUser) { return }

    this.setState({
      loadingPresets: true
    })

    let request = new XMLHttpRequest()
    request.open("GET", "/presets.json")
    request.send()
    request.onload = (e) => {
      try {
        let res = JSON.parse(request.responseText)
        this.setState({
          loadingPresets: false,
          presets: res.presets
        })
      } catch (e) {
        this.setState({loadingPresets: false})
      }
    }

  }

  renderPresets() {
    if (!ENABLE_PRESETS) { return }

    const session = getSession()

    if (!session.currentUser) { return }

    var presetsPicker

    if (this.state.presets && this.state.presets.length) {
      presetsPicker = <div className="presetsPicker">
        <Select
          className={styles.select_component}
          name="preset"
          options={this.state.presets.map(p => ({
              name: p.name,
              value: p.name
            }))
          }
        />
      </div>
    }

    return <div className={styles.settings_group}>
      {presetsPicker}
      <form onSubmit={this.savePreset.bind(this)} ref="presetForm">
        <label>
          Name
          <input type="text" name="name" />
        </label>
        <button disabled={this.props.savePreset || false}>Save preset</button>
      </form>
    </div>
  }

  renderLevels() {
    let currentLevel = this.props.currentLevel
    let options = this.props.levels.map(level => ({
      name: `${levelNumber(level)}. ${levelLabel(level)}`,
      value: level.id,
    }))

    // only offered while it's active, there's nothing to go back to
    if (!currentLevel) {
      options.unshift({ name: t("levels.custom"), value: "custom" })
    }

    return <>
      <Select
        className={styles.level_select}
        value={currentLevel ? currentLevel.id : "custom"}
        onChange={value => {
          let level = this.props.levels.find(l => l.id == value)
          if (level) {
            this.props.setLevel(level)
          }
        }}
        options={options} />
      {currentLevel && this.renderLevelKeys(currentLevel)}
      <label className={styles.checkbox_row}>
        <input
          type="checkbox"
          checked={this.props.autoLevel}
          onChange={e => this.props.setAutoLevel(e.target.checked)} />
        {" "}
        {t("settings.auto_level")}
      </label>
      {this.props.currentGenerator.hasWeights && <PracticeWeakSetting
        inSession={this.props.inSession}
        practiceWeak={this.props.practiceWeak}
        setPracticeWeak={this.props.setPracticeWeak} />}
    </>
  }

  renderLevelKeys(level) {
    let [first, second] = level.keys.map(key => keyLabel(KeySignature.forCount(key)))

    return <div className={styles.level_keys}>
      {second ?
        t("levels.alternating_keys", { first, second }) :
        t("levels.fixed_key", { key: first })}
    </div>
  }

  renderStaves() {
    return <div className={styles.button_group}>
      {
        this.props.staves.map((staff, i) => {
          return <button
            type="button"
            key={staff.name}
            onClick={(e) => {
              e.preventDefault();
              this.props.setStaff(staff);
            }}
            className={classNames(styles.toggle_option, {
              [styles.active]: this.props.currentStaff == staff
            })}>
            {t(`staff.${staff.name}`)}</button>;
        })
      }
    </div>
  }

  renderGenerators() {
    return <div className={styles.button_group}>
      {
        this.props.generators.map((generator, i) => {
          if (generator.debug) {
            return
          }

          if (generator.mode != this.props.currentStaff.mode) {
            return
          }


          return <button
            key={generator.name}
            onClick={(e) => {
              e.preventDefault();
              this.props.setGenerator(
                generator,
                fixGeneratorSettings(generator, this.props.currentGeneratorSettings)
              )
            }}

            className={classNames(styles.toggle_option, {
              [styles.active]: this.props.currentGenerator == generator
            })}>
            {t(`generator.${generator.name}`)}</button>;
        })
      }
    </div>
  }

  renderGeneratorInputs() {
    let g = this.props.currentGenerator
    if (!g.inputs || !g.inputs.length) return
    return <div className={styles.settings_group}>
      <GeneratorSettings
        key={`${g.name}-${g.mode}`}
        generator={g}
        currentKey={this.props.currentKey}
        currentStaff={this.props.currentStaff}
        currentSettings={this.props.currentGeneratorSettings}
        setGenerator={this.props.setGenerator} />
    </div>
  }

  renderKeys() {
    let keyButton = (key) =>
      <button
        onClick={(e) => {
          this.props.setKeySignature(key)
        }}
        className={classNames(styles.toggle_option, {
          [styles.active]: this.props.currentKey.name() == key.name()
        })}
        key={key.name()}>
          {keyLabel(key)}
        </button>

    return <div className={styles.button_group}>
      {
        KeySignature.allKeySignatures().concat([
          new ChromaticKeySignature()
        ]).map(key => keyButton(key))
      }
    </div>
  }

  renderHandHints() {
    // chord symbols can be played in any way
    if (this.props.currentStaff.mode != "notes") { return }

    let {handHints, setHandHints} = this.props

    let checkbox = (name, label) => <label className={styles.checkbox_row}>
      <input
        type="checkbox"
        checked={handHints[name]}
        onChange={e => setHandHints({...handHints, [name]: e.target.checked})} />
      {" "}
      {label}
    </label>

    return <section className={styles.settings_group}>
      <h4>{t("settings.hand_hints")}</h4>
      {checkbox("hands", t("settings.show_hands"))}
      {checkbox("fingers", t("settings.show_fingers"))}
    </section>
  }

  renderKeyboardSettings() {
    // there's no keyboard for chord symbols
    if (this.props.currentStaff.mode != "notes") { return }

    return <KeyboardSettings
      showComputerKeys={this.props.showComputerKeys}
      setShowComputerKeys={this.props.setShowComputerKeys} />
  }
}

export class GeneratorSettings extends React.PureComponent {
  static propTypes = {
    generator: types.object.isRequired,
    currentSettings: types.object.isRequired,
    setGenerator: types.func.isRequired,
    currentKey: types.object.isRequired,
    currentStaff: types.object.isRequired,
  }

  render() {
    // calculate full settings with defaults
    this.cachedSettings = {
      ...generatorDefaultSettings(
        this.props.generator,
        this.props.currentStaff,
      ),
      ...this.props.currentSettings
    }

    let inputs = this.props.generator.inputs

    return <div className={styles.generator_inputs}>{
      inputs.map((input, idx) => {
        let fn
        switch (input.type) {
          case "select":
            fn = this.renderSelect
            break
          case "range":
            fn = this.renderRange
            break
          case "noteRange":
            fn = this.renderNoteRange
            break
          case "note":
            fn = this.renderNote
            break
          case "bool":
            fn = this.renderBool
            break
          case "toggles":
            fn = this.renderToggles
            break
          default:
            console.error(`No input renderer for ${input.type}`)
            return
        }

        let el = input.type == "toggles" ? "div" : "label"

        let inside = React.createElement(el, null, ...[
          <div className={styles.input_label}>{t(`input.${input.name}`)}</div>,
          fn.call(this, input, idx)
        ])

        return <div key={input.name} className={styles.generator_input}>
          {inside}
        </div>
      })
    }</div>
  }

  updateInputValue(input, value) {
    this.props.setGenerator(this.props.generator, {
      ...this.props.currentSettings,
      [input.name]: value
    })
  }

  renderSelect(input, idx) {
    let currentValue = this.cachedSettings[input.name]
    let options = input.values.map((input_val, input_val_idx) => {
      return {
        name: t(`option.${input.name}.${input_val.name}`),
        value: input_val.name,
      }
    })

    return <Select
      className={styles.select_component}
      onChange={ value => this.updateInputValue(input, value) }
      value={currentValue}
      options={options} />
  }

  renderNote(input, idx) {
    let currentValue = this.cachedSettings[input.name]

    let options = []

    for (let i=input.max; i >= input.min; i--) {
      options.push(noteName(i))
    }

    return <div className={styles.note_range_row}>
      <label>
        {t("settings.note")}
        <Select
          className={styles.select_component}
          onChange={value => {
            this.updateInputValue(input, parseNote(value))
          }}
          value={noteName(currentValue)}
          options={options.map(name => ({ value: name, name: noteLabel(name) }))}
        />
      </label>
    </div>

  }

  renderNoteRange(input, idx) {
    let currentValue = this.cachedSettings[input.name]
    let [min, max] = currentValue

    let possibleMin = []
    let possibleMax = []

    let staffMin, staffMax

    if (this.props.currentStaff) {
      let staff = this.props.currentStaff
      staffMin = parseNote(staff.range[0])
      staffMax = parseNote(staff.range[1])
    }

    for (let i=input.max; i >= input.min; i--) {
      let iName = noteName(i)

      if (i < staffMin) { continue }
      if (i > staffMax) { continue }

      if (i >= min) {
        possibleMax.push(iName)
      }

      if (i <= max) {
        possibleMin.push(iName)
      }
    }

    return <div className={styles.note_range_row}>
      <label>
        {t("settings.min")}
        <Select
          className={styles.select_component}
          onChange={value => {
            this.updateInputValue(input, [
              parseNote(value),
              currentValue[1],
            ])
          }}
          value={noteName(currentValue[0])}
          options={possibleMin.map(name => ({ value: name, name: noteLabel(name) }))}
        />
      </label>

      <label>
        {t("settings.max")}
        <Select
          className={styles.select_component}
          onChange={value => {
            this.updateInputValue(input, [
              currentValue[0],
              parseNote(value),
            ])
          }}
          value={noteName(currentValue[1])}
          options={possibleMax.map(name => ({ value: name, name: noteLabel(name) }))}
        />
      </label>
    </div>
  }

  renderRange(input, idx) {
    let currentValue = this.cachedSettings[input.name]
    let defaultValue = input.default != null ? input.default : input.min

    return <div
      className={styles.slider_row}
      onDoubleClick={() => this.updateInputValue(input, defaultValue)}
    >
      <Slider
        min={input.min}
        max={input.max}
        defaultValue={defaultValue}
        onChange={(value) => this.updateInputValue(input, value)}
        value={currentValue} />
      <span className={styles.current_value}>{currentValue}</span>
    </div>
  }

  renderBool(input, idx) {
    let currentValue = !!this.cachedSettings[input.name]

    return <div className="bool_row">
      <input
        type="checkbox"
        checked={currentValue}
        onChange={e => this.updateInputValue(input, e.target.checked)} />
      {" "}
      {input.hint && t(`hint.${input.name}`)}
    </div>
  }

  renderToggles(input, idx) {
    let currentValue = this.cachedSettings[input.name] || {}

    return <div className="toggles">
      {input.options.map(subName =>
        <label className="toggle" key={subName}>
          <input
            onChange={e => 
              this.updateInputValue(input, {...currentValue, [subName]: e.target.checked})
            }
            checked={currentValue[subName] || false}
            type="checkbox" />
          {" "}
          {subName}
        </label>
      )}
    </div>
  }
}
