# Note Generators

In order to provide unique sheet music to read, Sight Reading Trainer uses a random music generator. You can customize the generator to control the difficulty, and the types of things you want to practice.

Access the generator settings by clicking the **Configure** button on the main screen.

## Levels

If you don't want to choose everything yourself, pick a **Level** at the top of the settings. It sets the staff, generator, key and mode in one go.

The levels are ordered from easy to hard, and each one adds a single new thing. A new exercise always starts in C major. Sharps and flats are only added once you know the exercise.

1.  **Right hand, five notes** from middle C — C
2.  **Left hand, five notes** — C
3.  **Right hand, five notes** — G and F
4.  **Left hand, five notes** — G and F
5.  **Both staves**, two octaves — C
6.  **Both staves** — G and F
7.  **Wider range** — C
8.  **Wider range** — G and F
9.  **One note per hand** at the same time — C
10. **One note per hand** — G and F
11. **Right hand triads** — C
12. **Right hand triads** — G and F
13. **Left hand triads** — C
14. **Left hand triads** — G and F
15. **One note per hand**, two sharps or flats — D and Bb
16. **Moving notes** — C
17. **Moving notes** — G and F
18. **Three notes at once** — C
19. **Three notes at once** — G and F
20. **Three notes at once**, three sharps or flats — A and Eb
21. **Four note chords** — C
22. **Four note chords** — G and F
23. **Moving chords** — C
24. **Moving chords** — G and F

Levels with two keys switch between them each time you start them, so you read both sharps and flats. You can also switch yourself under **Key**.

Once you've played at least 40 notes or chords in a level, the app looks at how it's going. If you got the last 20 in a row right on the first try, it suggests the next level below the staff. If 8 of the last 20 were wrong, it suggests the level before. Choose **Not now** to stay and start counting again. Skipping a note with the right arrow key doesn't count either way, unless you've already made a mistake.

The bar at the level shows how close you are. It starts in the middle. Everything you get right moves it to the right into the green, towards the next level. Every mistake moves it to the left into the red, towards the level before. At either end the level changes, or the app suggests it. Because the last 20 have to be right in a row, a mistake on the final stretch takes you back to the middle of the green side.

If you'd rather not be asked, turn on **Change levels automatically** below the level. The app then switches by itself, up and down, using the same rules.

Turn on **Practice weak spots more** to see the notes more often that you've had wrong lately. The app remembers how every note is going in each key. Notes you know still come up, and it works for the **Random**, **Triads** and **Sevens** generators.

You can still change any other setting. If it doesn't match a level anymore it's shown as **Custom**. Your level or custom settings are remembered in this browser for your next visit.

## Choosing a staff

The staff you choose configures the range of notes that are available to be read. The on-screen keyboard will display only the valid notes that can be played. Any notes generated will fall within the range of the staff chosen.

The keys show how to play them with your computer keyboard. It starts at middle C, or two octaves lower on the bass staff. You can hide this with **Show computer keys** at the bottom of the settings.

When you switch to a different staff, the note range is reset to all the notes of the new staff.

You can choose from the following:

* <img src="/static/svg/clefs.G.svg" alt="G Cleff" width=25 height=25 /> Treble
* <img src="/static/svg/clefs.F_change.svg" alt="F Cleff" width=25 height=20 /> Bass
* Grand — A combination of treble and bass at the same time

## Choosing a generator type

Sight Reading Trainer tries to generate something musical based on the parameters you've provided. The **generator type** is the function that picks which notes to show next. Each generator type can be customized using a series of parameters.

The available generator types:

*   **Random** — Chooses 1 to 5 random notes within the chosen key to be played in each column
*   **Triads** — Chooses a [triad](https://en.wikipedia.org/wiki/Triad_(music)) of notes in a random inversion in close voicing within the key signature
*   **Sevens** — Chooses a random [seventh chord](https://en.wikipedia.org/wiki/Seventh_chord) with open voicing (this one sounds the most pleasant)
*   **Progression** — Chooses a random chord from a popular progression within the key signature
*   **Position** — Generates notes in a way that encourages you to use all of your fingers. See below for more information
*   **Scales** and **Arpeggios** — Plays the scale or the tonic chord of the chosen key up and down, with finger numbers. See below for more information

## The smoothness parameter

Every generator has a **smoothness** setting. The smoothness setting makes the randomness less apparent by minimizing the movements of notes for each column of the generated notes. (It is never possible to get the sames notes repeated though).

If there are multiple notes, then it will minimize the average position of the notes in the column.

The higher you set the smoothnesss, the more iterations the generator will perform to find a next set of notes, the smoother the movements will be.

## Hands and fingers

The letters beside the notes tell you which hand plays them: **R** for the right hand, **L** for the left. They are shown for the note that's next, when the hands change, and when a hand plays on the staff of the other one.

The numbers are your fingers, from 1 (thumb) to 5 (little finger). They are above the notes for the right hand, below them for the left hand, and beside every note in chords. You'll find them in the levels with five notes, and for triads, positions, scales and arpeggios. Random notes in a wider range don't have them, because there isn't a single right fingering.

The numbers help in the beginning, but it's tempting to read only them and not the notes. Turn off **Show finger numbers** at the bottom of the settings as soon as you can do without them. The hands can be hidden there too.

The app only knows which key you press. It can't check if you used the right hand and finger.

## The Random generator

The following parameters are available for the **Random** generator:

*   **Notes** — How many notes to generate at a time
*   **Hands** — How many hands should be used to play all the notes. For example, if you wanted to practice playing 5 chord notes in one hand, set notes to 5 and hands to 1
*   **Chord based** — The column of notes will be limited to notes that can be formed from stacked thirds

### The Position Generator

The **Position Generator** is designed to have you utilize all of your fingers while sight reading. You'll be given notes in sets of 5. The first one is always the lowest: it's for the thumb (**1**) of the right hand, or the little finger (**5**) of the left hand. All subsequent notes should be played without moving your hand, and with using each of your fingers.

If you've turned off the finger numbers, only the first note of each set shows its finger. That way you can still see where a new position begins.

### Scales and Arpeggios

These exercises repeat the scale or arpeggio of the chosen **Key**, going up and back down. The numbers next to the notes tell you which finger to use.

*   **Hand** — Right, left, or both hands an octave apart. Both hands always use the grand staff
*   **Octaves** — How many octaves to go up before turning around
*   **Inversion** — Which note of the chord to start on (arpeggios only)

The fingerings are the common ones from scale books. If your teacher or your hand prefers a different one, use that instead.
