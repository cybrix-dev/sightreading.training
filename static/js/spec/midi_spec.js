import {findDevice, MidiChannel} from "st/midi"

describe("midi", function() {
  let devices = ["Midi Through Port-0", "PANORAMA P6 MIDIOUT2", "PANORAMA P6 MIDIOUT3", "Synth input port (6120:0)"]
    .map(name => ({ name }))

  it("finds a device by its name", function() {
    expect(findDevice(devices, "PANORAMA P6 MIDIOUT3")).toBe(devices[2])
    expect(findDevice(devices, "Digital Piano")).toBe(undefined)
    expect(findDevice([], "Digital Piano")).toBe(undefined)
  })

  it("finds programs that have another number every time", function() {
    expect(findDevice(devices, "Synth input port (5505:0)")).toBe(devices[3])
  })

  it("can send messages later", function() {
    let send = jasmine.createSpy()
    let channel = new MidiChannel({ send }, 2)

    channel.noteOn(60, 100)
    expect(send.calls.mostRecent().args[0]).toEqual([146, 60, 100])

    channel.sendMessage([146, 62, 80], 1500)
    expect(send.calls.mostRecent().args).toEqual([[146, 62, 80], 1500])
  })
})
