import { describe, expect, it } from "vitest";
import {
  buildMultiSourceSchemeQuery,
  classifyUnifiedInput,
  isOfficialGovDomain,
  looksLikeUrl,
  resolveEverydayAction,
} from "./router.js";

describe("unified intent router", () => {
  it("detects direct URLs and domains", () => {
    expect(looksLikeUrl("https://scholarships.gov.in")).toBe(true);
    expect(looksLikeUrl("pmkisan.gov.in/status")).toBe(true);
    expect(looksLikeUrl("fill the demo form")).toBe(false);
    expect(classifyUnifiedInput("india.gov.in")).toBe("url");
  });

  it("routes demo form requests in English and Hindi", () => {
    expect(classifyUnifiedInput("Fill the demo form for Savitri Devi")).toBe("demo");
    expect(classifyUnifiedInput("डेमो फ़ॉर्म भरें")).toBe("demo");
  });

  it("routes everyday song, video, and open-site requests", () => {
    expect(classifyUnifiedInput("play kesariya song")).toBe("action");
    const music = resolveEverydayAction("play kesariya song");
    expect(music?.kind).toBe("music");
    expect(music?.links[0].url).toContain("youtube.com/results");

    expect(classifyUnifiedInput("koi ache gane dudho")).toBe("action");
    expect(resolveEverydayAction("koi ache gane dudho")?.kind).toBe("music");
    expect(resolveEverydayAction("koi ache gane dudho")?.links[0].url).toContain("best%20hindi%20songs");

    expect(classifyUnifiedInput("how to make chai video")).toBe("action");
    expect(resolveEverydayAction("how to make chai video")?.kind).toBe("video");

    expect(classifyUnifiedInput("open youtube")).toBe("action");
    expect(resolveEverydayAction("open youtube")?.links[0].url).toBe("https://www.youtube.com");

    expect(classifyUnifiedInput("व्हाट्सएप खोलो")).toBe("action");
    expect(resolveEverydayAction("व्हाट्सएप खोलो")?.links[0].url).toBe("https://web.whatsapp.com");
  });

  it("routes government scheme queries to multi-source search", () => {
    expect(classifyUnifiedInput("farmer schemes in Bihar")).toBe("schemes");
    expect(classifyUnifiedInput("student scholarship eligibility")).toBe("schemes");
    expect(classifyUnifiedInput("किसानों के लिए सरकारी योजना")).toBe("schemes");
  });

  it("routes general queries to open web search", () => {
    expect(classifyUnifiedInput("how to renew passport online")).toBe("web");
  });

  it("tags official Indian government domains cleanly", () => {
    expect(isOfficialGovDomain("myscheme.gov.in")).toBe(true);
    expect(isOfficialGovDomain("scholarships.gov.in")).toBe(true);
    expect(isOfficialGovDomain("parivahan.nic.in")).toBe(true);
    expect(isOfficialGovDomain("example.com")).toBe(false);
  });

  it("expands scheme searches across multiple official domains", () => {
    const q = buildMultiSourceSchemeQuery("PM Kisan eligibility");
    expect(q).toContain("site:gov.in");
    expect(q).toContain("site:nic.in");
    expect(q).toContain("site:myscheme.gov.in");
  });
});
