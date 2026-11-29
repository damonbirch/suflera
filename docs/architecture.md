# Architektura Suflery (MVP)

## Przepływ

1. Użytkownik klika „Nagrywaj” (w oknie albo w ikonie w pasku menu).
2. Rust (`apps/desktop/src-tauri/src/audio.rs`) otwiera dwa strumienie przez `cpal`:
   - mikrofon → `mic.wav` (głos użytkownika),
   - dźwięk z komputera (loopback) → `system.wav` (głos klienta z Teams/Meet/Zoom).
   Na macOS 14.6+ `cpal` robi to przez Core Audio process tap, na Windows przez WASAPI loopback. Obie ścieżki są mono, 16 kHz, 16 bit, zapisywane w katalogu danych aplikacji.
3. Po „Zakończ” aplikacja wysyła obie ścieżki do serwera (`upload.rs`, `POST /v1/meetings`, klucz w nagłówku `Authorization: Bearer`).
4. Serwer (`services/api`) transkrybuje każdą ścieżkę osobno w Deepgram (nova-3, `language=pl`) i skleja słowa według czasu w wypowiedzi. Dzięki dwóm ścieżkom wiadomo, kto mówi, bez rozpoznawania głosów.
5. Claude dostaje transkrypcję i zwraca notatki w stałym formacie (zod → structured outputs): cel, ustalenia, obiekcje, następne kroki, zadania, mail.
6. Aplikacja zapisuje spotkanie lokalnie i pokazuje je w zakładkach: Podsumowanie, Zadania, Transkrypcja, Mail do klienta.

Jeśli serwer nie odpowie, nagranie zostaje na dysku i na liście jako „Błąd, spróbuj ponownie”.

## Dlaczego tak

- **Tauri zamiast Swift/Electron**: jeden kod na Maca i Windows, mała aplikacja (kilka MB), dostęp do dźwięku systemu z Rusta.
- **Nagrywanie na komputerze zamiast bota w spotkaniu**: działa w każdym komunikatorze, klient nie widzi obcego uczestnika. Obowiązek poinformowania o nagrywaniu zostaje po stronie użytkownika; aplikacja daje gotową formułkę do wklejenia na czat.
- **Klucze API tylko na serwerze**: aplikacja zna jedynie klucz Suflery, który można odebrać firmie.

## Znane ograniczenia MVP

- Historia spotkań w `localStorage` (jedno urządzenie).
- Klucz Suflery w `localStorage`; docelowo pęk kluczy systemu.
- Brak podpisu i notaryzacji aplikacji (potrzebne konto Apple Developer, 99 USD rocznie).
- Echo przy rozmowie na głośnikach (mikrofon łapie klienta).
