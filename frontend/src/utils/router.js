const DEMO_PATTERNS = [
  /\bdemo\s+form\b/i,
  /\bmock\s+form\b/i,
  /\bfake\s+form\b/i,
  /\btest\s+form\b/i,
  /डेमो\s*फ़ॉर्म/,
  /डेमो\s*फॉर्म/,
];

const SCHEME_PATTERNS = [
  /\bmyscheme\b/i,
  /\bscheme(s)?\b/i,
  /\byojana\b/i,
  /\bscholarship(s)?\b/i,
  /\bpension(s)?\b/i,
  /\bsubsid(y|ies)\b/i,
  /\bpm[\s-]?kisan\b/i,
  /\bayushman\b/i,
  /\bpradhan\s*mantri\b/i,
  /\bgovt\b/i,
  /\bgovernment\b/i,
  /\bsarkari\b/i,
  /योजना/,
  /छात्रवृत्ति/,
  /पेंशन/,
  /सरकारी/,
  /सब्सिडी/,
];

const KNOWN_SITES = [
  { keys: ["youtube", "यूट्यूब"], name: "YouTube", url: "https://www.youtube.com" },
  { keys: ["google", "गूगल"], name: "Google", url: "https://www.google.com" },
  { keys: ["gmail", "जीमेल"], name: "Gmail", url: "https://mail.google.com" },
  { keys: ["whatsapp", "व्हाट्सएप"], name: "WhatsApp Web", url: "https://web.whatsapp.com" },
  { keys: ["maps", "google maps", "मैप्स"], name: "Google Maps", url: "https://maps.google.com" },
  { keys: ["wikipedia", "विकिपीडिया"], name: "Wikipedia", url: "https://www.wikipedia.org" },
  { keys: ["amazon", "अमेज़न"], name: "Amazon India", url: "https://www.amazon.in" },
  { keys: ["flipkart", "फ्लिपकार्ट"], name: "Flipkart", url: "https://www.flipkart.com" },
  { keys: ["irctc", "train", "railway"], name: "IRCTC", url: "https://www.irctc.co.in" },
  { keys: ["digilocker", "डिजिलॉकर"], name: "DigiLocker", url: "https://www.digilocker.gov.in" },
  { keys: ["india.gov", "india portal"], name: "India.gov.in", url: "https://www.india.gov.in" },
  { keys: ["myscheme"], name: "myScheme", url: "https://www.myscheme.gov.in" },
  { keys: ["instagram", "इंस्टाग्राम"], name: "Instagram", url: "https://www.instagram.com" },
  { keys: ["facebook", "फेसबुक"], name: "Facebook", url: "https://www.facebook.com" },
  { keys: ["spotify", "स्पॉटिफाई"], name: "Spotify", url: "https://open.spotify.com" },
];

const MEDIA_SONG_PATTERN =
  /\b(play|song|songs|music|gaana|gana|gaane|gane|geet|bhajan|ghazal|playlist|lofi|track|chalao|bajao|sunao|suno)\b|गाना|गाने|सॉन्ग|बजाओ|सुनाओ|गीत|भजन/i;
const MEDIA_VIDEO_PATTERN =
  /\b(video|videos|watch|tutorial|youtube|dekhna|dikhao|dikha)\b|वीडियो|यूट्यूब|देखना|दिखाओ/i;
const OPEN_PATTERN = /\b(open|launch|go to|visit|kholo|kholen|chalu karo)\b|खोलो|खोलें|चालू करो/i;

