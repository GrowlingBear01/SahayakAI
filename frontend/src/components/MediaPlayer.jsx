import { useEffect, useState } from "react";

export default function MediaPlayer({ media, hi = false, autoPlayAfterSpeech = false, isSpeaking = false }) {
  const [playing, setPlaying] = useState(false);

  // Automatically start the video once SahayakAI finishes speaking her intro
  useEffect(() => {
    if (!autoPlayAfterSpeech || playing) return;
    if (!isSpeaking) {
      setPlaying(true);
    }
  }, [autoPlayAfterSpeech, isSpeaking, playing]);

  if (!media?.video_id) return null;

  const thumbnail =
    media.thumbnail_url || `https://i.ytimg.com/vi/${media.video_id}/hqdefault.jpg`;
  const origin =
    typeof window !== "undefined" ? encodeURIComponent(window.location.origin) : "";
  const embedSrc = `https://www.youtube-nocookie.com/embed/${media.video_id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1${
    origin ? `&origin=${origin}` : ""
  }`;

  return (
    <div style={{ marginTop: 14 }}>
      <div className="media-stage">
        {playing ? (
          <iframe
            className="media-iframe"
            src={embedSrc}
            title={media.title || "YouTube player"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            className="media-facade"
            onClick={() => setPlaying(true)}
            aria-label={hi ? `चलाएँ: ${media.title}` : `Play: ${media.title}`}
          >
            <img
              src={thumbnail}
              alt={media.title || "Song thumbnail"}
              className="media-thumb"
            />
            <span className="media-play-scrim">
              <span className="media-play-btn" aria-hidden="true">
                ▶
              </span>
              <span className="media-play-label">
                {autoPlayAfterSpeech && isSpeaking
                  ? hi
                    ? "बोलने के बाद अपने-आप चलेगा…"
                    : "Starting after speech…"
                  : hi
                    ? "चलाने के लिए दबाएँ"
                    : "Click to play"}
              </span>
            </span>
          </button>
        )}
      </div>

      {media.watch_url ? (
        <div className="action-row" style={{ marginTop: 10, justifyContent: "space-between" }}>
          <span className="muted">
            {playing
              ? hi
                ? "अगर YouTube एम्बेड ब्लॉक है (लेबल/ब्राउज़र के कारण), तो सीधे खोलें:"
                : "If playback is blocked by browser or music-label rules:"
              : hi
                ? "यहीं चलाने के लिए दबाएँ, या सीधे YouTube पर खोलें:"
                : "Play inline above, or open directly:"}
          </span>
          <a
            href={media.watch_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-glass btn-sm"
          >
            {hi ? "YouTube पर खोलें" : "Watch on YouTube"}
          </a>
        </div>
      ) : null}
    </div>
  );
}
