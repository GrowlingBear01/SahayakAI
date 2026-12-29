import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, isHealthy } from "../services/api.js";
import { eventKey, fieldsWithKeys, isHttpUrl } from "../utils/approval.js";
import {
  TERMINAL_STATES,
  eventMessage,
  isActiveTask,
  isStopCommand,
  resolvedLang,
} from "../utils/messages.js";
import { isVoiceSendCommand } from "../utils/voice.js";
import { useTaskEvents } from "./useTaskEvents.js";
import { useVoice } from "./useVoice.js";

const PREFS_KEY = "sahayakai.prefs.v1";

function loadPrefs() {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePrefs(prefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}

function extractStreamingUrl(data) {
  const candidate = data?.streaming_url || data?.live_url || data?.browser_url;
  return isHttpUrl(candidate) ? candidate : null;
}

function approvalFromEvent(event) {
  const data = event?.data || {};
  if (!data.approval_id) return null;
  return data;
}

function resultFromEvent(event) {
  if (!TERMINAL_STATES.has(event?.state)) return null;
  const data = event.data || {};
  return {
    state: event.state,
    evidence: data.evidence || null,
    summary_en: data.summary_en || event.message_en,
    summary_hi: data.summary_hi || event.message_hi,
    reason: data.reason || null,
    needs_human_kind: data.needs_human_kind || null,
    human_action_url: data.human_action_url || null,
    note: data.note || null,
    links: data.links || data.official_links || [],
    flow_id: data.flow_id || null,
    schemes: Array.isArray(data.schemes) ? data.schemes : [],
    web_answer: data.web_answer || null,
    web_sources: Array.isArray(data.web_sources) ? data.web_sources : [],
    selected_site: data.selected_site || null,
    offer_demo: data.offer_demo === true,
  };
}

function resultFromSnapshot(snapshot) {
  if (!snapshot || !TERMINAL_STATES.has(snapshot.state)) return null;
  const selectedSite = (snapshot.web_candidates || []).find(
    (c) => c.url === snapshot.selected_site_url,
  );
  return {
    state: snapshot.state,
    evidence: snapshot.evidence || null,
    summary_en: snapshot.error || snapshot.state,
    summary_hi: snapshot.error_hi || snapshot.error || snapshot.state,
    reason: snapshot.reason || null,
    needs_human_kind: snapshot.needs_human_kind || null,
    human_action_url: snapshot.human_action_url || null,
    flow_id: snapshot.flow_id || null,
    schemes: Array.isArray(snapshot.schemes) ? snapshot.schemes : [],
    web_answer: snapshot.web_answer || null,
    web_sources: Array.isArray(snapshot.web_sources) ? snapshot.web_sources : [],
    selected_site: selectedSite || null,
    offer_demo:
      snapshot.flow_id === "myscheme_discovery" &&
      ["could_not_finish", "outcome_unknown"].includes(snapshot.state),
  };
}

export function useAssistant() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [language, setLanguage] = useState(
    ["en", "hi", "auto"].includes(initialPrefs.language) ? initialPrefs.language : "en",
  );
  const [flow, setFlow] = useState(
    ["auto", "demo", "discovery", "web"].includes(initialPrefs.flow)
      ? initialPrefs.flow
      : "demo",
  );
  const [autoSpeak, setAutoSpeak] = useState(
    typeof initialPrefs.autoSpeak === "boolean" ? initialPrefs.autoSpeak : true,
  );

  const [typed, setTyped] = useState("");
  const [transcript, setTranscript] = useState("");
  const [userUtterance, setUserUtterance] = useState("");
  const [assistantText, setAssistantText] = useState("");
  const [messages, setMessages] = useState([]);
  const [taskId, setTaskId] = useState(null);
  const [task, setTask] = useState(null);
  const [taskState, setTaskState] = useState(null);
  const [progress, setProgress] = useState([]);
  const [approval, setApproval] = useState(null);
  const [streamingUrl, setStreamingUrl] = useState(null);
  const [liveBrowserAction, setLiveBrowserAction] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [connection, setConnection] = useState("checking");
  const [runtimeStatus, setRuntimeStatus] = useState(null);
  const [toast, setToast] = useState(null);
  const [health, setHealth] = useState(null);
  const [flows, setFlows] = useState([]);
  const [history, setHistory] = useState([]);
  const [flowMismatch, setFlowMismatch] = useState(false);
  const [voiceError, setVoiceError] = useState(null);
  const [voiceDraftPending, setVoiceDraftPending] = useState(false);
  const [lastEvent, setLastEvent] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const spokenKeys = useRef(new Set());
  const inFlight = useRef(false);
  const answering = useRef(false);
  const approvalLock = useRef(null);
  const taskIdRef = useRef(null);
  const taskStateRef = useRef(null);
  const typedRef = useRef(typed);
  const voiceDraftPendingRef = useRef(false);
  const voiceDraftTextRef = useRef("");
  const startTaskRef = useRef(async () => {});
  const flowRef = useRef(flow);
  const languageRef = useRef(language);
  const autoSpeakRef = useRef(autoSpeak);
  const speakRef = useRef(() => {});
  const stopTaskRef = useRef(async () => {});
  const lastMessageRef = useRef("");

  taskIdRef.current = taskId;
  taskStateRef.current = taskState;
  typedRef.current = typed;
  flowRef.current = flow;
  languageRef.current = language;
  autoSpeakRef.current = autoSpeak;

  useEffect(() => {
    savePrefs({ language, flow, autoSpeak });
  }, [language, flow, autoSpeak]);

  // Track elapsed time for active tasks
  useEffect(() => {
    const running =
      taskState === "planning" || taskState === "working" || taskState === "submitting";
    if (!running) return undefined;
    const started = Date.now() - elapsedSeconds * 1000;
    const interval = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [taskState]); // eslint-disable-line react-hooks/exhaustive-deps

  const appendMessage = useCallback((role, text, state = null) => {
    const trimmed = String(text || "").trim();
    if (!trimmed) return;
    const dedupeKey = `${role}:${state || ""}:${trimmed}`;
    if (lastMessageRef.current === dedupeKey) return;
    lastMessageRef.current = dedupeKey;
    setMessages((current) => [
      ...current,
      {
        id: `${Date.now()}-${current.length}`,
        role,
        text: trimmed,
        state,
        ts: new Date().toISOString(),
      },
    ]);
  }, []);

  const maybeSpeak = useCallback((text, opts) => {
    if (!autoSpeakRef.current) return;
    speakRef.current(text, opts);
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const payload = await api.listTasks(25);
      if (Array.isArray(payload?.tasks)) setHistory(payload.tasks);
    } catch {
      /* older backends or offline — ignore silently */
    }
  }, []);

  const applyEvent = useCallback(
    (event) => {
      if (!event || (taskIdRef.current && event.task_id && event.task_id !== taskIdRef.current)) {
        return;
      }
      const lang = languageRef.current;
      setLastEvent(event);
      setTaskState(event.state);
      setConnection("live");
      const text = eventMessage(event, lang);
      if (text) {
        setAssistantText(text);
        if (
          event.state === "needs_info" ||
          event.state === "waiting_for_approval" ||
          TERMINAL_STATES.has(event.state)
        ) {
          appendMessage("assistant", text, event.state);
        }
      }

      const url = extractStreamingUrl(event.data);
      if (url) setStreamingUrl(url);
      if (typeof event.data?.action === "string" && event.data.action.trim()) {
        setLiveBrowserAction(event.data.action.trim());
      }

      setProgress((current) => {
        const key = eventKey(event);
        if (current.some((item) => eventKey(item) === key)) return current;
        return [...current, event].slice(-24);
      });

      if (event.state === "waiting_for_approval") {
        const nextApproval = approvalFromEvent(event);
        setApproval(nextApproval);
        const selectedSite = flowRef.current === "demo" ? "demo" : "real";
        setFlowMismatch(Boolean(nextApproval?.site_kind && nextApproval.site_kind !== selectedSite));
        const fields = fieldsWithKeys(nextApproval, {});
        const readback =
          resolvedLang(lang) === "hi"
            ? nextApproval?.read_back_hi || text
            : nextApproval?.read_back_en || text;
        const values = fields
          .map((field) => `${field.label_en || field.label_hi}: ${field.value}`)
          .join(". ");
        const key = eventKey(event);
        if (key && !spokenKeys.current.has(key)) {
          spokenKeys.current.add(key);
          maybeSpeak(`${readback} ${values}`, { lang, key });
        }
      } else {
        setApproval(null);
        const key = eventKey(event);
        if (text && key && !spokenKeys.current.has(key)) {
          spokenKeys.current.add(key);
          maybeSpeak(text, { lang, key });
        }
      }

      const nextResult = resultFromEvent(event);
      if (nextResult) {
        setResult(nextResult);
        setBusy(false);
        inFlight.current = false;
        refreshHistory();
      }
    },
    [appendMessage, maybeSpeak, refreshHistory],
  );

  const updateTyped = useCallback((value) => {
    const text = String(value ?? "");
    typedRef.current = text;
    setTyped(text);
  }, []);

  const voice = useVoice({
    language,
    onInterim: setTranscript,
    onFinal: (text) => {
      if (
        voiceDraftPendingRef.current &&
        isVoiceSendCommand(text) &&
        typedRef.current.trim()
      ) {
        const request = typedRef.current.trim();
        voiceDraftPendingRef.current = false;
        setVoiceDraftPending(false);
        setTranscript(voiceDraftTextRef.current);
        startTaskRef.current(request);
        return;
      }

      setTranscript(text);
      updateTyped(text);
      if (isStopCommand(text) && taskIdRef.current && isActiveTask(taskStateRef.current)) {
        voiceDraftPendingRef.current = false;
        setVoiceDraftPending(false);
        stopTaskRef.current();
        return;
      }
      voiceDraftTextRef.current = text;
      voiceDraftPendingRef.current = true;
      setVoiceDraftPending(true);
      maybeSpeak(text, {
        lang: languageRef.current,
        key: `voice-review:${Date.now()}`,
      });
    },
  });

  speakRef.current = voice.speak;

  const refreshHealth = useCallback(async () => {
    try {
      const payload = await api.health();
      const ok = isHealthy(payload);
      setHealth(payload);
      setConnection(ok ? "ok" : "unavailable");
      if (ok) {
        try {
          setFlows(await api.flows());
        } catch {
          setFlows([]);
        }
        try {
          setRuntimeStatus(await api.status());
        } catch {
          setRuntimeStatus(null);
        }
        refreshHistory();
      }
      return ok;
    } catch {
      setHealth(null);
      setRuntimeStatus(null);
      setConnection("unavailable");
      return false;
    }
  }, [refreshHistory]);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    if (!approval?.site_kind) {
      setFlowMismatch(false);
      return;
    }
    const selectedSite = flow === "demo" ? "demo" : "real";
    setFlowMismatch(approval.site_kind !== selectedSite);
  }, [approval, flow]);

  useTaskEvents(taskId, {
    enabled: Boolean(taskId) && !TERMINAL_STATES.has(taskState),
    onEvent: applyEvent,
    onError: async (reason) => {
      if (reason === "malformed_event") {
        setToast({ kind: "error", messageKey: "sseLost" });
        return;
      }
      setConnection("disconnected");
      setToast({ kind: "warning", messageKey: "sseLost" });
      if (!taskIdRef.current) return;
      try {
        const snapshot = await api.getTask(taskIdRef.current);
        setTask(snapshot);
        setTaskState(snapshot.state);
        const snapResult = resultFromSnapshot(snapshot);
        if (snapResult) {
          setResult(snapResult);
          setBusy(false);
          inFlight.current = false;
          refreshHistory();
        }
      } catch {
        /* snapshot recovery failed; banner already visible */
      }
    },
  });

  const stopTask = useCallback(async () => {
    if (!taskIdRef.current) return;
    try {
      const response = await api.stop(taskIdRef.current);
      const state = response?.state;
      if (!state) {
        setToast({
          kind: "warning",
          text:
            resolvedLang(languageRef.current) === "hi"
              ? "रोकने का अनुरोध भेजा गया। पुष्टि का इंतज़ार है।"
              : "Stop requested. Waiting for the backend to confirm.",
        });
        return;
      }
      if (!TERMINAL_STATES.has(state)) {
        setTaskState(state);
        setToast({
          kind: "warning",
          text: response.note_en || response.note || "Stop requested. Waiting for verified status.",
        });
        return;
      }
      setTaskState(state);
      setResult({
        state,
        evidence: response.evidence || null,
        summary_en:
          response.summary_en ||
          response.note_en ||
          response.note ||
          "Stopped. Actions already taken may remain.",
        summary_hi:
          response.summary_hi ||
          response.note_hi ||
          "रोक दिया गया। पहले किए गए काम का असर रह सकता है।",
        reason: response.reason || null,
        needs_human_kind: response.needs_human_kind || null,
        human_action_url: response.human_action_url || null,
        flow_id: response.flow_id || null,
        schemes: Array.isArray(response.schemes) ? response.schemes : [],
        web_answer: response.web_answer || null,
        web_sources: Array.isArray(response.web_sources) ? response.web_sources : [],
        selected_site: response.selected_site || null,
        offer_demo: response.offer_demo === true,
        note: response.note_key || null,
      });
      setApproval(null);
      setBusy(false);
      inFlight.current = false;
      refreshHistory();
    } catch {
      setToast({
        kind: "error",
        text:
          resolvedLang(languageRef.current) === "hi"
            ? "रोकने का अनुरोध भेजा नहीं जा सका।"
            : "The stop request could not be sent.",
      });
    }
  }, [refreshHistory]);

  stopTaskRef.current = stopTask;

  const startTask = useCallback(
    async (rawText) => {
      const text = String(rawText || typed || "").trim();
      if (!text) return;
      if (isStopCommand(text) && taskIdRef.current && isActiveTask(taskStateRef.current)) {
        await stopTask();
        return;
      }
      voiceDraftPendingRef.current = false;
      setVoiceDraftPending(false);

      if (taskIdRef.current && taskStateRef.current === "needs_info") {
        if (answering.current) return;
        answering.current = true;
        setTaskState("planning");
        appendMessage("user", text);
        try {
          await api.answer(taskIdRef.current, text);
          setUserUtterance(text);
          updateTyped("");
        } catch {
          setTaskState("needs_info");
          setToast({ kind: "error", messageKey: "backendDown" });
        } finally {
          answering.current = false;
        }
        return;
      }

      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setResult(null);
      setApproval(null);
      setProgress([]);
      setStreamingUrl(null);
      setLiveBrowserAction(null);
      setFlowMismatch(false);
      setUserUtterance(text);
      setAssistantText("");
      setTranscript("");
      setElapsedSeconds(0);
      lastMessageRef.current = "";
      setMessages([
        {
          id: `${Date.now()}-0`,
          role: "user",
          text,
          state: null,
          ts: new Date().toISOString(),
        },
      ]);
      spokenKeys.current = new Set();
      voice.stopSpeech();

      const lang = language === "auto" ? "auto" : language;
      try {
        const requestText =
          flowRef.current === "web"
            ? `Use the web_discovery flow. The user-provided site or service name is: ${JSON.stringify(text)}`
            : text;
        const created = await api.createTask(requestText, lang, flowRef.current);
        if (!created?.task_id) throw new Error("missing_task_id");
        setTaskId(created.task_id);
        setTaskState("planning");
        const snapshot = await api.getTask(created.task_id);
        setTask(snapshot);
        setTaskState(snapshot.state);
        updateTyped("");
        refreshHistory();
      } catch (error) {
        setBusy(false);
        inFlight.current = false;
        setConnection(
          error?.code === "network" || error?.code === "timeout" ? "unavailable" : "error",
        );
        setToast({ kind: "error", messageKey: "backendDown" });
      }
    },
    [appendMessage, language, refreshHistory, stopTask, typed, updateTyped, voice],
  );
  startTaskRef.current = startTask;

  const selectHistoryTask = useCallback(async (selectedId) => {
    if (!selectedId) return;
    try {
      const snapshot = await api.getTask(selectedId);
      setTaskId(snapshot.task_id);
      setTask(snapshot);
      setTaskState(snapshot.state);
      setFlow(snapshot.requested_flow || flowRef.current);
      setUserUtterance(snapshot.text || "");
      setApproval(null);
      setProgress([]);
      setStreamingUrl(null);
      setLiveBrowserAction(null);
      setElapsedSeconds(0);
      const snapResult = resultFromSnapshot(snapshot);
      setResult(snapResult);
      setBusy(isActiveTask(snapshot.state));
      inFlight.current = false;
      setMessages(
        snapshot.text
          ? [
              {
                id: `${Date.now()}-h0`,
                role: "user",
                text: snapshot.text,
                state: null,
                ts: new Date().toISOString(),
              },
            ]
          : [],
      );
      if (snapshot.clarifying_question_en || snapshot.clarifying_question_hi) {
        const q =
          resolvedLang(languageRef.current) === "hi"
            ? snapshot.clarifying_question_hi || snapshot.clarifying_question_en
            : snapshot.clarifying_question_en || snapshot.clarifying_question_hi;
        setAssistantText(q);
      } else {
        setAssistantText("");
      }
    } catch {
      setToast({
        kind: "error",
        text: "Could not load that task from the backend.",
      });
    }
  }, []);

  const approve = useCallback(
    async (edits = null) => {
      if (!taskId || !approval?.approval_id) return;
      if (approvalLock.current === approval.approval_id && edits == null) return;
      approvalLock.current = approval.approval_id;
      setApprovalBusy(true);
      const usedId = approval.approval_id;
      try {
        await api.approve(taskId, usedId, edits);
        approvalLock.current = null;
        answering.current = false;
        const snapshot = await api.getTask(taskId);
        setTask(snapshot);
        setTaskState(snapshot.state);
      } catch (error) {
        approvalLock.current = null;
        setToast({
          kind: "error",
          text:
            error?.status === 409
              ? resolvedLang(language) === "hi"
                ? "यह अनुमति अब मान्य नहीं है। नई जाँच का इंतज़ार करें।"
                : "That approval is no longer valid. Wait for a fresh review."
              : resolvedLang(language) === "hi"
                ? "अनुमति भेजना असफल रहा।"
                : "Approval could not be sent.",
        });
      } finally {
        setApprovalBusy(false);
      }
    },
    [approval, language, taskId],
  );

  const cancelApproval = useCallback(async () => {
    if (!taskId) return;
    setApprovalBusy(true);
    try {
      await api.cancel(taskId);
      const snapshot = await api.getTask(taskId);
      setTask(snapshot);
      setTaskState(snapshot.state);
      setApproval(null);
      refreshHistory();
    } catch {
      setToast({ kind: "error", messageKey: "backendDown" });
    } finally {
      setApprovalBusy(false);
      setBusy(false);
      inFlight.current = false;
    }
  }, [refreshHistory, taskId]);

  const newConversation = useCallback(() => {
    voice.stopListening();
    voice.stopSpeech();
    inFlight.current = false;
    approvalLock.current = null;
    lastMessageRef.current = "";
    spokenKeys.current = new Set();
    setTaskId(null);
    setTask(null);
    setTaskState(null);
    setProgress([]);
    setApproval(null);
    setStreamingUrl(null);
    setLiveBrowserAction(null);
    setResult(null);
    setBusy(false);
    setUserUtterance("");
    setAssistantText("");
    setMessages([]);
    setTranscript("");
    setElapsedSeconds(0);
    updateTyped("");
    voiceDraftPendingRef.current = false;
    voiceDraftTextRef.current = "";
    setVoiceDraftPending(false);
    setFlowMismatch(false);
    setToast(null);
  }, [updateTyped, voice]);

  const orbState = useMemo(() => {
    if (voice.listening) return "listening";
    if (taskState === "working" || taskState === "submitting" || taskState === "planning") {
      return "working";
    }
    if (voice.speaking) return "speaking";
    if (busy && !approval) return "processing";
    return "idle";
  }, [approval, busy, taskState, voice.listening, voice.speaking]);

  useEffect(() => {
    if (!voice.support.recognition) setVoiceError("micUnsupported");
    else if (voice.support.permission === "denied") setVoiceError("micDenied");
    else setVoiceError(null);
  }, [voice.support]);

  const replay = useCallback(() => {
    if (!assistantText) return;
    voice.speak(assistantText, { lang: language, key: `replay:${Date.now()}` });
  }, [assistantText, language, voice]);

  return {
    language,
    setLanguage,
    flow,
    setFlow,
    autoSpeak,
    setAutoSpeak,
    typed,
    setTyped,
    transcript,
    userUtterance,
    assistantText,
    messages,
    taskId,
    task,
    taskState,
    progress,
    approval,
    streamingUrl,
    liveBrowserAction,
    result,
    busy,
    approvalBusy,
    connection,
    runtimeStatus,
    toast,
    setToast,
    health,
    flows,
    history,
    flowMismatch,
    voiceError,
    voiceDraftPending,
    lastEvent,
    elapsedSeconds,
    voice,
    orbState,
    startTask,
    selectHistoryTask,
    approve,
    cancelApproval,
    stopTask,
    newConversation,
    refreshHealth,
    refreshHistory,
    replay,
  };
}