export function looksLikeUrl(value) {
  const s = String(value || "").trim();
  if (!s || s.includes(" ")) return false;
  if (/^https?:\/\//i.test(s)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s);
}

export function isOfficialGovDomain(domain) {
  const d = String(domain || "").trim().toLowerCase().replace(/\.$/, "");
  return d.endsWith(".gov.in") || d.endsWith(".nic.in") || d === "gov.in" || d === "nic.in";
}

function cleanMediaQuery(text) {
  return String(text || "")
    .replace(
      /\b(play|watch|open|find|search|on|in|me|a|the|koi|kuch|song|songs|music|video|videos|youtube|spotify|gaana|gana|gaane|gane|dudho|dhundo|dhundho|batao|chalao|bajao|sunao|suno|dikhao|please)\b/gi,
      " ",
    )
    .replace(/गाना|गाने|सॉन्ग|बजाओ|सुनाओ|गीत|वीडियो|यूट्यूब|पर|खोलो|खोलें|चालू करो|ढूंढो|खोजो|कोई/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveEverydayAction(rawText) {
  const text = String(rawText || "").trim();
  if (!text || looksLikeUrl(text)) return null;
  if (DEMO_PATTERNS.some((re) => re.test(text))) return null;

  // Song / music playback shortcut
  if (MEDIA_SONG_PATTERN.test(text)) {
    const cleaned = cleanMediaQuery(text);
    const q = cleaned
      ? /^(ache|acche|achhe|best|good|top)$/i.test(cleaned)
        ? "best hindi songs"
        : cleaned
      : "best hindi songs";
    const encoded = encodeURIComponent(q);
    return {
      kind: "music",
      title: `Play: ${q}`,
      titleHi: `चलाएँ: ${q}`,
      subtitle: "Ready to play on YouTube Music or Spotify.",
      subtitleHi: "YouTube या Spotify पर सुनने के लिए तैयार।",
      query: q,
      links: [
        {
          label: "Play on YouTube",
          labelHi: "YouTube पर चलाएँ",
          url: `https://www.youtube.com/results?search_query=${encoded}`,
          domain: "youtube.com",
          primary: true,
        },
        {
          label: "Search Spotify",
          labelHi: "Spotify पर खोजें",
          url: `https://open.spotify.com/search/${encoded}`,
          domain: "open.spotify.com",
          primary: false,
        },
      ],
    };
  }

  // Video search shortcut (when not simply "open youtube")
  if (MEDIA_VIDEO_PATTERN.test(text) && !OPEN_PATTERN.test(text)) {
    const q = cleanMediaQuery(text) || text;
    const encoded = encodeURIComponent(q);
    return {
      kind: "video",
      title: `Watch: ${q}`,
      titleHi: `वीडियो: ${q}`,
      subtitle: "Open matching videos directly on YouTube.",
      subtitleHi: "YouTube पर संबंधित वीडियो तुरंत खोलें।",
      query: q,
      links: [
        {
          label: "Watch on YouTube",
          labelHi: "YouTube पर देखें",
          url: `https://www.youtube.com/results?search_query=${encoded}`,
          domain: "youtube.com",
          primary: true,
        },
      ],
    };
  }

  // Open a known website shortcut
  if (OPEN_PATTERN.test(text)) {
    const low = text.toLowerCase();
    for (const site of KNOWN_SITES) {
      if (site.keys.some((k) => low.includes(k))) {
        let domain = "";
        try {
          domain = new URL(site.url).hostname;
        } catch {
          domain = "";
        }
        return {
          kind: "open_site",
          title: `Open ${site.name}`,
          titleHi: `${site.name} खोलें`,
          subtitle: "One-click launch in a new browser tab.",
          subtitleHi: "नई टैब में तुरंत खोलें।",
          query: site.name,
          links: [
            {
              label: `Open ${site.name}`,
              labelHi: `${site.name} खोलें`,
              url: site.url,
              domain,
              primary: true,
            },
          ],
        };
      }
    }
  }

  return null;
}

export function classifyUnifiedInput(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return "web";
  if (looksLikeUrl(text)) return "url";
  if (DEMO_PATTERNS.some((re) => re.test(text))) return "demo";
  if (resolveEverydayAction(text)) return "action";
  if (SCHEME_PATTERNS.some((re) => re.test(text))) return "schemes";
  return "web";
}

export function buildMultiSourceSchemeQuery(rawText) {
  const text = String(rawText || "").trim();
  if (/site:/i.test(text)) return text;
  return `${text} (site:gov.in OR site:nic.in OR site:myscheme.gov.in)`;
}
