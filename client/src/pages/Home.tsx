import { Eye, EyeOff, ImagePlus, Share2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api, shrinkImage, type ChatMessage, type Portal, type PortalPerson } from "../lib/api.ts";
import { Shell } from "../components/Shell.tsx";
import { Button, Card, ErrorText, SuccessText, TextArea } from "../components/ui.tsx";
import { cn, countChars, formatWhen } from "../lib/utils.ts";
import { ContactEditor } from "./ContactEditor.tsx";

const TEXT_LIMIT = 280;

export function Home({
  portal,
  onChange,
  onLogout,
}: {
  portal: Portal;
  onChange: (portal: Portal) => void;
  onLogout: () => void;
}) {
  const [activeId, setActiveId] = useState(portal.people[0]?.id ?? "");
  const [screen, setScreen] = useState<"messages" | "profile">("messages");
  const active = portal.people.find((person) => person.id === activeId) ?? portal.people[0];

  async function refresh() {
    onChange(await api<Portal>("/api/portal"));
  }

  const headerAction = (
    <Button variant="ghost" size="sm" onClick={() => setScreen(screen === "profile" ? "messages" : "profile")}>
      {screen === "profile" ? "Volver" : "Mis datos"}
    </Button>
  );

  if (!active) {
    return (
      <Shell user={portal.user} onLogout={onLogout} headerAction={headerAction}>
        <Card>Esta cuenta todavía no tiene a nadie para escribir.</Card>
      </Shell>
    );
  }

  if (screen === "profile") {
    return (
      <Shell user={portal.user} onLogout={onLogout} headerAction={headerAction}>
        <ContactEditor portal={portal} onSaved={onChange} />
      </Shell>
    );
  }

  return (
    <Shell user={portal.user} onLogout={onLogout} headerAction={headerAction}>
      {portal.people.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {portal.people.map((person) => (
            <button
              key={person.id}
              type="button"
              onClick={() => setActiveId(person.id)}
              className={cn(
                "shrink-0 rounded-full px-4 py-2 text-sm font-extrabold",
                person.id === active.id ? "bg-ink text-white" : "bg-white text-ink",
              )}
            >
              {person.kind === "adult" ? "Vos" : person.displayName}
            </button>
          ))}
        </div>
      ) : null}

      <Composer key={active.id} person={active} onSent={refresh} />

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold">
          {active.kind === "adult" ? "Tu amigo invisible" : `Para ${active.displayName}`}
        </h2>
        {active.inbox.length === 0 ? (
          <Card>
            <p className="text-ink/70">
              {active.kind === "adult"
                ? "Cuando te escriba, el mensaje aparece acá. También llega por WhatsApp y por email."
                : `Cuando le escriban a ${active.displayName}, el mensaje aparece acá y también llega a tu WhatsApp y tu email.`}
            </p>
          </Card>
        ) : (
          active.inbox.map((message) => (
            <Incoming
              key={message.id}
              message={message}
              label={active.kind === "adult" ? "Tu amigo invisible" : `Amigo invisible de ${active.displayName}`}
              childName={active.kind === "child" ? active.displayName : null}
            />
          ))
        )}
      </section>

      {active.sent.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold">Lo que enviaste</h2>
          {active.sent.map((message) => (
            <Card key={message.id} className="bg-white/80">
              {message.text ? <p className="whitespace-pre-wrap">{message.text}</p> : null}
              {message.hasImage ? (
                <img
                  src={`/api/messages/${message.id}/image`}
                  alt=""
                  className="mt-3 w-full rounded-2xl"
                />
              ) : null}
              <p className="mt-2 text-xs font-bold text-ink/50">{formatWhen(message.createdAt)}</p>
              <Delivery delivery={message.delivery} />
            </Card>
          ))}
        </section>
      ) : null}
    </Shell>
  );
}

function shareCopy(childName: string | null, message: ChatMessage) {
  const arrived = childName ? `A ${childName} le llegó` : "Me llegó";
  const from = childName ? "de su amigo invisible" : "de mi amigo invisible";
  const text = message.text.trim();
  if (text) return `${arrived} esto ${from}:\n\n"${text}"`;
  return `${arrived} una foto ${from}.`;
}

function whatsappUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

