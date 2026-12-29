# Lieder schreiben mit LML

In `LML` schreibst du Lieder, die du unter *Mitspielen* spielen kannst. Die
Sprache ist so gemacht, dass man sie leicht von Hand schreiben kann. Alle Lieder
in dieser App sind in LML geschrieben. Mit dem Knopf **Editor** siehst du, wie
ein Lied aufgebaut ist.

> **Achtung, englische Notennamen:** In LML ist `b` der Ton **H**, und `b-` ist
> der Ton **B**. Die Oktaven haben Nummern: `c5` ist das mittlere C, also c′. Eine
> Oktave tiefer liegt `c4`, eine höher `c6`.

## Noten

Eine Note schreibst du als Namen mit der Nummer der Oktave. Jede Note kommt nach
der vorigen. Zwischen den Noten steht ein Leerzeichen oder ein Zeilenumbruch.

    c5 d5 e5

Für die Dauer hängst du einen Punkt und eine Zahl an. Ohne Angabe dauert eine
Note einen Schlag.

    c5.2 d5 d5 e5.4

Mit `dt` werden alle folgenden Noten halb so lang, mit `ht` doppelt so lang, und
mit `tt` dauern sie ein Drittel. Das gilt bis zum Ende des Liedes oder Blocks. So
schreibst du zum Beispiel Achtel:

    dt
    c5 d5 c5 d5 c5 d5 e5.2

Du kannst `dt` und `ht` auch mehrmals hintereinander schreiben. Zweimal `dt`
ergibt Sechzehntel.

Das Zeichen `|` springt zurück zum Anfang. So klingen mehrere Noten gleichzeitig,
hier ein C-Dur-Akkord:

    c5 | e5 | g5

Genauso schreibst du zwei Stimmen:

    c5 g5 e5.2
    |
    c4.2 f4.2

Ein `|` ganz am Anfang bewirkt nichts. Deshalb kannst du es auch so schreiben:

    | c5 g5 e5.2
    | c4.2 f4.2

`+` macht eine Note einen Halbton höher (♯), `-` einen Halbton tiefer (♭), und
`=` hebt ein Vorzeichen auf (♮). Das Zeichen steht zwischen dem Namen und der
Oktave. Das hier sind cis′ und ces′:

    c+5 c-5

## Pausen

Eine Pause schreibst du mit `r`. Die Zahl dahinter gibt die Dauer an. `dt` und
`ht` gelten auch für Pausen, und ohne Angabe dauert eine Pause einen Schlag.

    c5 r d5.2
    d5 r2 a4

## Blöcke

Ein Block steht zwischen `{` und `}`. Blöcke können ineinander liegen. In einem
Block gilt:

* `|` springt nur bis zum Anfang des Blocks zurück
* `dt`, `ht` und `tt` gelten nur bis zum Ende des Blocks
* auch die Spur gilt nur bis zum Ende des Blocks

Zum Beispiel:

    {
      {
        dt
        c5 { dt e5 f5 } d5.2 e5 g5 a5 c6
      }
      |
      { ht g4 f4 }
    }

## Takte

Mit `m` und einer Zahl springst du zum Anfang eines Taktes. Gezählt wird ab 0.
Meist folgt darauf ein Block mit dem Inhalt des Taktes:

    m0 {
      | c5 c5 a5 g5
      | g4.4
    }

    m1 {
      | d5 d5 a5 e5
      | f4.4
    }

## Tonart

`ks` legt fest, wie viele Vorzeichen die Tonart hat. Eine positive Zahl steht für
Kreuze, eine negative für Bs. Die Noten bekommen ihre Vorzeichen dann
automatisch. Mit `=` hebst du sie auf.

Zwei Bs bedeuten B-Dur. Hier ist `b5` also ein b′, und `b=5` ein h′:

    ks-2
    b5 c5 b=5

## Taktart

`ts` legt die Taktart fest, hier einen Dreivierteltakt:

    ts3/4

    c5 g5 g5

Danach richten sich die Taktstriche, die Zahl der Schläge pro Takt und die
Sprünge mit `m`.

## Notenlängen

Die Befehle für die Länge ändern, wie lange ein Schlag dauert:

* `dt` – halb so lang
* `ht` – doppelt so lang
* `tt` – ein Drittel so lang, für Triolen

Im Viervierteltakt ist eine Note ohne Angabe eine Viertelnote. Nach `dt` wird
daraus eine Achtelnote, nach `ht` eine halbe Note. Mehrere Befehle hintereinander
verstärken sich.

## Akkorde

Mit `$` und einem Akkordsymbol legst du einen Akkord fest. Er gilt bis zum
nächsten Akkord oder bis zum Ende des Taktes und hat keine Oktave. Wie er gespielt
wird, wählst du beim Mitspielen in den Einstellungen unter *Begleitakkorde*.

Auch hier gelten die englischen Namen, und ein ♭ schreibst du als `b`: `$bb` ist
B-Dur, `$b` ist H-Dur. Kreuze gehen bei Akkorden nicht. Schreib statt cis-Moll
also des-Moll, `$dbm`.

Eine kurze Melodie über G-Dur und d-Moll:

    {$g c5.2 a5 d5}
    {$dm e5 f5 g5.2}

## Kommentare

Alles nach einem `#` wird bis zum Ende der Zeile ignoriert. Davor muss ein
Leerzeichen oder ein Zeilenumbruch stehen. So kannst du dir Notizen machen.

## Spuren

Ein Lied kann aus mehreren Spuren bestehen, zum Beispiel einer für jede Hand. Sie
sind ab 0 nummeriert. Mit `t` wählst du die Spur, in die alle folgenden Noten
kommen. Die Position bleibt dabei gleich, die beiden Noten hier kommen also
nacheinander:

    t0 g5
    t1 a5

Am Ende eines Blocks gilt wieder die Spur von vorher.
