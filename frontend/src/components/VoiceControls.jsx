import { t } from "../utils/messages.js";

export default function VoiceControls({
  language,
  listening,
  speaking,
  recognitionSupported,
  taskActive,
  statusText,
  onMic,
  onStopListen,
  onInterrupt,
  onReplay,
  onStopTask,
}) {
  const activeAudio = listening || speaking;

  return (
    <div className="voice-bar">
      <div className="voice-status" data-active={activeAudio ? "true" : "false"}>
        {activeAudio ? (
          <span className="audio-bars" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
        ) : null}
        <span>{statusText}</span>
      </div>

      <div className="voice-actions">
        {recognitionSupported ? (
          listening ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onStopListen}>
              {t("stopListening", language)}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onMic}>
              {t("startListening", language)}
            </button>
          )
        ) : null}

        {speaking ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onInterrupt}>
            {t("interrupt", language)}
          </button>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onReplay}>
            {t("replay", language)}
          </button>
        )}

        {taskActive ? (
          <button type="button" className="btn btn-danger btn-sm" onClick={onStopTask}>
            {t("stopTask", language)}
          </button>
        ) : null}
      </div>
    </div>
  );
}
