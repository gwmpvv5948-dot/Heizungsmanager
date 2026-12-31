# Heizungsmanager · 0.3.57

Lokale Home-Assistant-Custom-Integration mit vier Heizphasen je Raum. Quellcode: [gwmpvv5948-dot/Heizungsmanager](https://github.com/gwmpvv5948-dot/Heizungsmanager). [Versionsübersicht](CHANGELOG.md).

## Vier Phasen

Jeder Raum hat zwei vollständige Tagespläne: Montag–Freitag und Samstag–Sonntag. Jeder enthält genau **Morgens, Tag, Abend, Nacht**, jeweils mit:

- Startzeit: tatsächlicher Beginn der Phase, kein zusätzlich berechneter Vorheizbeginn.
- Zieltemperatur: 7–24 °C in 0,5-°C-Schritten.
- Wärmequellen: Midea, Heizkörper, beide oder keine.

Die Startzeiten müssen innerhalb einer Tagesgruppe aufsteigen. Jede Phase gilt bis zur nächsten. Die Freitagnacht bleibt am Samstag bis zur Morgenphase gültig; die Sonntagnacht entsprechend am Montag. Eine Quellenwahl ist eine Erlaubnis, kein permanenter Einschaltbefehl: Wärme wird nur bei Bedarf angefordert. Ausgeschlossene Quellen werden am Phasenwechsel abgeschaltet, auch während einer Midea-Mindestlaufzeit. Bei „keine“ heizt der Manager auch unterhalb der Zieltemperatur nicht.

Alle Wärmequellen nutzen in allen Phasen dieselbe einstellbare Hysterese je Raum: ausgeschaltet startet die Freigabe erst unter Soll minus Hysterese, eingeschaltet endet sie ab Soll. Beispiel 21 °C / 0,3 °C: Start unter 20,7 °C, aus ab 21 °C. Das gilt auch für temporäre Wünsche und nachts: bei 18 °C / 0,3 °C beginnt Nachheizen erst unter 17,7 °C und endet ab 18 °C. Im Hystereseband wird der tatsächliche Heizmodus der jeweiligen Quelle beibehalten, auch nach einem HA-Neustart. Der Midea-Taktschutz kann die Freigabe verlängern oder einen Neustart verzögern. Interne Verdichter-/VTherm-Ventilzyklen regeln Gerät und VTherm selbst.

Der 24-h-Fahrplan zeigt die vier Phasen mit Solltemperatur und erlaubten Quellen. Die Temperaturprognose hat ein 10-Minuten-Raster und zusätzliche Punkte an exakten Phasenwechseln und am Ende einer Schnelländerung. Geregelt wird alle 30 Sekunden sowie bei Zustandsänderungen. Temperaturen und Heizbedarf bleiben Modellschätzungen.

## Update von 0.1.x

Vorhandene Morgen- und Nachtzeiten sowie Komfort-/Nachttemperaturen werden übernommen. Tag startet zunächst nach dem bisherigen morgendlichen Unterstützungsfenster (meist 45 Minuten); Abend zunächst um 17 Uhr. Bei abweichenden alten Zeitplänen werden die Zwischenzeiten in das vorhandene Tagesfenster eingeordnet. Die alten Vorheiz- und Unterstützungsregeln entfallen: Stattdessen steuert jede der vier Phasen ihre Quellen selbst. Die neuen Zeiten sind unter **Einstellungen** veränderbar. Beim Speichern werden die vollständigen neuen Tagespläne in HA hinterlegt.

## Räume

Wohnzimmer und Arbeitszimmer sind eingerichtet und im gemeinsamen Panel auswählbar. Alwin, Carla und Flur werden als noch nicht eingerichtet angezeigt. Später lässt sich pro Raum eine weitere Instanz über Geräte & Dienste → Integration hinzufügen → Heizungsmanager anlegen. Jeder Raum erhält eigene Geräte, Wochenpläne, Betriebsart, Temperatursensoren, Lernwerte, Historie und temporäre Abweichung. Der gemeinsame Menüeintrag wechselt zwischen den eingerichteten Räumen.

Weitere Räume übernehmen keine Wohnzimmergeräte. Mindestens eine Wärmequelle muss zugeordnet werden; Midea und Fensterkontakt sind optional. In den Phasen dürfen nur vorhandene Wärmequellen freigegeben werden. Dieselbe Climate-Entität darf nicht von zwei Räumen gesteuert werden. Unterliegende Geräte hinter unterschiedlichen Regler-Entitäten müssen zusätzlich bei der Einrichtung auf doppelte Zuordnung geprüft werden.

Die bestehenden WZ-Sensor-IDs und Unique-IDs bleiben erhalten, insbesondere die als VTherm-Eingang genutzte berechnete Raumtemperatur.

## Raumtemperatur und Lernen

Im Wohnzimmer werden KNX und Ikea standardmäßig 75:25 gewichtet, mit einstellbaren Offsets und 3 Minuten zeitlicher Glättung. Ungültige/veraltete Quellen werden ausgeschlossen. Die resultierende Raumtemperatur wird angezeigt und intern für Planung und Lernen verwendet. Sensorinformationen sind standardmäßig eingeklappt.

Ein kleines thermisches Modell lernt Wärmeverlust und separate Heizbeiträge aus geeigneten, ungestörten Betriebsintervallen. Keine Cloud-KI und kein zusätzliches ML-Framework. Gemischtes Heizen identifiziert die Quellen nicht getrennt. Modell, letzte 144 Historienpunkte und temporäre Abweichung liegen je Raum in HAs lokalem `.storage/heizungsmanager.<entry_id>`. Konfiguration liegt in den HA-Konfigurationseinträgen. Keine eigene Datenbank, keine InfluxDB-Anbindung in dieser Version.

Stündliche Außentemperaturvorhersagen werden alle 30 Minuten aus der gewählten HA-Wetterentität abgerufen. Fehlen sie, gilt die aktuelle Außentemperatur; fehlt auch diese, ist die Annahme 5 °C ausdrücklich sichtbar. Sonne, Wind und Bewölkung werden nicht modelliert. Wetteranbieter und verwendete Geräteintegrationen können Internet benötigen; Planung, Lernen und Bedienung laufen lokal.

Der Recorder speichert die Raumtemperatur und den Status des Heizplans weiterhin. Die Quelldetails `sources` am Temperatursensor und `temperature_info` am Fahrplansensor bleiben live verfügbar. Ihre zusätzliche Speicherung im Verlauf entfällt. Die Aufzeichnung der einzelnen Quellsensoren ändert sich dadurch nicht.

## Fenster und Türen mit Versatile Thermostat

1. In Versatile Thermostat (VTherm) unter **Central configuration → Konfigurieren → Fensteröffnungserkennung** die Aktion sowie die Wartezeiten nach dem Öffnen und Schließen festlegen.
2. In jedem beteiligten VTherm-Regler die Fenstererkennung mit dem Kontakt des jeweiligen Raums einrichten und die Übernahme der zentralen Fensterkonfiguration aktivieren. Individuelle VTherm-Zeiten werden ebenfalls unterstützt.
3. Im Heizungsmanager unter **Raum → Einstellungen** denselben Kontakt auswählen. Überwachen alle zugeordneten Regler diesen Kontakt, zeigt das Panel die von VTherm gemeldeten Zeiten und den Link zur Integration. Das zusätzliche Eingabefeld für die lokale Verzögerung entfällt.

Bei offenem Kontakt pausiert der Heizungsmanager die normale Regelung, das Lernen und Midea Follow Me. VTherm entscheidet über die Fensteraktion und berücksichtigt seinen Bypass. Nach dem Schließen wartet der Heizungsmanager auf die Freigabe aller beteiligten Regler. Danach gelten der aktuelle Heizplan, manuelle Eingriffe und der Taktschutz.

Die Zuordnung erfolgt je Wärmequelle. Bei fehlender oder abweichender VTherm-Fenstererkennung gilt die lokale Abschaltverzögerung nur für die betroffene Quelle. Die Betriebsart **Aus**, ein ungültiger Raumtemperaturwert und ein unbekannter Kontakt behalten Vorrang. **Beobachten** sendet weiterhin keine Heizbefehle. Die Integration verändert keine VTherm-Einstellungen.

## Taktschutz und Bedienung

Midea-Mindestlaufzeit und Mindestpause sind standardmäßig jeweils 15 Minuten (5–60 einstellbar). Die Frist basiert auf dem tatsächlichen HVAC-Moduswechsel des konfigurierten Reglers. Messwertänderungen oder Änderungen der Betriebsart setzen sie nicht zurück. Nach HA-Neustart beginnt konservativ eine neue Frist. Soll + 0,5 °C beendet eine Mindestlaufzeit vorzeitig (einstellbar). Tür-Heizpause, Sensorfehler, Aus und eine neue Phase ohne Midea-Freigabe haben Vorrang. Eine Mindestpause kann Unterschreitungen der Wunschtemperatur verursachen; 18 °C sind keine garantierte Untergrenze.

Dies begrenzt Schaltbefehle des Managers. Verdichterzyklen innerhalb einer Freigabe und weitere Eingriffe von VTherm regeln Gerät und vorhandener Regler. Die 15 Minuten sind konfigurierbare Startwerte, keine Herstellervorgabe.

Schnelländerungen gelten eine oder zwei Stunden oder bis zum nächsten der vier Phasenwechsel. Sie ändern nur die Zieltemperatur, nicht die erlaubten Wärmequellen. Danach gilt automatisch wieder der Plan.

Beobachten plant und lernt, sendet aber keine Befehle. Automatik steuert die zugeordneten Quellen. Aus schaltet diese aus und bietet keinen zusätzlichen Frostschutz. Die ausdrücklich gewählte Betriebsart wird sofort je Raum gespeichert und nach Neustarts wiederhergestellt. Einstellungen speichern behält die Betriebsart bei; in Automatik wirken neue Einstellungen direkt. Nur eine neue Einrichtung ohne gespeicherte Betriebsart startet in Beobachten. Manuelle Geräteänderungen pausieren die Automatik für die konfigurierte Zeit.

Bei einem Neustart bleibt die ursprüngliche Endzeit einer gespeicherten manuellen Pause erhalten. Ist sie bereits abgelaufen, kann die Automatik nach der Startphase wieder regeln.

## Installation und Prüfung

`custom_components/heizungsmanager` nach `/config/custom_components/heizungsmanager` kopieren, HA neu starten und über Geräte & Dienste hinzufügen. Vor Updates den vorhandenen Ordner sichern. Die Sidebar erscheint unter Heizungsmanager; Konfiguration ist dort im Reiter Einstellungen und über den HA-Optionsdialog möglich. Weitere Räume erst nach Zuordnung ihrer tatsächlichen Geräte einrichten.

```sh
python3 -m unittest discover -s tests
node --test tests/test_*.mjs
node --check custom_components/heizungsmanager/frontend/panel.js
node --check custom_components/heizungsmanager/frontend/heizungsmanager-card.js
```

Die Tests verwenden HA-Grenzstellen als Doubles und schalten keine echten Geräte. Sie prüfen unter anderem Phasengrenzen, Quellenwahl, Migration, Wochenwechsel, Sommerzeit, Taktschutz, Sensorfehler, Schnelländerungen und Raumtrennung. `preview.html` zeigt synthetische Beispieldaten ohne Geräteverbindung.

## Eingerichtetes Arbeitszimmer

Seit 4. November 2026 ist das Arbeitszimmer als eigener HA-Eintrag eingerichtet, mit Automatik und eigenem Fahrplan/Einstellungen. Raumtemperatur: `sensor.nspanelaz_temperature`; Fensterkontakt: `binary_sensor.aqara_az_fenster`; Heizkörper-Regler: `climate.az_vtherm` (Zuordnung über `underlying_entities`, neues Thermostat `climate.az_therm_mqtt2`, zuvor `climate.az_thermostat_mqtt`); Wetter: `weather.dresden_stadt`. Keine Midea und kein zweiter Temperatursensor zugeordnet. Der primäre Sensor wird daher effektiv zu 100 % verwendet.

Startplan: Mo–Fr Morgens 06:20, Tag 07:05, Abend 17:00, Nacht 22:00; Sa–So Morgens 08:00, Tag 08:45, Abend 17:00, Nacht 22:00. Zunächst 21 °C in den ersten drei Phasen und 18 °C nachts, jeweils ausschließlich Heizkörper. Dies sind veränderbare Startwerte. Bei der Einrichtung wurde der 21-°C-Sollwert am AZ-VTherm und dessen Heizbetrieb geprüft; die Fenster-Heizpause bleibt aktiv.

[examples/arbeitszimmer.json](examples/arbeitszimmer.json) dokumentiert diesen Konfigurationsstand zur Einrichtung, ohne Zugangsdaten. Das ist eine Referenzdatei, kein automatischer Import und keine laufende Sicherung späterer HA-Änderungen. Die aktive Betriebsart wird separat im lokalen HA-Speicher gehalten. Der bestehende Wohnzimmerplan wird durch die Einrichtung nicht geändert.

## Gerätestatus-Kacheln (0.2.2)

Im Fahrplan zeigt jeder Raum kleine Gerätekacheln mit Live-Status. Die dem zugeordneten VTherm unterliegenden Climate-Entitäten bestimmen die Heizkörper/Midea automatisch; es werden keine fremden Räume durchsucht. Wohnzimmer: WZ1, WZ2 und Midea; Arbeitszimmer: AZ-Heizkörper. Je Kachel erscheinen Geräte-Heizmodus, gemeldete Aktivität, Regler-Modus und Geräte-Solltemperatur. Die Midea zeigt zusätzlich den aktuellen Lüftermodus des physischen Geräts.

Heizkörper zeigen den gemeldeten Wert von `number.<thermostat>_valve_closing_degree` als **Ventil-Schließgrad · Reglerwert**. Das ist eine Schließvorgabe, keine Messung der mechanischen Position. Öffnungs- und Schließvorgaben sind unterschiedliche Regelparameter; deshalb wird daraus keine vermeintlich gemessene Öffnung durch `100 − Schließgrad` berechnet. Siehe [Zigbee2MQTT TRVZB](https://www.zigbee2mqtt.io/devices/TRVZB.html#valve-closing-degree-numeric). Fehlende/unverfügbare Werte erscheinen als Strich, nicht als 0 %. Statusänderungen aktualisieren die Kacheln direkt über die HA-Zustände, unabhängig vom Planungsintervall.

Die zuletzt erfolgreich gewählte Raumauswahl wird lokal im jeweiligen Browser gespeichert und nach Seitenneuladen oder erneutem Öffnen wiederhergestellt. Entfernte Räume werden dabei übersprungen; wenn Browser-Speicherung nicht verfügbar ist, bleibt die Raumauswahl weiterhin bedienbar. Die Präferenz wird nicht zwischen Geräten synchronisiert.

## Verbrauch heute (0.2.4)

Jeder Raum zeigt unter den Gerätekacheln den Verbrauch seit Mitternacht in der HA-Zeitzone. Die Midea verwendet ihren vorhandenen kWh-Tageszähler `sensor.tasmota_energy_today_2` und zeigt daneben die aktuelle Leistung aus `sensor.tasmota_energy_power_2` in W. Leistung wird nicht mit Energie verwechselt oder als kWh behandelt. Eine eigene Integration der Leistung ist unnötig, weil Tasmota bereits einen Energiezähler liefert.

Für fortlaufende Heizkörperzähler lesen Übersicht und Raumkarte den Stand zu Tagesbeginn und die Änderungen seitdem aus dem HA-Verlauf. Fehlt der Anfangsstand, fragen sie gezielt den Zählerstand am Ende der letzten Stunde des Vortags aus den HA-Stundenstatistiken ab. Maßgeblich ist Mitternacht in der Zeitzone von Home Assistant. Die Raumkarte kennzeichnet diesen Ersatzwert. Fehlen beide Quellen, bleibt der Verbrauch unbekannt.

Die Anzeige rechnet Wh und MWh in kWh um und berücksichtigt beobachtete Rücksetzungen. Bei erkennbaren Lücken weist sie auf möglicherweise unvollständige Werte hin. Bestätigte Anfangsstände aus der Statistik werden je HA-Verbindung und Tag zwischengespeichert. Sobald die Detailhistorie wieder einen gültigen Anfangsstand liefert, hat sie Vorrang. Die Berechnung ändert keine gespeicherten Daten.

Die Quellen und die Art des Heizkörper-Zählers (Tageszähler/fortlaufend) lassen sich je Raum unter Einstellungen → Verbrauchsanzeige ändern. Leere optionale Quellen blenden die jeweilige Verbrauchskachel aus. Die verwendeten Heizkörperwerte sind VTherm-Schätzungen, keine Wärmemengenzähler. Midea-Strom und Heizkörper-Schätzenergie sind unterschiedliche Datengrundlagen: die gemeinsame kWh-Skala ist eine zeitlich einheitliche Übersicht, kein direkter Effizienz-, COP- oder Kostenvergleich; die Werte werden nicht addiert. Siehe [VTherm-Referenz](https://www.versatile-thermostat.org/en/docs/reference/).

## Hysterese ab 0.2.5

Unter Einstellungen → Temperaturregelung · alle Heizungen gilt `heating_hysteresis` je Raum für Midea und Heizkörper, in Morgens/Tag/Abend/Nacht und bei Schnelländerungen. Bestehende Werte von `night_reheat_hysteresis` werden bei der Migration übernommen. Es gibt keine separate Nacht-Hysterese mehr. Die Nacht-Zieltemperatur ist jetzt die Abschaltschwelle; der Start liegt um die konfigurierte Hysterese darunter. Ein Soll von 18 °C garantiert deshalb keine Untergrenze von 18 °C. Quellenwahl, Aus, Fenster-/Türpause, Sensorfehler und manuelle Pause haben weiterhin Vorrang; Mindestlaufzeit/-pause und Übertemperaturschutz der Midea bleiben bestehen.

## Midea-Kachel ab 0.2.6

Die Midea-Kachel zeigt die aktuelle gemessene elektrische Leistung aus dem je Raum konfigurierten Leistungssensor (W oder kW, in W angezeigt). Fehlende Werte erscheinen als Strich. Das Lüftermodus-Dropdown enthält ausschließlich die vom physischen Gerät in `fan_modes` gemeldeten Optionen und zeigt den gemeldeten aktuellen Modus. Die Auswahl sendet gezielt `climate.set_fan_mode` an dieses Gerät; HVAC-Modus und Solltemperatur werden dabei nicht geändert. Die Automatik bleibt aktiv. Interne Geräte-/VTherm-Regelungen können den Modus weiterhin beeinflussen. Bei nicht verfügbarem Gerät oder fehlenden unterstützten Modi ist die Auswahl deaktiviert. Die Auswahl bleibt während Live-Updates bedienbar; Fehler werden in der Kachel angezeigt.

## Midea-Sollwertkorrektur ab 0.2.7

Je Raum ist unter Einstellungen → Midea · Sollwertkorrektur ein positiver Geräte-Offset einstellbar (0–3 °C, 0,5-°C-Schritte; Standard +0,5 °C). Bei 21 °C Raumziel erhält der Midea-Regler 21,5 °C als Geräte-Soll. Das gilt für alle vier Phasen und Schnelländerungen. Heizkörper erhalten weiterhin das ursprüngliche Raumziel. Bei ausgeschlossener Midea bleibt sie ausgeschaltet.

Die Schaltentscheidung, Hysterese und Midea-Übertemperaturgrenze beziehen sich weiterhin auf das Raumziel. Der Offset verschiebt keine Schaltschwelle und ist kein höheres Raumziel. Die Prognose weist den Midea-Geräte-Sollwert aus, setzt die höhere Gerätevorgabe aber nicht mit einer entsprechend höheren gewünschten Raumtemperatur oder pauschal zusätzlicher Heizleistung gleich; Heizbeiträge werden weiter aus realen Daten gelernt. Die bisherige Temperaturbegrenzung und Rundung auf die Geräteschrittweite bleibt aktiv. Die Midea-Kachel zeigt tatsächliches Geräte-Soll, Raumziel und Offset getrennt. Wert 0 deaktiviert den Ausgleich.

## Oszillationsart ab 0.2.8

In der Midea-Kachel ist neben dem Lüftermodus auch die Oszillationsart auswählbar. Das Dropdown übernimmt ausschließlich `swing_modes` des physischen Geräts und zeigt dessen gemeldeten `swing_mode`. Die Auswahl sendet nur `climate.set_swing_mode` mit der gewählten Option; Lüftermodus, HVAC-Modus und Geräte-/Raumsoll werden dabei nicht verändert. Unbekannte Modusbezeichnungen werden unverändert angezeigt, bekannte Modi wie Aus/Vertikal/Horizontal/Beide übersetzt. Bei nicht verfügbarem Gerät oder fehlenden unterstützten Schwenkmodi ist die Auswahl deaktiviert. Live-Updates reißen ein fokussiertes Dropdown nicht ab; Fehler erscheinen in der Kachel.

## Midea-Startlüfter ab 0.2.9

Bei jedem automatischen Einschalten der Midea wird nach dem Heizmodus-Befehl der physische Geräte-Lüfter auf `medium` (Mittel) gesetzt, unabhängig von der vorherigen Einstellung. Das gilt in allen Phasen, beim Nachheizen und bei Schnelländerungen, sobald die Automatik tatsächlich neu einschaltet. Auch beim erstmaligen Übernehmen einer bereits laufenden Midea in Automatik (einschließlich HA-Neustart) wird dieser Startwert einmal angewendet. Mindestpause und fehlender Heizbedarf lösen keinen Lüfterbefehl aus.

Während derselben Heizfreigabe wird der Lüfter nicht bei jedem Tick zurückgesetzt; manuelle Dropdown-Änderungen bleiben bis zur nächsten automatischen Aktivierung erhalten. Raumziel, Offset, Oszillation und Heizkörper werden durch die Lüftervorgabe nicht verändert. Gleiches erneutes Speichern von Einstellungen bzw. Ändern der Zieltemperatur startet keine neue Lüftervorgabe. Ein Wechsel der Midea-Entität oder das erneute Übernehmen in Automatik übernimmt den Startwert erneut. Fehlgeschlagene Anfragen werden angezeigt und beim nächsten Regeltakt erneut versucht. Die unterliegenden Geräte müssen `medium` unterstützen; der Manager zeigt fehlende Unterstützung als Steuerungsfehler an.

Die Heizkörper eines Raums sind ab 0.2.9 in einer gemeinsamen Kachel zusammengefasst. WZ1 und WZ2 behalten jeweils ihre getrennten Ventilwerte, Heizmodi und Geräte-Sollwerte. Der Heizkörper-Energieverbrauch erscheint innerhalb dieser gemeinsamen Kachel. Midea-Stromverbrauch heute und aktuelle Leistung stehen innerhalb der Midea-Kachel; die bisherigen separaten Verbrauchskacheln entfallen. Schätzwerte und Strommessung bleiben klar gekennzeichnet, die Energiequellen weiter je Raum konfigurierbar. Auch die einzelne AZ-Heizung nutzt diese gemeinsame Raumdarstellung.

## Installation über HACS

1. In HACS → Menü → **Benutzerdefinierte Repositories**.
2. `https://github.com/gwmpvv5948-dot/Heizungsmanager` hinzufügen, Typ **Integration**.
3. **Heizungsmanager** herunterladen und Home Assistant neu starten.
4. Unter **Einstellungen → Geräte & Dienste → Integration hinzufügen → Heizungsmanager** die eigenen Räume und Entitäten konfigurieren.

Bestehende Einrichtungen können über HACS aktualisiert werden; Konfiguration,
Lernmodell und Verlauf verbleiben in HAs `.storage`. Keine Neuinstallation der Räume nötig.
Lokale Markenbilder liegen in `custom_components/heizungsmanager/brand/`.
HACS 2.0.5 nutzt teilweise noch den externen Brands-Server und benötigt dafür einen
lokalen Kompatibilitätsfix; moderne HA-Ansichten nutzen die lokalen Dateien.

## Temperaturhalten und PV-Vorrang (ab 0.3.0)

**Temperatur halten** ist die neue Voreinstellung für konfigurierte Wärmepumpen.
Der Manager beendet die Heizfreigabe nicht schon beim Erreichen des Raumziels.
Das Geräte-Soll entspricht dem Raumziel; der alte Midea-Offset wirkt nur noch
bei der weiterhin wählbaren **Ein/Aus-Regelung**. Die tatsächliche Modulation und
Verdichterzyklen bleiben Aufgabe des vorhandenen Geräts/VTherm-Reglers.
Bei Raumziel + konfigurierter Übertemperaturgrenze wird ausgeschaltet; danach erst
bei Abkühlung bis zum Raumziel und nach der Mindestpause wieder freigegeben.
Explizite Phasen ohne Wärmepumpe, Aus, Tür-/Fensterpause und ungültige Raumsensoren
haben Vorrang. Keine Änderung der bestehenden Zeitpläne oder Gerätezuordnungen.

Optional liefert ein lokal laufender **Strommanager** das PV-Signal. Verwendet
werden frische Netto-Einspeisung und Hausspeicherleistung; Hausspeicherentladung
wird abgezogen. Die gemessene eigene Wärmepumpenleistung wird hinzugezählt,
damit ihr Start nicht den eigenen PV-Vorrang sofort aufhebt. Fehlende Werte
werden als unbekannt behandelt. Drei Minuten Glättung, getrennte Schwellen
(standardmäßig 1.000 W ein / 500 W aus), fünf Minuten Bestätigung und mindestens
20 Minuten PV-Vorrang überbrücken Wolken. Alle Werte sind konfigurierbar.

PV-Vorrang betrifft nur Phasen mit **Midea + Heizkörper**: Bei kleinem
Temperaturdefizit übernimmt die freigegebene Wärmepumpe; ab standardmäßig 1 °C
Defizit dürfen die Heizkörper weiter ergänzen. Wird PV knapp oder fehlt das Signal,
bleibt die Wärmepumpe im Haltebetrieb. Es gibt keine zusätzliche Sollwertanhebung,
keine PV-bedingte Heizsperre und keinen Anspruch auf vollständige PV-Deckung.
Das aktuelle PV-Signal ist keine 24-Stunden-Prognose; im Fahrplan wird es maximal
fünf Minuten fortgeschrieben. Heizkörperfreigaben darüber hinaus folgen dem Zeitplan.


## HA-Neustart und graues Sidebar-Icon (0.3.1)

Beim Start bzw. Neuladen bleibt die Integration zunächst befehlsfrei. Sie wartet,
bis HA läuft und Raumtemperatur, konfigurierter Fensterkontakt sowie zugeordnete
Heizgeräte 30 Sekunden lang verfügbar sind. Wiederhergestellte Platzhalter zählen
nicht als gültige Daten. Fehlende Startwerte lösen kein vorsorgliches Ausschalten
aus. Der anschließende Übernahmetakt sendet ebenfalls keine Gerätebefehle.

Eine bereits laufende Midea wird einschließlich ihres Lüftermodus übernommen;
der Startlüfter wird beim Neustart nicht auf Mittel zurückgesetzt. Danach läuft
die gewählte normale Regelung weiter. Neue Heizanforderungen, Phasenwechsel,
Fensterpause und Übertemperaturschutz dürfen weiterhin Geräte steuern. Dieser
Startschutz ändert keine Einstellungen der Midea-/VTherm-Integration selbst.
Beim HA-Stop-Ereignis werden weitere Regeltakte und Gerätebefehle sofort gesperrt, auch nach bereits wartenden Anfragen. Beim Entladen der Integration werden ausschließlich die lokalen Daten gesichert.

Die Seitenleiste verwendet eine monochrome Fassung des Haus-/Sonne-/Wärme-Icons
in der von Home Assistant vorgegebenen Sidebar-Farbe (normalerweise Grau).


Bei widersprüchlichen Rückmeldungen wird ein identischer Gerätebefehl innerhalb
der 15-Sekunden-Rückmeldefrist nicht erneut gesendet. Bleibt anschließend ein
anderer Modus/Sollwert bestehen, greift die sichtbare Pause nach externer
Geräteänderung. Dies verhindert eine Befehlsflut durch Gegenregelung, ersetzt
aber nicht das Auflösen widersprüchlicher VTherm-/Geräteeinstellungen.


## Sollwert direkt am Heizkörper (0.3.1)

In Automatik wird eine erkennbare manuelle Sollwertänderung (16–24 °C in
0,5-°C-Schritten) am zugeordneten Heizkörper als temporäres Raumziel für den
ganzen Raum übernommen. Sie gilt bis zum nächsten regulären Phasenwechsel;
der gespeicherte Wochenplan bleibt unverändert. In einer Phase mit erlaubten
Heizkörpern bleibt der gemeinsame Regler für diesen manuellen Wunsch im
Heizmodus mit dem gewählten Sollwert, statt bei kleiner Temperaturabweichung
auf die 7-°C-Absenkung zurückzufallen. Fensterpause und Schutzfunktionen gelten
weiterhin. Aus/Beobachten werden dadurch nicht automatisch aktiviert.

Automatische Sollwert-Echos des gemeinsamen Reglers, Absenkung auf 7 °C und
Start-/Restore-Platzhalter werden nicht als manuelle Wünsche übernommen.
Das Panel zeigt die Übernahme und Ablaufzeit; „Zum Zeitplan zurück“ beendet sie.

Kleine Rücksprünge kumulativer Energiezähler nach HA-Neustarts werden bei Tages- und Hauswärmeberechnung abgefangen. Unklare größere Rücksprünge werden als unvollständig markiert. Bestehende verfälschte Historienwerte benötigen eine geprüfte Korrektur aus der Recorder-Historie; das Update verändert keine bereits gespeicherten Tageswerte automatisch.
