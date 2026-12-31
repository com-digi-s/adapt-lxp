# ComDigiS* · Webansicht für DigComp und AILit

Das Profil ergänzt zwei vorhandene LXP-Webexporte um eine gemeinsame
Navigation, Lernbereichswechsel, Suche, Rundgang, Kursmenüs und die
Fragenavigation der Selbsttests. Der bestehende Player wertet weiterhin
die Antworten aus, speichert den Lernstand und erstellt die PDF-Berichte.
Der normale SCORM-Build bleibt davon unabhängig.

## Eingaben und Build

Alle Befehle ab hier in `web/comdigis` ausführen. Für die lokale Vorschau
eine Kopie der Webexporte unter `live/` bereitstellen: DigComp direkt
darin, AILit unter `live/ailit/`. Beide benötigen die Laufzeit, Kataloge,
Tests und Kursmedien. Fehlende Originalbilder und Bibliotheken können aus
einer gleich aufgebauten Kopie unter `original/` kommen.

Für den Referenzstand wurden Node 22, FFmpeg mit libwebp und Python 3
verwendet. `MARKLEDGE_ROOT` zeigt auf das Authoring-Projekt mit installierten
Modulen (acorn, parse5, yaml, esbuild) und der Browser-Testhilfe.
`MD_KURSE` zeigt auf das lokale Git-Repository mit der in der
AILit-Paketrevision benannten Version. Der Index liest die Markdown-Quellen
aus diesem Commit, nicht aus dem Arbeitsverzeichnis. Zusätzlich braucht er
diese redaktionellen Eingaben unter
`$MARKLEDGE_ROOT/deliverables/AILit-Grundschulung-Neukonzeption/`:

- `Collect/AILit-Glossar.json`
- `Archiv/Entwurfsstand-2026-11-28/Map/Glossar-Lernziele.json`

Diese Materialien und die fertigen Kursdaten sind nicht Teil des
Wrapper-Repositories. Für einen reinen Design-Build reicht ein passender
bereits erzeugter `search.json`-Index. Nach Kursänderungen neu erzeugen:

```sh
node build-index.mjs live "$MARKLEDGE_ROOT" search.json "$MD_KURSE"
node build.mjs live package "$MARKLEDGE_ROOT" original
python3 -B preview.py
```

`beschreibungen.json` enthält die zusätzlichen DigComp-Menütexte.
Bei geänderten Kurskennungen oder Titeln die Zuordnung vor dem Build
prüfen. Die Vorschau liest zuerst aus `package/`, dann aus `live/` und
zuletzt aus `original/`. Sie bindet nur an 127.0.0.1 (Port 8799, zum
Ausweichen `LXP_PREVIEW_PORT` setzen). Der Build veröffentlicht nichts.
`release.json` nennt die Eingabe- und Ausgabedateien mit Prüfsummen.
Nur die dort gelisteten Ausgaben gehören zur jeweiligen Version.

Der Build liefert die geprüften Mermaid-Dateien einschließlich Lizenz unter
der Versionskennung der Lernansicht mit. Beide Lernbereiche können damit auch
ältere Basispakete verwenden. Der Player aktiviert die Darstellung nur in
Lernkursen und nur für als Mermaid markierte Codeblöcke. Ist das Modul bereits
im Kursfenster vorhanden, bleibt es bei dieser einen Einbindung. Weder die
Lerninhalte noch die Selbsttests müssen dafür geändert werden.

Für ältere DigComp-Lernkurse mit Hotgraphics prüft der Build die
Dialogsteuerung. Ist sie abgeschaltet, liegt eine korrigierte Kopie von
`scos/<Kurs-ID>/course/config.json` in der Ausgabe. Sie gehört zusammen mit
den Prüfsummen ins Release, auch wenn die Kennung der Oberfläche gleich
bleibt. Der Eingabeordner wird nicht verändert. Im AAT sollte **Configuration
settings → Accessibility → Enabled** bereits beim Veröffentlichen aktiv sein.

Das gemeinsame Leseraster (`source/reading.css` und `source/reading.js`)
verwendet die Links-/Rechtszuordnung der Adapt-Blöcke. Der Kurspfad
öffnet die Kursübersicht im selben Lernfenster. Nur in Lerneinheiten
erscheint darunter die Blocknavigation mit dem Fortschritt. Der Notizknopf
oben rechts öffnet die native Notizansicht, sofern vorhanden, sonst den
Notizblock des Lernbereichs.

Der KI-Lernpfad „Quellenarbeit“ verlinkt einzelne Lerneinheiten. Der Build
prüft in `lesson-paths.mjs` Kurskennung, Seitenkennung und Titel. Die
Nummerierung zeigt die Reihenfolge, keinen aus dem Gesamtkurs abgeleiteten
Lernstand. Die DigComp-Pfade stammen weiter aus dem Paketvertrag.

Im mobilen Lesemodus folgt `source/mobile-sections.js` der vom Kurs
vorgegebenen Abschnittsebene (Artikel oder Block). Die Anzeige der Position
ist unabhängig vom Bearbeitungsfortschritt. Lange Abschnitte behalten ihre
natürliche Höhe. Selbsttests verwenden weiterhin den eigenen Slider.

## Browserabnahme

In einem zweiten Terminal mit denselben Umgebungsvariablen und
`MARKLEDGE_CHROMIUM` als optionalem Pfad zu Chromium:

```sh
node acceptance.mjs
node contents-check.mjs
node names-check.mjs
node mobile-sections-check.mjs
node cards-check.mjs http://127.0.0.1:8799/ --all
node hotgraphics-check.mjs
node slider-complete-local.mjs
```

Die allgemeine Prüfung öffnet beide Lernbereiche, Kurse, Suchtreffer
und Selbsttests. Die Kartenprüfung vergleicht die Menüs mit dem Index.
Nur der lokale Durchlauf der Selbsttests sendet Beispielantworten im
temporären Browserprofil ab und öffnet die Auswertung und Antwortansicht.
Er setzt den lokalen Vorschauport voraus. Die weiteren Einzelprüfungen
verwenden standardmäßig Port 8799. Die Prüfung mit Firefox benötigt
zusätzlich geckodriver auf 127.0.0.1:45487.

Referenz für diese Fassung: DigComp Revision 24, AILit `729c56b`,
107 Lerneinheiten und 492 Glossareinträge. Die Browserprüfungen und
die Bestandsprüfungen des Index beziehen sich auf diese Kursauswahl.
