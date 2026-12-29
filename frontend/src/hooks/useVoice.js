import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBase } from "../services/api.js";
import { recognitionLocale, resolvedLang } from "../utils/messages.js";

function getRecognitionCtor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function pickVoice(voices, lang) {
  const locale = recognitionLocale(lang).toLowerCase();
  const prefix = locale.slice(0, 2);
  const named = voices.filter((voice) => voice.lang?.toLowerCase().startsWith(prefix));
  const preferred = named.find((voice) => voice.lang?.toLowerCase() === locale);
  return preferred || named[0] || voices[0] || null;
}

/** Splits text into short natural sentences so TTS starts playing sentence 1 while prefetching the rest. */
function splitIntoChunks(text, maxChars = 420) {
  const trimmed = text.slice(0, maxChars).trim();
  if (!trimmed) return [];
  const raw = trimmed
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (raw.length <= 1) return [trimmed];

  // Keep first chunk short (~75 chars max) for the fastest possible first audio byte
  const chunks = [];
  for (const sentence of raw) {
    if (
      chunks.length > 0 &&
      chunks[chunks.length - 1].length < 40 &&
      chunks[chunks.length - 1].length + sentence.length < 110
    ) {
      chunks[chunks.length - 1] += ` ${sentence}`;
    } else {
      chunks.push(sentence);
    }
  }
  return chunks.slice(0, 4);
}

export function useVoice({ language, onFinal, onInterim, enabled = true } = {}) {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState([]);
  const [support, setSupport] = useState({
    recognition: false,
    speech: true,
    permission: "unknown",
  });

  const recognitionRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const ttsAbortRef = useRef(null);
  const runTokenRef = useRef(0);
  const lastSpokenRef = useRef("");
  const onFinalRef = useRef(onFinal);
  const onInterimRef = useRef(onInterim);
  onFinalRef.current = onFinal;
  onInterimRef.current = onInterim;

  useEffect(() => {
    const Ctor = getRecognitionCtor();
    setSupport((current) => ({
      ...current,
      recognition: Boolean(Ctor),
      speech: true,
    }));

    const synthAvailable = typeof window !== "undefined" && "speechSynthesis" in window;
    if (!synthAvailable) return undefined;
    const load = () => setVoices(window.speechSynthesis.getVoices() || []);
    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", load);
  }, []);

  const stopSpeech = useCallback(() => {
    runTokenRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        /* ignore */
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      try {
        URL.revokeObjectURL(audioUrlRef.current);
      } catch {
        /* ignore */
      }
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  const speakBrowserFallback = useCallback(
    (text, lang) => {
      if (typeof window === "undefined" || !window.speechSynthesis) {
        setSpeaking(false);
        return false;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      const resolved = resolvedLang(lang || language);
      utterance.lang = recognitionLocale(resolved);
      const voice = pickVoice(voices, resolved);
      if (voice) utterance.voice = voice;
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
      setSpeaking(true);
      return true;
    },
    [language, voices],
  );

  const speak = useCallback(
    (text, { lang, key } = {}) => {
      const clean = String(text || "")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/[*_#`]+/g, "")
        .trim();
      if (!clean || typeof window === "undefined") return false;
      if (key && lastSpokenRef.current === key) return false;
      if (key) lastSpokenRef.current = key;

      stopSpeech();
      const token = runTokenRef.current;
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setSpeaking(true);

      const chunks = splitIntoChunks(clean);
      if (!chunks.length) {
        setSpeaking(false);
        return false;
      }

      const fetchChunk = (chunkText) =>
        fetch(`${getApiBase()}/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: chunkText }),
          signal: controller.signal,
        }).then(async (response) => {
          if (!response.ok) throw new Error(`tts_http_${response.status}`);
          return response.blob();
        });

      const playBlob = (blob) =>
        new Promise((resolve, reject) => {
          if (token !== runTokenRef.current || controller.signal.aborted) {
            resolve(false);
            return;
          }
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audioRef.current = audio;
          const cleanup = () => {
            if (audioUrlRef.current === url) {
              URL.revokeObjectURL(url);
              audioUrlRef.current = null;
            }
            if (audioRef.current === audio) audioRef.current = null;
          };
          audio.onended = () => {
            cleanup();
            resolve(true);
          };
          audio.onerror = () => {
            cleanup();
            reject(new Error("audio_error"));
          };
          audio.play().catch((err) => {
            cleanup();
            reject(err);
          });
        });

      // Fetch chunk #1 first (avoids triggering concurrent Gemini TTS 429 rate limits).
      // Only start fetching the next chunk once the previous one is already playing.
      const blobPromises = new Array(chunks.length).fill(null);
      const startChunk = (idx) => {
        if (idx >= chunks.length || blobPromises[idx]) return blobPromises[idx];
        blobPromises[idx] = fetchChunk(chunks[idx]).catch(async (err) => {
          // Single quick retry on transient 429/503 before giving up on this chunk
          if (err?.name === "AbortError" || token !== runTokenRef.current) throw err;
          await new Promise((r) => setTimeout(r, 450));
          if (token !== runTokenRef.current || controller.signal.aborted) throw err;
          return fetchChunk(chunks[idx]);
        });
        return blobPromises[idx];
      };

      (async () => {
        let playedAnyGemini = false;
        try {
          for (let i = 0; i < chunks.length; i += 1) {
            if (token !== runTokenRef.current || controller.signal.aborted) return;
            const blob = await startChunk(i);
            if (token !== runTokenRef.current || controller.signal.aborted) return;
            // Prefetch ONLY the single next chunk while this one plays (at most 1 in-flight)
            if (i + 1 < chunks.length) {
              startChunk(i + 1).catch(() => {});
            }
            await playBlob(blob);
            playedAnyGemini = true;
          }
          if (token === runTokenRef.current) setSpeaking(false);
        } catch (error) {
          if (error?.name === "AbortError" || token !== runTokenRef.current) return;
          // Only fall back to browser voice if Gemini TTS never started at all
          if (!playedAnyGemini) {
            speakBrowserFallback(clean, lang);
          } else {
            setSpeaking(false);
          }
        }
      })();

      return true;
    },
    [speakBrowserFallback, stopSpeech],
  );

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    }
    recognitionRef.current = null;
    setListening(false);
  }, []);

  const startListening = useCallback(async () => {
    if (!enabled) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setSupport((current) => ({ ...current, recognition: false }));
      return;
    }

    stopSpeech();
    stopListening();

    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({ name: "microphone" });
        setSupport((current) => ({ ...current, permission: status.state }));
        if (status.state === "denied") return;
      } catch {
        /* Safari and some Chromium builds omit microphone from permissions */
      }
    }

    const recognition = new Ctor();
    recognition.lang = recognitionLocale(language);
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognition.onerror = (event) => {
      const err = event?.error;
      if (err === "not-allowed") {
        setSupport((current) => ({ ...current, permission: "denied" }));
      }
      setListening(false);
      recognitionRef.current = null;
    };
    recognition.onresult = (event) => {
      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript || "";
        if (result.isFinal) finalText += text;
        else interim += text;
      }
      if (interim) onInterimRef.current?.(interim);
      if (finalText) onFinalRef.current?.(finalText.trim());
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  }, [enabled, language, stopListening, stopSpeech]);

  useEffect(
    () => () => {
      stopListening();
      stopSpeech();
    },
    [stopListening, stopSpeech],
  );

  return {
    listening,
    speaking,
    support,
    voices,
    startListening,
    stopListening,
    speak,
    stopSpeech,
  };
}
