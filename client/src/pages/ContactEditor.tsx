import { useState, type FormEvent } from "react";
import { api, type Portal } from "../lib/api.ts";
import { Button, Card, ErrorText, Input, Label, SuccessText } from "../components/ui.tsx";

export function ContactEditor({
  portal,
  onSaved,
}: {
  portal: Portal;
  onSaved: (portal: Portal) => void;
}) {
  const [phone, setPhone] = useState(portal.user.phone);
  const [email, setEmail] = useState(portal.user.email);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    try {
      onSaved(await api<Portal>("/api/me", {
        method: "PATCH",
        body: JSON.stringify({ phone, email }),
      }));
      setNotice("Datos actualizados");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo guardar");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <h2 className="font-display text-2xl font-bold">Mis datos</h2>
      <p className="mb-3 mt-1 text-sm text-ink/65">
        Los mensajes para los chicos de esta cuenta también llegan a este WhatsApp y este email.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <Label htmlFor="edit-phone">WhatsApp</Label>
          <Input id="edit-phone" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
        </div>
        <div>
          <Label htmlFor="edit-email">Email</Label>
          <Input id="edit-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <ErrorText>{error}</ErrorText>
        <SuccessText>{notice}</SuccessText>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Guardando…" : "Actualizar"}
        </Button>
      </form>
    </Card>
  );
}
