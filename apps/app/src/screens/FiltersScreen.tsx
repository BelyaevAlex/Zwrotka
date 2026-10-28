import { useNavigate } from "react-router-dom";
import { FiltersPanel } from "../components/FiltersPanel";
import { MapWorkspace } from "../components/MapWorkspace";
import { useMapData } from "../components/useMapData";
import { useIsDesktop } from "../hooks/useMediaQuery";

/**
 * "Filtry" (Figma "Laptop · 05 Filtry sieci"): on laptops the list column of the map workspace
 * shows the filter panel; on phones it is a full page. The filters are shared with /mapa.
 */
export default function FiltersScreen() {
  const desktop = useIsDesktop();
  const navigate = useNavigate();
  const done = () => navigate("/mapa");
  if (desktop) {
    return (
      <MapWorkspace
        panel={(data) => (
          <FiltersPanel matching={data.nearby.data ? data.counts.machines : null} onDone={done} />
        )}
      />
    );
  }
  return <PhoneFilters onDone={done} onBack={() => (window.history.length > 1 ? navigate(-1) : done())} />;
}

function PhoneFilters({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const { nearby, counts } = useMapData();
  return (
    <main className="fp-page">
      <FiltersPanel matching={nearby.data ? counts.machines : null} onDone={onDone} onBack={onBack} />
    </main>
  );
}
