import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import "./BottomSheet.css";

export type SheetSnap = "collapsed" | "half" | "full";
export const SHEET_SNAPS: readonly SheetSnap[] = ["collapsed", "half", "full"];

/** A value ≤ 1 is a fraction of the available height; a larger value is pixels. */
export type SnapPoints = Record<SheetSnap, number>;

export const DEFAULT_SNAP_POINTS: SnapPoints = { collapsed: 150, half: 0.48, full: 0.92 };

export function resolveSnap(value: number, available: number): number {
  return Math.round(value <= 1 ? value * available : Math.min(value, available));
}

/**
 * Picks the snap point for a released drag. The release position is projected along the
 * current velocity (px/ms, positive = sheet growing) so a flick moves to the next point.
 */
export function nearestSnap(
  visible: number,
  velocity: number,
  points: SnapPoints,
  available: number,
): SheetSnap {
  const projected = visible + velocity * 180;
  let best: SheetSnap = "collapsed";
  let bestDist = Infinity;
  for (const snap of SHEET_SNAPS) {
    const d = Math.abs(resolveSnap(points[snap], available) - projected);
    if (d < bestDist) {
      best = snap;
      bestDist = d;
    }
  }
  return best;
}

/** A gesture on the sheet's content either moves the sheet or scrolls the content. */
export type SheetGesture = "sheet" | "scroll";

/** Pixels of movement before a content gesture is decided. */
export const GESTURE_SLOP = 6;

/**
 * Nested scrolling (change map-sheet-store-details): swiping the content up raises the sheet
 * until it is fully open; pulling down while the content is scrolled to the top lowers it;
 * everything else scrolls the content. `dy` is finger movement (negative = up).
 */
export function decideSheetGesture(g: {
  dy: number;
  visible: number;
  full: number;
  scrollTop: number;
}): SheetGesture | null {
  if (Math.abs(g.dy) < GESTURE_SLOP) return null;
  if (g.dy < 0) return g.visible < g.full - 1 ? "sheet" : "scroll";
  return g.scrollTop <= 0 ? "sheet" : "scroll";
}

export interface BottomSheetProps {
  snap?: SheetSnap;
  defaultSnap?: SheetSnap;
  onSnapChange?: (snap: SheetSnap) => void;
  snapPoints?: SnapPoints;
  /** Space reserved below the sheet (tab bar), in px. */
  bottomOffset?: number;
  /** Drag area content above the scrolling body (e.g. the search field). */
  header?: ReactNode;
  children: ReactNode;
  label: string;
}

const SNAP_LABEL: Record<SheetSnap, string> = {
  collapsed: "zwinięty",
  half: "do połowy",
  full: "rozwinięty",
};

/**
 * Draggable bottom sheet driven by pointer events, with collapsed / half / full snap points.
 * Exposes its visible height as `--bm-sheet-visible` on the parent element so floating controls
 * (class `bm-sheet-follower`) can ride on top of it without re-rendering React.
 */
