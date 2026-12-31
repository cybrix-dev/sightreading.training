import * as React from "react"
import * as types from "prop-types"

export default class PositionField extends React.PureComponent {
  static propTypes = {
    min: types.number,
    max: types.number,
    value: types.number,
    resetValue: types.number,
    readOnly: types.bool,
    title: types.string,
    onUpdate: types.func,
  }

  constructor(props) {
    super(props)
    this.inputRef = React.createRef()
    this.lastDisplayText = null
    this.state = {
      value: null,
      editValue: null,
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.value !== this.props.value && this.state.editValue == null) {
      if (this.state.value != null && this.props.value != null) {
        this.setState({ value: null })
      }
      this.lastDisplayText = this.formattedValue()
    }
  }

  // Fast DOM-only update for 60 FPS playback without triggering React re-renders
  setDisplayValue(val) {
    let num = typeof val === "number" && Number.isFinite(val) ? val : 0
    let formatted = num.toFixed(1)
    if (formatted === this.lastDisplayText) {
      return
    }
    this.lastDisplayText = formatted

    let el = this.inputRef.current
    if (el && document.activeElement !== el && this.state.editValue == null) {
      el.value = formatted
    }
  }

  formattedValue() {
    let value = 0

    if (this.props.value != null) {
      value = this.props.value
    }

    if (this.state.value != null) {
      value = this.state.value
    }

    return Number(value).toFixed(1)
  }

  confirmEdit() {
    if (!this.state.editValue) {
      return
    }

    if (this.state.editValue.match(/[^0-9.]/)) {
      this.cancelEdit()
      return
    }

    let value = +this.state.editValue

    if (this.props.min != null) {
      value = Math.max(this.props.min, value)
    }

    if (this.props.max != null) {
      value = Math.min(this.props.max, value)
    }

    this.setValue(value)
  }

  setValue(value) {
    this.lastDisplayText = Number(value).toFixed(1)
    this.setState({
      value: value,
      editValue: null
    })

    if (this.props.onUpdate) {
      this.props.onUpdate(value)
    }
  }

  cancelEdit() {
    this.setState({ editValue: null })
  }

  render() {
    let displayValue = this.state.editValue
    if (displayValue == null) {
      displayValue = this.formattedValue()
    }
    this.lastDisplayText = displayValue

    return <input
      ref={this.inputRef}
      className="position_field_input"
      type="text"
      title={this.props.title}
      readOnly={this.props.readOnly}
      value={displayValue}
      onDoubleClick={e => {
        if (!this.props.readOnly && this.props.resetValue != null) {
          e.preventDefault()
          this.setValue(this.props.resetValue)
          e.target.blur()
        }
      }}
      onKeyDown={e => {
        if (e.keyCode == 27)  {
          if (!this.state.editValue && this.props.resetValue != null) {
            this.setValue(this.props.resetValue)
          } else {
            this.cancelEdit()
          }
          e.stopPropagation()
          return
        }

        if (e.keyCode == 13)  {
          this.confirmEdit()
          e.stopPropagation()
          return
        }
      }}
      onFocus={e => e.target.select()}
      onChange={e => {
        this.setState({
          editValue: e.target.value
        })
      }}
      onBlur={e => this.confirmEdit()}
      />
  }
}
