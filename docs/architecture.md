# Architektura Suflery (MVP)

## Przepływ

1. Suflera czuwa w pasku menu i co 2 s sprawdza w Core Audio, która aplikacja nagrywa z mikrofonu (`meeting_detect.rs`). Gdy Teams, Zoom, Slack, Webex albo przeglądarka (Meet) trzyma mikrofon dłużej niż 4 s, Suflera pokazuje powiadomienie i okno z przyciskiem „Nagrywaj”. Nagrywanie startuje dopiero po kliknięciu, żeby był moment na uprzedzenie rozmówcy. Użytkownik może też kliknąć „Nagrywaj” sam (w oknie albo w ikonie w pasku menu).
   Nagranie zaczęte z wykrytego spotkania kończy się samo, gdy aplikacja odda mikrofon na 15 s. Na Windows wykrywanie jeszcze nie działa.
2. Po starcie nagrywania Suflera szuka w kalendarzu macOS (EventKit, `calendar.rs`) wydarzenia, które trwa teraz albo zaczyna się w ciągu 10 minut. Bierze z niego tytuł i uczestników z adresami e-mail (bez samego użytkownika). Konta Google i Outlook/Exchange dodane do aplikacji Kalendarz działają bez osobnego logowania. Tytuł opisuje notatki, uczestnicy trafiają do pola „Do” w mailu i do promptu (imiona przy zadaniach). Na Windows kalendarz jeszcze nie działa (docelowo Microsoft Graph).
3. Rust (`apps/desktop/src-tauri/src/audio.rs`) otwiera dwa strumienie przez `cpal`:
   - mikrofon → `mic.wav` (głos użytkownika),
   - dźwięk z komputera (loopback) → `system.wav` (głos klienta z Teams/Meet/Zoom).
   Na macOS 14.6+ `cpal` robi to przez Core Audio process tap, na Windows przez WASAPI loopback. Obie ścieżki są mono, 16 kHz, 16 bit, zapisywane w katalogu danych aplikacji.
4. Po „Zakończ” aplikacja rozpoznaje mowę na komputerze (`transcribe.rs`): Whisper large-v3-turbo przez whisper.cpp, na Macu na GPU (Metal), osobno dla każdej ścieżki. Fragmenty z prawie ciszą są odrzucane, bo Whisper potrafi w ciszy „usłyszeć” zdania, których nie było. Model (ok. 550 MB) aplikacja pobiera raz, w tle, po pierwszym uruchomieniu.
5. Aplikacja skleja fragmenty obu ścieżek według czasu w wypowiedzi (`src/lib/transcript.ts`). Dzięki dwóm ścieżkom wiadomo, kto mówi, bez rozpoznawania głosów.
6. Na serwer (`upload.rs`, `POST /v1/meetings`, klucz w nagłówku `Authorization: Bearer`) idzie tylko tekst. Claude zwraca notatki w stałym formacie (zod → structured outputs): cel, ustalenia, obiekcje, następne kroki, zadania, mail.
7. Aplikacja zapisuje spotkanie lokalnie i pokazuje je w zakładkach: Podsumowanie, Zadania, Transkrypcja, Mail do klienta.

Jeśli serwer nie odpowie, nagranie i gotowa transkrypcja zostają na komputerze, a spotkanie czeka na liście z przyciskiem „Spróbuj ponownie” (bez ponownej transkrypcji).

## Dlaczego tak

- **Tauri zamiast Swift/Electron**: jeden kod na Maca i Windows, mała aplikacja (kilka MB), dostęp do dźwięku systemu z Rusta.
- **Nagrywanie na komputerze zamiast bota w spotkaniu**: działa w każdym komunikatorze, klient nie widzi obcego uczestnika. Obowiązek poinformowania o nagrywaniu zostaje po stronie użytkownika; aplikacja daje gotową formułkę do wklejenia na czat.
- **Transkrypcja na komputerze (Whisper)**: zero kosztów za minutę nagrania, a nagrania klientów nie opuszczają komputera. Koszt: jednorazowe pobranie modelu i kilka minut liczenia po godzinnym spotkaniu.
- **Klucze API tylko na serwerze**: aplikacja zna jedynie klucz Suflery, który można odebrać firmie.

## Znane ograniczenia MVP

- Historia spotkań w `localStorage` (jedno urządzenie).
- Klucz Suflery w `localStorage`; docelowo pęk kluczy systemu.
- Brak podpisu i notaryzacji aplikacji (potrzebne konto Apple Developer, 99 USD rocznie).
- Echo przy rozmowie na głośnikach (mikrofon łapie klienta).
- Na Windows bez karty graficznej transkrypcja liczy się na procesorze, wolniej niż na Macu.