export function BottomSheet({
  snap: controlled,
  defaultSnap = "half",
  onSnapChange,
  snapPoints = DEFAULT_SNAP_POINTS,
  bottomOffset = 0,
  header,
  children,
  label,
}: BottomSheetProps) {
  const [uncontrolled, setUncontrolled] = useState<SheetSnap>(defaultSnap);
  const snap = controlled ?? uncontrolled;
  const ref = useRef<HTMLElement>(null);
  const [available, setAvailable] = useState(() =>
    typeof window === "undefined" ? 800 : window.innerHeight - bottomOffset,
  );
  const [dragVisible, setDragVisible] = useState<number | null>(null);
  const drag = useRef<{
    id: number;
    startY: number;
    startVisible: number;
    lastY: number;
    lastT: number;
    velocity: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const setSnap = useCallback(
    (s: SheetSnap) => {
      if (controlled === undefined) setUncontrolled(s);
      onSnapChange?.(s);
    },
    [controlled, onSnapChange],
  );

  // Track the height available above the bottom offset.
  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    const measure = () => {
      const h = parent && parent.clientHeight > 0 ? parent.clientHeight : window.innerHeight;
      setAvailable(Math.max(200, h - bottomOffset));
    };
    measure();
    window.addEventListener("resize", measure);
    let ro: ResizeObserver | undefined;
    if (parent && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(parent);
    }
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [bottomOffset]);

  const fullHeight = resolveSnap(snapPoints.full, available);
  const snapVisible = resolveSnap(snapPoints[snap], available);
  const visible = dragVisible ?? snapVisible;
  const minVisible = resolveSnap(snapPoints.collapsed, available);

  // Publish the visible height (plus bottom offset) for followers.
  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    parent.style.setProperty("--bm-sheet-visible", `${visible + bottomOffset}px`);
    parent.dataset.sheetDragging = dragVisible !== null ? "true" : "false";
  }, [visible, bottomOffset, dragVisible]);

  // Shared drag logic for the header (pointer events) and the content (touch events).
  const beginDrag = (id: number, y: number, t: number) => {
    drag.current = { id, startY: y, startVisible: visible, lastY: y, lastT: t, velocity: 0, moved: false };
    suppressClick.current = false;
  };

  /** Moves the sheet with the finger; returns false while still under the slop distance. */
  const moveDrag = (y: number, t: number, force = false): boolean => {
    const d = drag.current;
    if (!d) return false;
    const dy = y - d.startY;
    if (!d.moved && !force && Math.abs(dy) < GESTURE_SLOP) return false;
    d.moved = true;
    const dt = Math.max(1, t - d.lastT);
    d.velocity = (d.lastY - y) / dt;
    d.lastY = y;
    d.lastT = t;
    const next = Math.min(fullHeight, Math.max(minVisible * 0.6, d.startVisible - dy));
    live.current.dragVisible = next;
    setDragVisible(next);
    return true;
  };

  const finishDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.moved) return;
    suppressClick.current = true;
    const current = live.current.dragVisible ?? d.startVisible;
    live.current.dragVisible = null;
    setDragVisible(null);
    setSnap(nearestSnap(current, d.velocity, snapPoints, available));
  };

  // Latest values for the native touch listeners (registered once).
  const live = useRef({
    dragVisible: null as number | null,
    visible,
    fullHeight,
    beginDrag,
    moveDrag,
    finishDrag,
  });
  live.current.visible = visible;
  live.current.fullHeight = fullHeight;
  live.current.beginDrag = beginDrag;
  live.current.moveDrag = moveDrag;
  live.current.finishDrag = finishDrag;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    beginDrag(e.pointerId, e.clientY, e.timeStamp || performance.now());
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const wasMoved = d.moved;
    if (!moveDrag(e.clientY, e.timeStamp || performance.now())) return;
    if (!wasMoved) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // jsdom / older browsers
      }
    }
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    finishDrag();
  };

  // Nested scrolling on the content: touch listeners, non-passive so a sheet drag can stop the
  // browser from scrolling. Mouse users keep the handle and keyboard.
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const TOUCH_ID = -1;
    let gesture: SheetGesture | null = null;
    let startY = 0;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) return;
      gesture = null;
      startY = t.clientY;
      live.current.beginDrag(TOUCH_ID, t.clientY, e.timeStamp || performance.now());
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || !drag.current || drag.current.id !== TOUCH_ID) return;
      if (gesture === null) {
        gesture = decideSheetGesture({
          dy: t.clientY - startY,
          visible: live.current.visible,
          full: live.current.fullHeight,
          scrollTop: el.scrollTop,
        });
        if (gesture === "scroll") drag.current = null;
        if (gesture !== "sheet") return;
      }
      if (e.cancelable) e.preventDefault();
      live.current.moveDrag(t.clientY, e.timeStamp || performance.now(), true);
    };
    const onEnd = () => {
      if (gesture === "sheet") live.current.finishDrag();
      else if (drag.current?.id === TOUCH_ID) drag.current = null;
      gesture = null;
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const step = (delta: 1 | -1) => {
    const i = SHEET_SNAPS.indexOf(snap);
    const next = SHEET_SNAPS[Math.min(SHEET_SNAPS.length - 1, Math.max(0, i + delta))];
    if (next) setSnap(next);
  };

  const onHandleKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      step(1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      step(-1);
    }
  };

  return (
    <section
      ref={ref}
      className="bm-sheet"
      aria-label={label}
      data-snap={snap}
      data-dragging={dragVisible !== null}
      style={{
        height: fullHeight,
        bottom: bottomOffset,
        transform: `translateY(${fullHeight - visible}px)`,
      }}
    >
      <div
        className="bm-sheet__header"
        data-testid="sheet-drag-area"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            suppressClick.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <button
          type="button"
          className="bm-sheet__handle"
          aria-label={`Panel: ${SNAP_LABEL[snap]}. Zmień rozmiar`}
          aria-expanded={snap === "full"}
          onKeyDown={onHandleKey}
          onClick={() => setSnap(snap === "full" ? "collapsed" : snap === "half" ? "full" : "half")}
        />
        {header}
      </div>
      <div
        ref={contentRef}
        className="bm-sheet__content"
        data-testid="sheet-content"
        style={{ paddingBottom: Math.max(16, fullHeight - visible + 16) }}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            suppressClick.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        {children}
      </div>
    </section>
  );
}
