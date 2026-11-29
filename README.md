# Suflera

Notatki ze spotkań, zanim się rozłączysz. Suflera nagrywa rozmowę w Teams, Google Meet lub Zoom bezpośrednio na komputerze (bez bota w spotkaniu), a po spotkaniu daje podsumowanie, listę zadań i gotowy mail do klienta. Po polsku.

Wersja 1 to aplikacja na Maca. Wersja na Windows korzysta z tego samego kodu (Tauri), więc dojdzie bez przepisywania.

## Co jest w repozytorium

| Katalog | Co to jest |
| --- | --- |
| `apps/desktop` | Aplikacja na Maca/Windows: Tauri 2 (Rust) + React. Nagrywa mikrofon i dźwięk komputera na dwie ścieżki, pokazuje notatki. |
| `services/api` | Serwer: transkrypcja po polsku (Deepgram nova-3) i notatki + mail (Claude). Klucze API są tylko tutaj, nigdy w aplikacji. |
| `docs/architecture.md` | Jak to działa i dlaczego tak. |

## Uruchomienie na Macu

Wymagania: macOS 14.6 lub nowszy (nagrywanie dźwięku systemu), Node 22, Rust.

```bash
xcode-select --install                     # narzędzia Xcode (kompilator)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
brew install node@22                       # albo nvm
```

Serwer (w jednym terminalu):

```bash
cd services/api
cp .env.example .env    # uzupełnij ANTHROPIC_API_KEY, DEEPGRAM_API_KEY i SUFLERA_API_KEYS
npm install
npm run dev             # http://localhost:8787
```

Aplikacja (w drugim terminalu):

```bash
cd apps/desktop
npm install
npm run tauri dev
```

Przy pierwszym uruchomieniu aplikacja poprosi o adres serwera (`http://localhost:8787`) i klucz (jeden z `SUFLERA_API_KEYS`). Przycisk „Zezwól i sprawdź” wywoła systemowe pytania o mikrofon i nagrywanie dźwięku systemu.

Wskazówka: nagrywaj w słuchawkach. Na głośnikach mikrofon łapie też głos klienta i w transkrypcji pojawi się on dwa razy.

## Testy

```bash
cd apps/desktop && npm test && (cd src-tauri && cargo test)
cd services/api && npm test
```

CI sprawdza też kompilację na macOS i Windows (`.github/workflows/ci.yml`).

## Dalej (poza MVP)

- Podpowiedzi na żywo z bazy wiedzy firmy (wersja 2).
- Konta firm i historia spotkań na serwerze zamiast `localStorage`, klucz w pęku kluczy systemu.
- Szkic maila w Gmailu/Outlooku zamiast `mailto:`.
- Podpisana i notaryzowana wersja `.dmg` (wymaga konta Apple Developer).
