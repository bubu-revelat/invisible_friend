import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, type Portal } from "../lib/api.ts";
import { Shell } from "../components/Shell.tsx";
import { Button, Card, ErrorText, Input, Label } from "../components/ui.tsx";

export function Contact({
  portal,
  onSaved,
  onLogout,
}: {
  portal: Portal;
  onSaved: (portal: Portal) => void;
  onLogout: () => void;
}) {
  const [phone, setPhone] = useState(portal.user.phone);
  const [email, setEmail] = useState(portal.user.email);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      onSaved(await api<Portal>("/api/me", {
        method: "PATCH",
        body: JSON.stringify({ phone, email }),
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
        <h1 className="font-display text-3xl font-bold">Tus datos</h1>
        <p className="mt-1 text-ink/70">
          Por acá te llegan los mensajes de tu amigo invisible. Si en esta cuenta hay chicos, los de ellos llegan al mismo lugar, con su nombre.
        </p>
      </div>
      <Card>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div>
            <Label htmlFor="phone">WhatsApp</Label>
            <Input
              id="phone"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+54 9 11 1234 5678"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={pending}>
            {pending ? "Guardando…" : "Guardar"}
          </Button>
        </form>
      </Card>
      {portal.user.role === "admin" ? (
        <Button asChild variant="outline">
          <Link to="/admin">Ir a administrar</Link>
        </Button>
      ) : null}
    </Shell>
  );
}
