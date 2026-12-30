import {
  isMidiFilename,
  stripMidiExtension,
  splitEntryPath,
  makeLocalEntryId,
  buildFolderTree,
  filterLocalEntries,
  buildEntriesFromFiles,
  importLocalFiles,
  findLocalEntry,
  getLocalLibrarySnapshot,
  clearLocalSessionStore,
} from "st/midi_local"

describe("local midi library helpers", function() {
  beforeEach(function() {
    clearLocalSessionStore()
  })

  it("recognizes .mid and .midi filenames case-insensitively", function() {
    expect(isMidiFilename("song.mid")).toBe(true)
    expect(isMidiFilename("SONG.MIDI")).toBe(true)
    expect(isMidiFilename("Prelude.MiD")).toBe(true)
    expect(isMidiFilename("notes.txt")).toBe(false)
    expect(isMidiFilename("midi")).toBe(false)
    expect(stripMidiExtension("Bach_Minuet.MIDI")).toBe("Bach_Minuet")
  })

  it("splits nested paths cleanly", function() {
    expect(splitEntryPath("Bach/Inventions/inv01.mid")).toEqual({
      folder: "Bach/Inventions",
      fileName: "inv01.mid",
      parts: ["Bach", "Inventions", "inv01.mid"],
    })
    expect(splitEntryPath("root_piece.mid")).toEqual({
      folder: "",
      fileName: "root_piece.mid",
      parts: ["root_piece.mid"],
    })
    expect(splitEntryPath("Chopin\\Waltzes\\waltz1.mid").folder).toBe("Chopin/Waltzes")
  })

  it("builds a nested naturally sorted folder tree with recursive file counts", function() {
    let entries = [
      { id: "1", path: "Lesson 10/etude.mid", fileName: "etude.mid", title: "etude" },
      { id: "2", path: "Lesson 2/Scale 10.mid", fileName: "Scale 10.mid", title: "Scale 10" },
      { id: "3", path: "Lesson 2/Scale 2.mid", fileName: "Scale 2.mid", title: "Scale 2" },
      { id: "4", path: "Lesson 2/Sub/extra.midi", fileName: "extra.midi", title: "extra" },
      { id: "5", path: "intro.mid", fileName: "intro.mid", title: "intro" },
    ]

    let tree = buildFolderTree(entries, "My MIDIs")
    expect(tree.name).toBe("My MIDIs")
    expect(tree.fileCount).toBe(5)
    expect(tree.files.map(f => f.fileName)).toEqual(["intro.mid"])
    expect(tree.folders.map(f => f.name)).toEqual(["Lesson 2", "Lesson 10"])

    let lesson2 = tree.folders[0]
    expect(lesson2.fileCount).toBe(3)
    expect(lesson2.files.map(f => f.fileName)).toEqual(["Scale 2.mid", "Scale 10.mid"])
    expect(lesson2.folders.length).toBe(1)
    expect(lesson2.folders[0].name).toBe("Sub")
    expect(lesson2.folders[0].path).toBe("Lesson 2/Sub")
    expect(lesson2.folders[0].fileCount).toBe(1)
  })

  it("filters local entries recursively across folders and filenames", function() {
    let entries = [
      { id: "1", sourceName: "Classical", folder: "Bach/Inventions", fileName: "inv01.mid", path: "Bach/Inventions/inv01.mid", title: "inv01" },
      { id: "2", sourceName: "Classical", folder: "Chopin/Nocturnes", fileName: "op9_2.mid", path: "Chopin/Nocturnes/op9_2.mid", title: "op9_2" },
      { id: "3", sourceName: "Pop", folder: "", fileName: "bach_cover.mid", path: "bach_cover.mid", title: "bach_cover" },
    ]

    expect(filterLocalEntries(entries, "").length).toBe(3)
    expect(filterLocalEntries(entries, "bach").map(e => e.id)).toEqual(["1", "3"])
    expect(filterLocalEntries(entries, "bach inv").map(e => e.id)).toEqual(["1"])
    expect(filterLocalEntries(entries, "chopin op9").map(e => e.id)).toEqual(["2"])
    expect(filterLocalEntries(entries, "mozart")).toEqual([])
  })

  it("imports webkitdirectory file lists, strips shared root folder, and generates stable IDs", function() {
    let mockFiles = [
      { name: "readme.txt", size: 100, webkitRelativePath: "PianoMidis/readme.txt" },
      { name: "minuet.mid", size: 512, webkitRelativePath: "PianoMidis/Bach/minuet.mid" },
      { name: "sonata.MIDI", size: 1024, webkitRelativePath: "PianoMidis/Mozart/Easy/sonata.MIDI" },
    ]

    let built = buildEntriesFromFiles(mockFiles)
    expect(built.sourceName).toBe("PianoMidis")
    expect(built.entries.length).toBe(2)
    expect(built.entries[0].path).toBe("Bach/minuet.mid")
    expect(built.entries[0].folder).toBe("Bach")
    expect(built.entries[0].title).toBe("minuet")
    expect(built.entries[1].path).toBe("Mozart/Easy/sonata.MIDI")
    expect(built.entries[1].folder).toBe("Mozart/Easy")

    expect(makeLocalEntryId("s1", "Bach/minuet.mid"))
      .toBe(makeLocalEntryId("s1", "Bach\\minuet.mid"))

    let snap = importLocalFiles(mockFiles)
    expect(snap.sources.length).toBe(1)
    expect(snap.entries.length).toBe(2)
    expect(findLocalEntry(snap.entries[0].id).path).toBe("Bach/minuet.mid")
    expect(getLocalLibrarySnapshot().entries.length).toBe(2)
  })
})
