import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useLinkZappka } from "../api/queries";
import { Loading } from "../components/States";

/** OAuth return route (/zappka?code=…): links the Żappka account via POST /v1/me/zappka. */
export default function ZappkaCallback() {
  const [params] = useSearchParams();
  const code = params.get("code");
  const navigate = useNavigate();
  const link = useLinkZappka();
  const started = useRef(false);
  const [message, setMessage] = useState("Łączę konto Żappka…");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!code) {
      navigate("/account", { replace: true });
      return;
    }
    link.mutate(code, {
      onSuccess: () => navigate("/account", { replace: true }),
      onError: () => setMessage("Nie udało się połączyć konta Żappka. Spróbuj ponownie później."),
    });
  }, [code, link, navigate]);

  return (
    <main className="page">
      <Loading label={message} />
    </main>
  );
}
