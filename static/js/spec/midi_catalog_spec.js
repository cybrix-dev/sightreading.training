import {
  QUEST_CATALOG_ROOT,
  LIBRARY_FILTERS_CONFIG_NAME,
  DEFAULT_LIBRARY_FILTERS,
  resolveCatalogUrl,
  normalizeCatalog,
  extractCatalogFacets,
  filterAndSortCatalog,
  paginateItems,
  pickRandomSong,
  findSongAndLevel,
  loadLibraryFilters,
  saveLibraryFilters,
} from "st/midi_catalog"

const SAMPLE_SONGS_RAW = {
  name: "Quest Piano Trainer catalog",
  songs: [
    {
      id: "chopin-nocturne",
      title: "Nocturne Op. 9 No. 2",
      full_title: "Nocturne in Eb major, Op. 9 No. 2",
      composer: "Frédéric Chopin",
      license: "Public Domain",
      attribution: "Mutopia Project",
      source_url: "https://example.org/chopin",
      duration_s: 240,
      era: "Romantic",
      tags: ["advanced", "nocturne"],
      known: 0.95,
      levels: [
        { level: 1, label: "Melody", url: "songs/chopin-nocturne/level1.mid", notes: 120, difficulty: 2.5, grade: 2.0, tempo_bpm: 66, fingering: true, skills: ["key:Eb", "time:12/8"] },
        { level: 4, label: "Full", url: "songs/chopin-nocturne/level4.mid", notes: 800, difficulty: 8.2, grade: 8.1, tempo_bpm: 66, fingering: true, skills: ["key:Eb", "time:12/8"] },
      ],
    },
    {
      id: "away-in-a-manger",
      title: "Away in a Manger",
      composer: "James R. Murray",
      license: "Public Domain",
      attribution: "Steve Dunlop",
      duration_s: 48,
      era: "",
      tags: ["beginner", "christmas"],
      known: 0.72,
      levels: [
        { level: 1, label: "Melody", url: "songs/away-in-a-manger/level1.mid", notes: 44, difficulty: 1.0, grade: 0.3, tempo_bpm: 60, fingering: true, skills: ["key:F", "time:4/4"] },
        { level: 2, label: "Melody + bass", url: "songs/away-in-a-manger/level2.mid", notes: 88, difficulty: 1.5, grade: 0.5, tempo_bpm: 60, fingering: true, skills: ["key:F", "time:4/4"] },
        { level: 4, label: "Full", url: "songs/away-in-a-manger/level4.mid", notes: 173, difficulty: 2.7, grade: 0.7, tempo_bpm: 60, fingering: true, skills: ["key:F", "time:4/4"] },
      ],
    },
    {
      id: "bach-minuet",
      title: "Minuet in G Major",
      composer: "Christian Petzold",
      license: "CC0-1.0",
      attribution: "Mutopia",
      duration_s: 70,
      era: "Baroque",
      tags: ["beginner", "minuet"],
      known: 0.9,
      levels: [
        { level: 1, label: "Melody", url: "songs/bach-minuet/level1.mid", notes: 90, difficulty: 1.6, grade: 1.1, tempo_bpm: 112, fingering: true, skills: ["key:G", "time:3/4"] },
        { level: 4, label: "Full", url: "songs/bach-minuet/level4.mid", notes: 204, difficulty: 3.1, grade: 2.2, tempo_bpm: 112, fingering: true, skills: ["key:G", "time:3/4"] },
      ],
    },
  ],
}

const SAMPLE_READING_RAW = {
  name: "Quest Piano Trainer reading",
  songs: [
    {
      id: "sr-g0-001",
      title: "Initial sight-reading 1",
      composer: "Quest Piano Trainer",
      license: "CC0-1.0",
      duration_s: 11.2,
      levels: [
        { level: 1, label: "Sight-reading", url: "songs/sr-g0-001/level1.mid", notes: 11, difficulty: 1.0, grade: 0.0, tempo_bpm: 86, fingering: true, skills: ["key:C", "time:4/4"] },
      ],
    },
    {
      id: "sr-g3-002",
      title: "Grade 3 sight-reading 2",
      composer: "Quest Piano Trainer",
      license: "CC0-1.0",
      duration_s: 16.0,
      levels: [
        { level: 1, label: "Sight-reading", url: "songs/sr-g3-002/level1.mid", notes: 38, difficulty: 3.8, grade: 3.0, tempo_bpm: 100, fingering: true, skills: ["key:G", "time:3/4"] },
      ],
    },
  ],
}

