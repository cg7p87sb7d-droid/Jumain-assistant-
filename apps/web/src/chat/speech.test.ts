import { describe, expect, test } from "bun:test";

import { speakableText, speechSupported } from "./speech";

describe("speakableText", () => {
  test("keeps a plain French reply as it is", () => {
    expect(speakableText("Bonjour ! Comment puis-je vous aider ?")).toBe(
      "Bonjour ! Comment puis-je vous aider ?"
    );
  });

  test("replaces a cited URL with something pronounceable", () => {
    expect(
      speakableText("Selon Le Monde (https://www.lemonde.fr/article-123), il pleut.")
    ).toBe("Selon Le Monde (lien en description), il pleut.");
  });

  test("strips markdown symbols and collapses whitespace", () => {
    expect(speakableText("## Titre\n\n-  point   un  \n*gras*")).toBe(
      "Titre - point un gras"
    );
  });

  test("reduces a reply with nothing readable to nothing", () => {
    expect(speakableText("  \n\t ")).toBe("");
  });
});

describe("speechSupported", () => {
  test("answers false where the browser has no speech synthesis", () => {
    expect(speechSupported()).toBe(false);
  });
});
