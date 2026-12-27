import * as React from "react"
import SongParser from "st/song_parser"
import {trigger} from "st/events"

import {JsonForm, TextInputRow} from "st/components/forms"
import {useNavigate} from "react-router-dom"

import Lightbox from "st/components/lightbox"
import Tabs from "st/components/tabs"
import Select from "st/components/select"
import styles from "st/components/song_editor.module.css"

import { KeySignature } from "st/music"
import {readConfig, writeConfig} from "st/config"
import {t} from "st/i18n"

const DeleteSongForm = React.memo(function DeleteSongForm(props) {
  const navigate = useNavigate()

  function afterSubmit(res) {
    props.lightbox.close()
    if (res.redirect_to) {
      navigate(res.redirect_to)
    }
  }

  return <JsonForm
    method="DELETE"
    action={props.action}
    afterSubmit={afterSubmit}
    className="delete_song_form">
      <p>{t("editor.confirm_delete")}</p>
      <button>{t("editor.delete")}</button>
  </JsonForm>
})

class SongDetailsLightbox extends Lightbox {
  constructor(opts) {
    super(opts)
    this.state = { tab: "details" }
  }

  renderContent() {
    return <React.Fragment>
      <h2>{t("editor.more_options")}</h2>
      <Tabs
        currentTab={this.state.tab}
        onChangeTab={tab => this.setState({tab: tab.name})}
        tabs={[
          {name: "details", label: t("editor.details")},
          {name: "delete", label: t("editor.delete")},
        ]}
      />
      {this.renderCurrentTab()}
    </React.Fragment>
  }

  renderCurrentTab() {
    switch (this.state.tab) {
      case "details":
        return this.renderDetails()
      case "delete":
        return <DeleteSongForm lightbox={this} action={this.props.action}/>
    }
  }

  renderDetails() {
    return<div>
      <p>
        <strong>{t("editor.created_at")} </strong>
        {this.props.song.created_at}
      </p>

      <p>
        <strong>{t("editor.updated_at")} </strong>
        {this.props.song.updated_at}
      </p>
    </div>
  }
}

export default class SongEditor extends React.Component {
  constructor(props) {
    super(props)

    let song = this.props.song

    this.notesCountInputRef = React.createRef()
    this.beatsLengthInputRef = React.createRef()
    this.codeInputRef = React.createRef()

    this.fieldUpdaters = {
      code: e => this.updateCode(e.target.value)
    }

    let initial = song
    if (!song) {
      initial = readConfig("wip:newSong")
      // render the initial song
      if (initial) {
        window.setTimeout(() => {
          if (this.state.code == initial.code) {
            if (this.props.onCode) {
              this.props.onCode(initial.code)
            }
          }
        }, 0)
      }
    }

    this.state = {
      song,
      newSong: !song,
      loading: false,

      title: initial ? initial.title : "",
      code: this.props.code || (initial ? initial.code : null) || "",
      source: initial ? initial.source : "",
      album: initial ? initial.album : "",
      artist: initial ? initial.artist : "",
      publishStatus: initial ? initial.publish_status : undefined,
    }
  }

  updateCode(code, callback) {
    let update = { code }
    this.setState(update, callback)
    this.updateWip(update)

    if (this.props.onCode) {
      this.props.onCode(code)
    }
  }

  beforeSubmit() {
    if (this.props.songNotes) {
      this.notesCountInputRef.current.value = this.props.songNotes.length
      let duration = Math.max(...this.props.songNotes.map((n) => n.getStop()))
      this.beatsLengthInputRef.current.value = duration
    }

    this.setState({
      errors: null,
    })
  }

  afterSubmit(res) {
    if (res.errors) {
      this.setState({
        errors: res.errors
      })
    }

    if (res.song) {
      this.setState({
        newSong: false,
        song: res.song
      })
      writeConfig("wip:newSong", undefined)
    }
  }

  updateWip(update) {
    if (!this.state.newSong) {
      return false
    }

    let wip = readConfig("wip:newSong") || {}
    wip = Object.assign({}, wip, update)
    writeConfig("wip:newSong", wip)
    return true
  }