describe("online midi catalog", function() {
  it("resolves song and reading MIDI URLs against the right base paths", function() {
    let songsCat = normalizeCatalog(SAMPLE_SONGS_RAW, "online")
    let readingCat = normalizeCatalog(SAMPLE_READING_RAW, "reading")

    expect(songsCat.songs[1].levels[0].midiUrl)
      .toBe(`${QUEST_CATALOG_ROOT}songs/away-in-a-manger/level1.mid`)
    expect(readingCat.songs[0].levels[0].midiUrl)
      .toBe(`${QUEST_CATALOG_ROOT}reading/songs/sr-g0-001/level1.mid`)
    expect(resolveCatalogUrl("https://example.org/a/", "https://cdn.test/x.mid"))
      .toBe("https://cdn.test/x.mid")
  })

  it("extracts key, time signature, grade bands, and facets", function() {
    let { songs } = normalizeCatalog(SAMPLE_SONGS_RAW, "online")
    expect(songs[0].key).toBe("Eb")
    expect(songs[0].timeSignature).toBe("12/8")
    expect(songs[0].gradeBand).toBe(8)

    let facets = extractCatalogFacets(songs)
    expect(facets.grades).toEqual([0, 2, 8])
    expect(facets.eras).toEqual(["Baroque", "Romantic"])
    expect(facets.keys).toEqual(["Eb", "F", "G"])
    expect(facets.times).toEqual(["12/8", "3/4", "4/4"])
  })

  it("sorts easiest-first by default and supports alternate sort orders and filters", function() {
    let { songs } = normalizeCatalog(SAMPLE_SONGS_RAW, "online")

    let byDiffAsc = filterAndSortCatalog(songs)
    expect(byDiffAsc.map(s => s.id)).toEqual([
      "away-in-a-manger",
      "bach-minuet",
      "chopin-nocturne",
    ])

    let byDiffDesc = filterAndSortCatalog(songs, { sort: "difficulty_desc" })
    expect(byDiffDesc.map(s => s.id)).toEqual([
      "chopin-nocturne",
      "bach-minuet",
      "away-in-a-manger",
    ])

    let byKnown = filterAndSortCatalog(songs, { sort: "known" })
    expect(byKnown[0].id).toBe("chopin-nocturne")

    let byGrade2 = filterAndSortCatalog(songs, { grade: 2 })
    expect(byGrade2.map(s => s.id)).toEqual(["bach-minuet"])

    let byGrade8Plus = filterAndSortCatalog(songs, { grade: "8+" })
    expect(byGrade8Plus.map(s => s.id)).toEqual(["chopin-nocturne"])

    let bySearch = filterAndSortCatalog(songs, { query: "chopin eb" })
    expect(bySearch.map(s => s.id)).toEqual(["chopin-nocturne"])

    let byEraAndTime = filterAndSortCatalog(songs, { era: "Baroque", time: "3/4" })
    expect(byEraAndTime.map(s => s.id)).toEqual(["bach-minuet"])

    let numbered = [
      { id: "n10", title: "Initial sight-reading 10", composer: "", grade: 0, difficulty: 0, known: 0 },
      { id: "n2", title: "Initial sight-reading 2", composer: "", grade: 0, difficulty: 0, known: 0 },
      { id: "n1", title: "Initial sight-reading 1", composer: "", grade: 0, difficulty: 0, known: 0 },
    ]
    expect(filterAndSortCatalog(numbered).map(s => s.id)).toEqual(["n1", "n2", "n10"])
  })

  it("paginates items and picks random songs without immediate repeat", function() {
    let items = Array.from({ length: 50 }, (_, i) => ({ id: `s-${i}` }))
    let page2 = paginateItems(items, 2, 24)
    expect(page2.page).toBe(2)
    expect(page2.totalPages).toBe(3)
    expect(page2.items.length).toBe(24)
    expect(page2.items[0].id).toBe("s-24")

    let page3 = paginateItems(items, 99, 24)
    expect(page3.page).toBe(3)
    expect(page3.items.length).toBe(2)

    let { songs } = normalizeCatalog(SAMPLE_READING_RAW, "reading")
    let picked = pickRandomSong(songs, "sr-g0-001", () => 0)
    expect(picked.id).toBe("sr-g3-002")

    let found = findSongAndLevel(normalizeCatalog(SAMPLE_SONGS_RAW, "online").songs, "away-in-a-manger", 2)
    expect(found.level.level).toBe(2)
    expect(found.level.label).toBe("Melody + bass")
  })

  it("persists and restores library filter settings across navigation", function() {
    let stored = {}
    let originalWindow = globalThis.window
    let mocked = false

    if (typeof window === "undefined" || !window.localStorage) {
      mocked = true
      globalThis.window = {
        localStorage: {
          getItem: name => (name in stored ? stored[name] : null),
          setItem: (name, value) => { stored[name] = String(value) },
          removeItem: name => { delete stored[name] },
        },
      }
    } else {
      window.localStorage.removeItem(LIBRARY_FILTERS_CONFIG_NAME)
    }

    try {
      expect(loadLibraryFilters()).toEqual(DEFAULT_LIBRARY_FILTERS)

      let custom = {
        onlineQuery: "chopin",
        onlineGrade: "2",
        onlineEra: "Romantic",
        onlineSort: "known",
        onlinePage: 3,
        readingQuery: "minuet",
        readingGrade: "4",
        readingKey: "G",
        readingTime: "3/4",
        readingSort: "title",
        readingPage: 2,
        localQuery: "bach",
        expandedPaths: { "src1:Classical": true, "src1:Jazz": false },
      }
      saveLibraryFilters(custom)
      expect(loadLibraryFilters()).toEqual(custom)

      // Sanitizes invalid values
      window.localStorage.setItem(LIBRARY_FILTERS_CONFIG_NAME, JSON.stringify({
        onlineSort: "invalid_sort",
        onlinePage: -5,
        readingPage: "nope",
        expandedPaths: { ok: true, bad: "yes" },
      }))
      let sanitized = loadLibraryFilters()
      expect(sanitized.onlineSort).toBe("difficulty_asc")
      expect(sanitized.onlinePage).toBe(1)
      expect(sanitized.readingPage).toBe(1)
      expect(sanitized.expandedPaths).toEqual({ ok: true })
    } finally {
      if (mocked) {
        globalThis.window = originalWindow
      } else {
        window.localStorage.removeItem(LIBRARY_FILTERS_CONFIG_NAME)
      }
    }
  })
})
