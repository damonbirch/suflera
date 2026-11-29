import type { Meeting } from "./types";

/** Przykładowe spotkanie, żeby nowy użytkownik od razu zobaczył, co dostanie po rozmowie. */
export function exampleMeeting(): Meeting {
  return {
    id: "example",
    example: true,
    title: "Przykład: rozmowa o ofercie wdrożenia",
    createdAt: new Date().toISOString(),
    durationSecs: 42 * 60,
    transcript: [
      { speaker: "me", start: 0, end: 6, text: "Dzień dobry, dziękuję za czas. Zacznijmy od tego, co jest dla Państwa najważniejsze." },
      { speaker: "client", start: 7, end: 18, text: "Chcemy sprawdzić, czy wdrożenie zmieści się w budżecie na pierwszy kwartał i kto u nas poprowadzi projekt." },
      { speaker: "me", start: 19, end: 27, text: "Proponuję pilotaż w jednym dziale, a potem decyzję o całej firmie." },
      { speaker: "client", start: 28, end: 37, text: "To brzmi rozsądnie. Martwi nas tylko integracja z naszym CRM." },
    ],
    analysis: {
      goal: "Klient chce ocenić, czy wdrożenie zmieści się w budżecie na pierwszy kwartał i kto po jego stronie poprowadzi projekt.",
      agreements: [
        "Start pilotażu w jednym dziale, potem decyzja o całej firmie.",
        "Klient potrzebuje oferty w dwóch wariantach.",
      ],
      objections: ["Obawa o czas wdrożenia przy obecnym obciążeniu zespołu.", "Pytanie o integrację z obecnym systemem CRM."],
      nextSteps: ["Wysłać ofertę i harmonogram pilotażu.", "Umówić rozmowę z działem IT klienta."],
      tasks: [
        { title: "Przygotować ofertę w dwóch wariantach", owner: "me", due: null },
        { title: "Wysłać harmonogram pilotażu", owner: "me", due: null },
        { title: "Umówić rozmowę z działem IT", owner: "client", due: null },
      ],
      email: {
        subject: "Podsumowanie naszej rozmowy i kolejne kroki",
        body:
          "Dzień dobry,\n\ndziękuję za dzisiejszą rozmowę. Poniżej krótkie podsumowanie ustaleń:\n\n" +
          "- zaczynamy od pilotażu w jednym dziale,\n- przygotuję ofertę w dwóch wariantach,\n" +
          "- do omówienia z Państwa działem IT: integracja z obecnym CRM.\n\n" +
          "Czy pasuje Państwu rozmowa z IT w przyszłym tygodniu?\n\nPozdrawiam",
      },
    },
  };
}
