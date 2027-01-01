# About Sightreading.training

This site is a free way to practice [sight
reading](https://en.wikipedia.org/wiki/Sight-reading) by playing randomly
generated sheet music or by playing along with pre-programmed songs.
Additionally, you'll find some other tools to help you with your ear and music
theory in general.

**This project is 100% free & open-source**, you can contribute to development
on GitHub: <https://github.com/leafo/sightreading.training>

## A Work In Progress

This app is far from complete and is still being developed. If you have ideas
or feedback please [post on our
tracker](https://github.com/leafo/sightreading.training/issues).

## Note on Tooltips

For many of the exercises, the UI can be quite dense and complicated. Although
it would be nice to address this in the future, in the meantime you can often
hover over buttons, checkboxes, inputs and sliders to see a tooltip describing
in more details what the control changes. If you are still having trouble
understanding how something works feel free to [open a ticket
here](https://github.com/leafo/sightreading.training/issues).

> Unfortunately this doesn't work so well on mobile devices. We recommend
> getting familiar with the software on your desktop or laptop before adapting
> your training to a tablet or phone.

## Sounds

This app has a built in piano & metronome instrument. Alternatively, you can
configure a MIDI output device so you can have any synthesizer generate sound
for you. Configure sound by clicking the **MIDI** button on the top right of
the page.

If you're using *[Play Along](/play-along)* mode with MIDI output, a metronome is played on
channel 10. It should be a GM Drum Kit to sound correctly.

## The Tools

There are many different tools included to practice your music and sight reading skills:

* **[Staff](/)** -- Notes are randomly generated for you to sight read and play. This will ensure that you're always reading and never playing from memory. In the simplest mode you'll play one note at a time, but you can increase complexity by clicking **configure**, and changing how notes are generated. In order to play more than 1 note at a time you need a MIDI controller connected!
* **[Rhythm](/rhythm)** -- Read four measures and play them with a metronome on any key. After that every note shows if it was in time. There are 16 levels from quarter notes to triplets, see [Reading Rhythms](/guide/rhythm).
* **[Technique](/technique)** -- 14 progressive finger and coordination drills (single-hand five-finger patterns, two-hand grand-staff coordination, thumb-under scales, and compact Hanon drills) with a pre-practice posture check, metronome play-along, and per-finger timing & MIDI touch-balance feedback.
* **[Piano Posture](/guide/posture)** -- Short illustrated guide to bench height, distance, wrist alignment, hand shape, thumb position, the technique curriculum, and a 30-second pre-practice checklist.
* **[Play Along](/play-along)** -- Pre-programmed songs are available for you to play. You can control the playback speed, and configure a metronome by using the MIDI output option.
* **[Ear Training](/ear-training)** -- Various tools to practice your ear, including interval recognition and playing back a melody.
* **[Flash Cards](/flash-cards)** -- Generates random flash cards to help you memorize or quickly identify things related to music theory: intervals, chords and the key signatures of the major and minor keys. You can answer intervals and key signatures with a MIDI keyboard too. Chords and key signatures have levels that change by the same rules as when [reading notes](/guide/generators): the app suggests them, or switches by itself. How much it takes for the next level depends on how much there is in it, though: every chord has to be right twice, or every key twice in both clefs, without a mistake in between. With **Practice weak spots more**, key signatures you've often had wrong come up twice in a round.

## Practice Session

If you don't want to choose what to practice, click on **Practice** in the navigation. The app
puts together 10, 20 or 30 minutes of technique, rhythm, reading notes and key signatures.
Technique is always first, to warm up. After that it starts with what was the most
difficult lately, and that gets more time too. You practice on the same pages as always, at the
levels you've used last, and **Practice weak spots more** is always on.

The bar at the top shows how much time is left. When it's up you can finish what you're
playing, and go on with **Next** when you're ready. You can also go on earlier. The time
stops while you're on another page or in another tab. Reloading the page ends the session, but
your results are kept.

## Keys on your Computer

These keys work in every exercise:

* **Space** -- starts and stops the exercise, or goes on. On the staff it switches between **Wait** and **Scroll**, and with flash cards you'll get the next card after you've used **Show answer**.
* **Right arrow** -- skips the note, line, exercise, melody or card. In Play Along the arrow keys go forward and back. There's nothing to skip in a Note Run.
* **Esc** -- stops what's playing. If there's nothing to stop it leaves the focus mode. In Play Along it goes back to the beginning when you're not in focus mode.

**Focus** hides everything you don't need for practicing. **Fullscreen** on the top
right uses the entire screen and leaves everything else where it is.

## Using a MIDI Keyboard

Although it's possible to play using your mouse or computer keyboard, we
recommend connecting your digital piano or MIDI keyboard to your computer so
you can play directly into the software. A MIDI keyboard is required to enter
multiple notes at the same time.

MIDI support is only available in Chrome at this time. If you have a USB OTG
cable you can even connect your keyboard to your Android phone or tablet.

If your keyboard has buttons for play and stop, you can practice without having to
reach for the mouse. You choose the buttons on the top right too: click on **Learn**
and then press the button. This is what **Play** does:

* **Staff** -- switches between **Wait** and **Scroll**
* **Rhythm** -- plays the line for you
* **Ear Training** -- starts playing the intervals automatically, or repeats the melody
* **Flash Cards** -- goes on to the next card after you've used **Show answer**
* **Play Along** -- starts the song with practice-note playback

Press **Play** again or **Stop** to end it. In Play Along, a second **Stop** goes back
to the beginning.

**Record** starts practicing without playing the practice notes: in Play Along the
practice notes are only displayed (accompany tracks keep playing); in Rhythm and
Technique it works like the space key -- starting play-along with the metronome,
repeating a line with mistakes, and moving on to the next one after a clean run.

**Metronome** toggles the metronome on or off in Play Along.

**Loop** toggles automatic looping on or off in Play Along.

**Next** skips what's there now: you'll get a new line of rhythm, the next note on the
staff, or another melody when you train your ears. Flash cards only go on after you've
used **Show answer**, like with **Play**.

# Tips for successful sight reading

## Practice daily

Sight reading takes a very long time to learn. Practice frequently to make
reading notes second nature. You goal should be able to see notes and instantly
know where to move your hands. As you get faster at reading, add more
simultaneous notes.

## Use real music

This app is not enough to learn how to sight read. Practice reading real sheet
music in addition to using this app. Read things that you have the skill to
play. Sight reading isn't just about recognizing the notes, but also playing
what's written. If you don't have the coordination to play something yet then
memorize that piece and find something else to sight read.

> **Author's tip:** Try your local thrift store to find music. You can generally
> find plenty of music you've never seen before of all different skill levels

## Practice without looking at your hands

Looking at your hands means less time reading sheet music.  Practice playing
notes without looking down. This isn't about memorizing the location of every
note on the keyboard, but rather understanding how your hands will move to go
to the next notes from the notes you just played.

## Practice chunking and reading ahead

Chunking means reading a block of notes at once then playing it out of your
memory. Reading ahead gives you time to figure out how to move your hands as
you're playing.


