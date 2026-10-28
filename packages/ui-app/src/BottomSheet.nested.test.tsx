import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { BottomSheet, decideSheetGesture, type SheetSnap } from "./BottomSheet";

/** Dispatches a touch event with one finger at `y` (jsdom has no Touch constructor). */
function touch(el: Element, type: string, y: number) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const list = type === "touchend" ? [] : [{ clientY: y }];
  Object.defineProperty(e, "touches", { value: list });
  act(() => {
    el.dispatchEvent(e);
  });
  return e;
}

function Harness({ initial, onSnap }: { initial: SheetSnap; onSnap: (s: SheetSnap) => void }) {
  const [snap, setSnap] = useState<SheetSnap>(initial);
  return (
    <div style={{ height: 1000 }}>
      <BottomSheet
        label="Automaty w pobliżu"
        snap={snap}
        onSnapChange={(s) => {
          setSnap(s);
          onSnap(s);
        }}
        snapPoints={{ collapsed: 100, half: 0.5, full: 0.9 }}
      >
        <p>lista</p>
      </BottomSheet>
    </div>
  );
}

describe("decideSheetGesture (nested scrolling)", () => {
  const base = { visible: 500, full: 900, scrollTop: 0 };
  it("waits for the slop distance", () => {
    expect(decideSheetGesture({ ...base, dy: -3 })).toBeNull();
  });
  it("swiping up raises the sheet until it is fully open, then scrolls", () => {
    expect(decideSheetGesture({ ...base, dy: -20 })).toBe("sheet");
    expect(decideSheetGesture({ ...base, visible: 900, dy: -20 })).toBe("scroll");
  });
  it("pulling down lowers the sheet only when the content is at its top", () => {
    expect(decideSheetGesture({ ...base, visible: 900, dy: 20 })).toBe("sheet");
    expect(decideSheetGesture({ ...base, visible: 900, scrollTop: 120, dy: 20 })).toBe("scroll");
  });
});

describe("BottomSheet nested scrolling", () => {
  it("swiping the content up raises the sheet with the finger and snaps to full", () => {
    const onSnap = vi.fn();
    render(<Harness initial="half" onSnap={onSnap} />);
    const content = screen.getByTestId("sheet-content");
    const sheet = screen.getByRole("region", { name: "Automaty w pobliżu" });
    const offset = () => Number(/translateY\((\d+)px\)/.exec(sheet.style.transform)?.[1]);
    const before = offset();

    touch(content, "touchstart", 600);
    const move = touch(content, "touchmove", 450);
    expect(move.defaultPrevented).toBe(true);
    expect(sheet.getAttribute("data-dragging")).toBe("true");
    expect(before - offset()).toBe(150);
    touch(content, "touchmove", 200);
    touch(content, "touchend", 200);
    expect(onSnap).toHaveBeenLastCalledWith("full");
  });

  it("at full height a swipe up scrolls the content instead", () => {
    const onSnap = vi.fn();
    render(<Harness initial="full" onSnap={onSnap} />);
    const content = screen.getByTestId("sheet-content");
    touch(content, "touchstart", 600);
    const move = touch(content, "touchmove", 450);
    expect(move.defaultPrevented).toBe(false);
    touch(content, "touchend", 450);
    expect(onSnap).not.toHaveBeenCalled();
  });

  it("at full height and scrolled to the top, pulling down lowers the sheet", () => {
    const onSnap = vi.fn();
    render(<Harness initial="full" onSnap={onSnap} />);
    const content = screen.getByTestId("sheet-content");
    touch(content, "touchstart", 200);
    touch(content, "touchmove", 500);
    touch(content, "touchmove", 650);
    touch(content, "touchend", 650);
    // Lowered; how far depends on the flick velocity (jsdom events have near-equal timestamps).
    expect(onSnap).toHaveBeenCalled();
    expect(onSnap.mock.calls.at(-1)![0]).not.toBe("full");
  });
});
