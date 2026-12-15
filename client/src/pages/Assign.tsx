import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type PersonOption, type Portal, type PortalPerson } from "../lib/api.ts";
import { Shell } from "../components/Shell.tsx";
import { Button, Card, ErrorText } from "../components/ui.tsx";
import { cn } from "../lib/utils.ts";

export function Assign({
  portal,
  person,
  onSaved,
  onLogout,
}: {
  portal: Portal;
  person: PortalPerson;
  onSaved: (portal: Portal) => void;
  onLogout: () => void;
}) {
  const options = portal.available.filter((option) => option.id !== person.id);
  const [selected, setSelected] = useState<PersonOption | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const subject = person.kind === "adult" ? "vos" : person.displayName;

  async function confirm() {
    if (!selected) return;
    setPending(true);
    setError("");
    try {
      onSaved(await api<Portal>("/api/assignments", {
        method: "POST",
        body: JSON.stringify({ personId: person.id, recipientPersonId: selected.id }),
      }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo guardar");
    } finally {
      setPending(false);
    }
  }

  return (
    <Shell user={portal.user} onLogout={onLogout}>
      <div>
        <p className="text-sm font-extrabold uppercase tracking-wide text-coral">
          {person.kind === "adult" ? "Tu amigo invisible" : person.displayName}
        </p>
        <h1 className="font-display text-3xl font-bold leading-tight">¿A quién le escribe {subject}?</h1>
        <p className="mt-2 text-ink/70">
          Se elige una sola vez. Si hace falta corregirlo, lo cambia el administrador.
        </p>
      </div>

      {options.length === 0 ? (
        <Card>
          <p>No queda nadie disponible. Pedile al administrador que lo revise.</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {options.map((option) => {
            const active = selected?.id === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setSelected(option)}
                className={cn(
                  "rounded-3xl border px-4 py-3 text-left transition",
                  active ? "border-coral bg-white shadow-sm" : "border-transparent bg-white/80",
                )}
              >
                <span className="block text-lg font-extrabold">{option.displayName}</span>
                {option.kind === "child" ? (
                  <span className="text-sm text-ink/60">Hijo/a de {option.operatorName}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      <Button type="button" disabled={!selected || pending} onClick={confirm}>
        {pending ? "Guardando…" : "Confirmar"}
      </Button>
      {portal.user.role === "admin" ? (
        <Button asChild variant="outline">
          <Link to="/admin">Ir a administrar</Link>
        </Button>
      ) : null}
    </Shell>
  );
}
