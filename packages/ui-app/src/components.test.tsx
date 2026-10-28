import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  BarChart24h,
  BottomSheet,
  Button,
  Chip,
  Dialog,
  nearestSnap,
  ProgressBar,
  RadioGroup,
  SwitchRow,
  TabBar,
  ThemeProvider,
  useTheme,
  type SheetSnap,
} from "./index";

describe("RadioGroup", () => {
  const options = [
    { value: "WORKING", title: "Działa" },
    { value: "FULL", title: "Pełny" },
    { value: "BROKEN", title: "Awaria" },
  ] as const;

  function Harness() {
    const [v, setV] = useState<(typeof options)[number]["value"]>("WORKING");
    return <RadioGroup label="Jak działa butelkomat?" options={options} value={v} onChange={setV} />;
  }

  it("exposes radiogroup/radio roles with aria-checked and a roving tab index", () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup", { name: "Jak działa butelkomat?" });
    const radios = screen.getAllByRole("radio");
    expect(group).toBeTruthy();
    expect(radios).toHaveLength(3);
    expect(radios[0]!.getAttribute("aria-checked")).toBe("true");
    expect(radios[0]!.tabIndex).toBe(0);
    expect(radios[1]!.tabIndex).toBe(-1);
  });

  it("selects on click and moves with arrow keys", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("radio", { name: /Pełny/ }));
    expect(screen.getByRole("radio", { name: /Pełny/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(screen.getByRole("radio", { name: /Pełny/ }), { key: "ArrowDown" });
    expect(screen.getByRole("radio", { name: /Awaria/ }).getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Awaria/ }));
    fireEvent.keyDown(screen.getByRole("radio", { name: /Awaria/ }), { key: "ArrowDown" });
    expect(screen.getByRole("radio", { name: /Działa/ }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("SwitchRow", () => {
  it("is a role=switch that reports its state", () => {
    const onChange = vi.fn();
    render(<SwitchRow title="Awaria w ulubionych" checked={false} onChange={onChange} />);
    const sw = screen.getByRole("switch", { name: "Awaria w ulubionych" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe("Button / Chip", () => {
  it("renders a link when href is given and drops it when disabled", () => {
    const { rerender } = render(
      <Button href="https://maps.example/dir" icon="navigate">
        Prowadź
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Prowadź" }).getAttribute("href")).toBe(
      "https://maps.example/dir",
    );
    rerender(
      <Button href="https://maps.example/dir" disabled>
        Prowadź
      </Button>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Prowadź").closest("a")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("disables while loading", () => {
    render(<Button loading>Wyślij zgłoszenie</Button>);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("chip exposes aria-pressed", () => {
    render(<Chip label="Puszki" selected />);
    expect(screen.getByRole("button", { name: "Puszki" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("TabBar", () => {
  it("marks the active tab and calls onSearch", () => {
    const onSearch = vi.fn();
    const onSelect = vi.fn();
    render(
      <TabBar
        items={[
          { key: "map", label: "Mapa", icon: "map" },
          { key: "rewards", label: "Nagrody", icon: "gift" },
        ]}
        active="rewards"
        onSelect={onSelect}
        onSearch={onSearch}
      />,
    );
    expect(screen.getByRole("button", { name: "Nagrody" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Mapa" }));
    expect(onSelect).toHaveBeenCalledWith("map");
    fireEvent.click(screen.getByRole("button", { name: "Szukaj automatu" }));
    expect(onSearch).toHaveBeenCalled();
  });
});

describe("BarChart24h / ProgressBar", () => {
  it("draws one bar per bucket with an accessible label", () => {
    render(
      <BarChart24h
        label="Historia statusu"
        bars={Array.from({ length: 24 }, (_, i) => ({ value: i / 23, tone: i % 2 ? "success" : "idle" }))}
        labels={["00:00", "teraz"]}
      />,
    );
    expect(screen.getByRole("img", { name: "Historia statusu" })).toBeTruthy();
    expect(screen.getAllByTestId("bar")).toHaveLength(24);
  });

  it("progress bar clamps and exposes aria-valuenow", () => {
    render(<ProgressBar value={1.4} label="260 do Platyny" />);
    expect(screen.getByRole("progressbar", { name: "260 do Platyny" }).getAttribute("aria-valuenow")).toBe(
      "100",
    );
  });
});

describe("BottomSheet", () => {
  it("nearestSnap projects flicks to the next snap point", () => {
    const points = { collapsed: 100, half: 0.5, full: 0.9 };
    expect(nearestSnap(420, 0, points, 1000)).toBe("half");
    expect(nearestSnap(420, 3, points, 1000)).toBe("full");
    expect(nearestSnap(420, -3, points, 1000)).toBe("collapsed");
  });

  function Harness({ onSnap }: { onSnap: (s: SheetSnap) => void }) {
    const [snap, setSnap] = useState<SheetSnap>("half");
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
          header={<button type="button">Dokąd z butelkami?</button>}
        >
          <p>lista</p>
        </BottomSheet>
      </div>
    );
  }

  it("cycles snap points with the keyboard handle", () => {
    const onSnap = vi.fn();
    render(<Harness onSnap={onSnap} />);
    const handle = screen.getByRole("button", { name: /Panel: do połowy/ });
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(onSnap).toHaveBeenLastCalledWith("full");
    fireEvent.keyDown(screen.getByRole("button", { name: /Panel: rozwinięty/ }), { key: "ArrowDown" });
    expect(onSnap).toHaveBeenLastCalledWith("half");
  });

  it("drags with pointer events and snaps on release", () => {
    const onSnap = vi.fn();
    render(<Harness onSnap={onSnap} />);
    const area = screen.getByTestId("sheet-drag-area");
    const sheet = screen.getByRole("region", { name: "Automaty w pobliżu" });
    const offset = () => Number(/translateY\((\d+)px\)/.exec(sheet.style.transform)?.[1]);
    const before = offset();
    fireEvent.pointerDown(area, { pointerId: 1, clientY: 500 });
    fireEvent.pointerMove(area, { pointerId: 1, clientY: 700 });
    expect(sheet.getAttribute("data-dragging")).toBe("true");
    // Dragging 200 px down moves the sheet 200 px down while the finger is held.
    expect(offset() - before).toBe(200);
    fireEvent.pointerUp(area, { pointerId: 1, clientY: 700 });
    expect(onSnap).toHaveBeenLastCalledWith("collapsed");
    expect(sheet.getAttribute("data-dragging")).toBe("false");

    fireEvent.pointerDown(area, { pointerId: 2, clientY: 800 });
    fireEvent.pointerMove(area, { pointerId: 2, clientY: 300 });
    fireEvent.pointerUp(area, { pointerId: 2, clientY: 300 });
    expect(onSnap).toHaveBeenLastCalledWith("full");
  });

  it("does not treat a tap in the drag area as a drag", () => {
    const onSnap = vi.fn();
    render(<Harness onSnap={onSnap} />);
    const area = screen.getByTestId("sheet-drag-area");
    fireEvent.pointerDown(area, { pointerId: 1, clientY: 500 });
    fireEvent.pointerUp(area, { pointerId: 1, clientY: 501 });
    expect(onSnap).not.toHaveBeenCalled();
  });
});

describe("Dialog", () => {
  it("renders a modal dialog and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <Dialog open title="Dodaj do ekranu początkowego" onClose={onClose}>
        Instrukcja
      </Dialog>,
    );
    expect(screen.getByRole("dialog", { name: "Dodaj do ekranu początkowego" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("ThemeProvider", () => {
  function Probe() {
    const { preference, setPreference } = useTheme();
    return (
      <button type="button" onClick={() => setPreference(preference === "dark" ? "system" : "dark")}>
        {preference}
      </button>
    );
  }

  it("sets data-theme for an explicit choice and removes it for system", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "system" }));
    });
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("bm.theme")).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: "dark" }));
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("restores the stored preference", () => {
    localStorage.setItem("bm.theme", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});