async function shareIncoming(childName: string | null, message: ChatMessage) {
  const text = shareCopy(childName, message);
  if (!navigator.share) {
    window.open(whatsappUrl(text), "_blank", "noopener,noreferrer");
    return;
  }

  let file: File | null = null;
  if (message.hasImage) {
    const response = await fetch(`/api/messages/${message.id}/image`, { credentials: "include" });
    if (response.ok) {
      const blob = await response.blob();
      const type = blob.type || "image/jpeg";
      const extension = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
      file = new File([blob], `amigo-invisible.${extension}`, { type });
    }
  }

  const payload: ShareData = { text };
  if (file && navigator.canShare?.({ files: [file] })) payload.files = [file];

  if (navigator.share) {
    try {
      await navigator.share(payload);
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }

  window.open(whatsappUrl(text), "_blank", "noopener,noreferrer");
}

function Incoming({
  message,
  label,
  childName,
}: {
  message: ChatMessage;
  label: string;
  childName: string | null;
}) {
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState("");

  async function onShare() {
    setSharing(true);
    setShareError("");
    try {
      await shareIncoming(childName, message);
    } catch {
      setShareError("No se pudo compartir");
    } finally {
      setSharing(false);
    }
  }

  return (
    <Card className="border-l-4 border-l-gold">
      <p className="text-xs font-extrabold uppercase tracking-wide text-coral">{label}</p>
      {message.text ? <p className="mt-2 whitespace-pre-wrap text-lg">{message.text}</p> : null}
      {message.hasImage ? (
        <img src={`/api/messages/${message.id}/image`} alt="" className="mt-3 w-full rounded-2xl" />
      ) : null}
      <p className="mt-2 text-xs font-bold text-ink/45">{formatWhen(message.createdAt)}</p>
      <Button type="button" variant="outline" size="sm" className="mt-3" disabled={sharing} onClick={() => void onShare()}>
        <Share2 size={16} />
        {sharing ? "Abriendo…" : "Compartir por WhatsApp"}
      </Button>
      <ErrorText>{shareError}</ErrorText>
    </Card>
  );
}

function Delivery({ delivery }: { delivery: ChatMessage["delivery"] }) {
  if (!delivery) return null;
  const parts = [
    delivery.whatsapp.status === "sent" ? "WhatsApp enviado" : null,
    delivery.email.status === "sent" ? "Email enviado" : null,
    delivery.whatsapp.status === "failed" ? "WhatsApp no salió" : null,
    delivery.email.status === "failed" ? "Email no salió" : null,
  ].filter(Boolean);
  if (!parts.length) {
    const reason = delivery.whatsapp.detail || delivery.email.detail;
    return (
      <p className="mt-2 text-xs font-bold text-ink/50">
        Quedó solo en la app{reason ? `. ${reason}` : ""}
      </p>
    );
  }
  return <p className="mt-2 text-xs font-bold text-ink/50">{parts.join(" · ")}</p>;
}

function SecretName({ name }: { name: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <p className="font-display text-2xl font-bold">{visible ? name : "••••••"}</p>
      <button
        type="button"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blush text-ink"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Ocultar el nombre" : "Ver el nombre"}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

function Composer({ person, onSent }: { person: PortalPerson; onSent: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const target = person.recipient?.displayName ?? "alguien";
  const heading = person.kind === "adult" ? "Le escribís a" : `${person.displayName} le escribe a`;

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function clearPhoto() {
    setFile(null);
    setPreview("");
  }

  async function onPhoto(selected: File | undefined) {
    if (!selected) return;
    setError("");
    try {
      const shrunk = await shrinkImage(selected);
      setFile(shrunk);
      setPreview(URL.createObjectURL(shrunk));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo usar esa foto");
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.set("personId", person.id);
      body.set("text", text);
      if (file) body.set("image", file);
      const result = await api<{ notice: string }>("/api/messages", { method: "POST", body });
      setText("");
      clearPhoto();
      setNotice(result.notice);
      await onSent();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo enviar");
    } finally {
      setPending(false);
    }
  }

  if (!person.recipient?.canReceive) {
    return (
      <Card>
        <p className="text-sm font-extrabold text-ink/60">{heading}</p>
        <SecretName name={target} />
        <p className="mt-2 text-ink/70">
          Esta cuenta todavía no tiene WhatsApp y email. Cuando estén cargados, vas a poder escribirle.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <p className="text-sm font-extrabold text-ink/60">{heading}</p>
          <SecretName name={target} />
        </div>
        <TextArea
          placeholder="Un mensaje corto, como un tuit"
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            if (countChars(next) <= TEXT_LIMIT) setText(next);
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-2xl bg-blush px-3 text-sm font-extrabold">
            <ImagePlus size={18} />
            Una foto
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                void onPhoto(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          <span className={cn("text-sm font-bold", countChars(text) > TEXT_LIMIT - 20 ? "text-coral" : "text-ink/45")}>
            {countChars(text)}/{TEXT_LIMIT}
          </span>
        </div>
        {preview ? (
          <div className="relative">
            <img src={preview} alt="" className="max-h-64 w-full rounded-2xl object-cover" />
            <button
              type="button"
              onClick={clearPhoto}
              className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-white shadow"
              aria-label="Quitar foto"
            >
              <X size={18} />
            </button>
          </div>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <SuccessText>{notice}</SuccessText>
        <Button type="submit" disabled={pending || (!text.trim() && !file)}>
          {pending ? "Enviando…" : "Enviar"}
        </Button>
      </form>
    </Card>
  );
}