  render() {
    let action = "/songs.json"
    if (this.state.song && this.state.song.allowed_to_edit) {
      action = `/songs/${this.state.song.id}.json`
    }

    let errors

    if (this.state.errors) {
      errors = <ul>{this.state.errors.map(e => <li key={e}>{e}</li>)}</ul>
    }

    let moreButton, saveButton

    if (this.state.song && this.state.song.allowed_to_edit) {
      moreButton = <button
        onClick={e => {
          trigger(this, "showLightbox",
            <SongDetailsLightbox action={action} song={this.state.song}/>)
        }}
        type="button" className="outline">{t("editor.more")}</button>
    }

    if (this.state.song && !this.state.song.allowed_to_edit) {
      saveButton = <button>{t("editor.save_copy")}</button>
    } else if (this.state.song) {
      saveButton = <button>{t("editor.save")}</button>
    } else {
      saveButton = <button>{t("editor.save_new")}</button>
    }

    let originalSongIdInput

    if (this.state.song && !this.state.song.allowed_to_edit) {
      originalSongIdInput = <input type="hidden" name="song[original_song_id]" value={this.state.song.id} />
    }

    let songVisibility

    if (!this.state.song || this.state.song.allowed_to_edit) {
      songVisibility = <Select
        className={styles.select_component}
        name="song[publish_status]"
        value={this.state.publishStatus}
        onChange={value => {
          this.setState({
            publishStatus: value
          })
        }}
        options={[
          {value: "draft", name: t("editor.unlisted")},
          {value: "public", name: t("editor.public")},
        ]}
      />
    }


    let hasAutochords = false

    if (this.props.songNotes && this.props.songNotes.autoChords) {
      hasAutochords = true
    }

    return <JsonForm
      action={action}
      beforeSubmit={this.beforeSubmit.bind(this)}
      afterSubmit={this.afterSubmit.bind(this)}
      className={styles.song_editor}>
      <input type="hidden" ref={this.notesCountInputRef} name="song[notes_count]" />
      <input type="hidden" ref={this.beatsLengthInputRef} name="song[beats_duration]" />
      <input type="hidden" value={hasAutochords ? "true" : ""} name="song[has_autochords]" />
      {originalSongIdInput}

      <textarea
        ref={this.codeInputRef}
        placeholder={t("editor.placeholder")}
        disabled={this.state.loading}
        name="song[song]"
        value={this.state.code}
        onChange={this.fieldUpdaters.code}></textarea>

      <div className={styles.song_editor_tools}>
        {errors}
        {this.textInput(t("editor.title"), "title", {
          required: true
        })}
        {this.textInput(t("editor.source"), "source")}
        {this.textInput(t("editor.artist"), "artist")}
        {this.textInput(t("editor.album"), "album")}

        <div className={styles.form_tools}>
          {saveButton}
          {" "}
          {songVisibility}
          {" "}
          {moreButton}
        </div>
      </div>

    </JsonForm>
  }

  textInput(title, field, opts={}) {
    if (!this.fieldUpdaters[field]) {
      this.fieldUpdaters[field] = e => {
        let update = {
          [field]: e.target.value
        }
        this.setState(update)
        this.updateWip(update)
      }
    }

    return <TextInputRow
      required={opts.required}
      disabled={this.state.loading}
      onChange={this.fieldUpdaters[field]}
      value={this.state[field] || ""}
      name={`song[${field}]`}
      >{title}</TextInputRow>
  }

  pressNote(note) {
    let input = this.codeInputRef.current
    if (!input) {
      return
    }

    let code = this.state.code

    let selectionStart = input.selectionStart
    let selectionEnd = input.selectionEnd

    let before = code.substring(0, input.selectionStart)
    let after = code.substring(input.selectionEnd, code.length)

    let keySignature = KeySignature.forCount(0)
    if (this.props.songNotes && this.props.songNotes.metadata) {
      keySignature = KeySignature.forCount(this.props.songNotes.metadata.keySignature || 0)
    }

    let [, noteName, , octave] = note.match(/([A-G])(#|b)?(\d+)/)

    let accidental = ""
    switch (keySignature.accidentalsForNote(note)) {
      case 0: {
        accidental = "="
        break
      }
      case 1: {
        accidental = "-"
        break
      }
      case -1: {
        accidental = "+"
        break
      }
    }

    let noteCode = noteName.toLowerCase() + accidental + octave

    if (before && !before.match(/\s$/)) {
      noteCode = " " + noteCode
    }

    if (after && !after.match(/^\s/)) {
      noteCode = noteCode + " "
    }

    this.updateCode(before + noteCode + after, () => {
      // make the modification using execCommand to ensure undo works
      input.value = code
      input.selectionStart = selectionStart
      input.selectionEnd = selectionEnd
      input.focus()
      document.execCommand("insertText", false, noteCode)
    })
  }
}
