import { chainName } from "../lib/chains";
import { IconButton } from "@bottlemap/ui-app";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { MapWorkspace } from "../components/MapWorkspace";
import {
  FavouriteButton,
  StoreActions,
  StoreDetailsBody,
  StoreDetailsPending,
  useStoreDetails,
} from "../components/StoreDetails";
import { useIsDesktop } from "../hooks/useMediaQuery";
import "./map-workspace.css";

/**
 * `/store/:id`. Phones show store details in the map's bottom sheet, so this route redirects to
 * `/mapa?store=:id` (change map-sheet-store-details); laptops show a card over the map workspace.
 */
export default function StoreScreen() {
  const { id } = useParams<{ id: string }>();
  const desktop = useIsDesktop();
  if (!desktop) return <Navigate to={`/mapa?store=${encodeURIComponent(id ?? "")}`} replace />;
  return <StoreCard id={id} />;
}

function StoreCard({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const model = useStoreDetails(id);
  const closeCard = () => navigate("/mapa");
  const s = model.store.data;

  if (!s) {
    return (
      <MapWorkspace
        selectedId={id}
        overlay={
          <section className="store-card" aria-label="Szczegóły automatu">
            <div className="store-card__scroll">
              <StoreDetailsPending model={model} onBack={closeCard} />
            </div>
          </section>
        }
      />
    );
  }

  return (
    <MapWorkspace
      selectedId={s.id}
      overlay={
        <section className="store-card" aria-label={`Szczegóły: ${chainName(s)} ${s.name}`}>
          <div className="store-card__tools">
            <FavouriteButton model={model} size={36} />
            <IconButton icon="share" label="Udostępnij" size={36} onClick={() => void model.share()} />
            <IconButton icon="close" label="Zamknij szczegóły" size={36} onClick={closeCard} />
          </div>
          <div className="store-card__scroll">
            <StoreDetailsBody
              model={model}
              full={false}
              onOpenStore={(other) => navigate(`/store/${other}`)}
            />
          </div>
          <div className="store-card__actions">
            <StoreActions model={model} />
          </div>
        </section>
      }
    />
  );
}
