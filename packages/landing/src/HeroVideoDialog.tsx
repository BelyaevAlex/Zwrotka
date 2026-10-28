import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface HeroVideoDialogProps {
  videoSrc: string;
  thumbnailSrc: string;
  thumbnailAlt: string;
  /** Muted looping preview played behind the play button while the thumbnail is on screen. */
  previewSrc?: string;
  className?: string;
}

/**
 * Video thumbnail with a play button that opens the video in a dialog growing from the centre
 * (after Magic UI's HeroVideoDialog, `animationStyle="from-center"`, in plain React + CSS).
 */
export function HeroVideoDialog({
  videoSrc,
  thumbnailSrc,
  thumbnailAlt,
  previewSrc,
  className,
}: HeroVideoDialogProps) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLVideoElement>(null);

  const close = () => {
    setClosing(true);
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      trigger.current?.focus();
    }, 220);
  };

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        e.preventDefault();
        closeBtn.current?.focus();
      }
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // The muted preview only plays while visible (and never with reduced motion).
  useEffect(() => {
    const v = preview.current;
    if (!v || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && !open) void v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [open]);

  return (
    <div className={`zw-hvd ${className ?? ""}`}>
      <button
        ref={trigger}
        type="button"
        className="zw-hvd__thumb"
        onClick={() => setOpen(true)}
        aria-label={`Odtwórz film: ${thumbnailAlt}`}
      >
        {previewSrc ? (
          <video
            ref={preview}
            className="zw-hvd__media"
            src={previewSrc}
            poster={thumbnailSrc}
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden="true"
          />
        ) : (
          <img className="zw-hvd__media" src={thumbnailSrc} alt="" loading="lazy" />
        )}
        <span className="zw-hvd__play" aria-hidden="true">
          <span className="zw-hvd__play-inner">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
              <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.73-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
            </svg>
          </span>
        </span>
      </button>

      {open
        ? createPortal(
            <div
              className={`zw-hvd__backdrop${closing ? " is-closing" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label={thumbnailAlt}
              onClick={(e) => {
                if (e.target === e.currentTarget) close();
              }}
            >
              <div className="zw-hvd__dialog">
                <button
                  ref={closeBtn}
                  type="button"
                  className="zw-hvd__close"
                  onClick={close}
                  aria-label="Zamknij film"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
                <video
                  className="zw-hvd__video"
                  src={videoSrc}
                  poster={thumbnailSrc}
                  controls
                  autoPlay
                  playsInline
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
