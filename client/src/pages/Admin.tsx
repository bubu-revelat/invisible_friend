import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  api,
  type AdminMessage,
  type AdminPerson,
  type AdminUser,
  type Overview,
} from "../lib/api.ts";
import { Button, Card, ErrorText, Input, Label, SuccessText } from "../components/ui.tsx";
import { formatWhen } from "../lib/utils.ts";

export function Admin({
  overview,
  onChange,
  onLogout,
}: {
  overview: Overview;
  onChange: () => Promise<void>;
  onLogout: () => void;
}) {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const chosen = overview.people.filter((person) => person.recipientId).length;
  const waiting = overview.people.filter(
    (person) => !overview.people.some((other) => other.recipientId === person.id),
  );

  async function run(action: () => Promise<void>) {
    setError("");
    setNotice("");
    try {
      await action();
      await onChange();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo completar");
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 py-4 pb-16">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm font-extrabold uppercase tracking-wide text-coral">Administrar</p>
          <h1 className="font-display text-3xl font-bold">Amigo Invisible</h1>
        </div>
        <div className="flex gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link to="/">Jugar</Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={onLogout}>
            Salir
          </Button>
        </div>
      </header>

      <Card>
        <p className="font-extrabold">
          {chosen} de {overview.people.length} ya eligieron
        </p>
        {waiting.length > 0 ? (
          <p className="mt-1 text-sm text-ink/70">
            Todavía nadie les escribe a: {waiting.map((person) => person.displayName).join(", ")}
          </p>
        ) : (
          <p className="mt-1 text-sm text-pine">Todo el mundo tiene quien le escriba.</p>
        )}
      </Card>

      {error || notice ? (
        <div className="sticky top-2 z-10">
          <Card>
            <ErrorText>{error}</ErrorText>
            <SuccessText>{notice}</SuccessText>
          </Card>
        </div>
      ) : null}

      <CreateGuest onCreate={(action) => run(action)} />

      {overview.users.map((user) => (
        <FamilyCard
          key={user.id}
          user={user}
          people={overview.people}
          onRun={run}
          onNotice={setNotice}
        />
      ))}

      <Messages messages={overview.messages} onRun={run} onNotice={setNotice} />
      <ResetSeason onRun={run} onNotice={setNotice} />
    </div>
  );
}

function CreateGuest({ onCreate }: { onCreate: (action: () => Promise<void>) => Promise<void> }) {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    await onCreate(async () => {
      await api("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({ displayName, username, password }),
      });
      setDisplayName("");
      setUsername("");
      setPassword("");
    });
    setPending(false);
  }

  return (
    <Card>
      <h2 className="font-display text-2xl font-bold">Nuevo invitado</h2>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-3">
        <div>
          <Label htmlFor="new-name">Nombre</Label>
          <Input id="new-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </div>
        <div>
          <Label htmlFor="new-user">Usuario</Label>
          <Input id="new-user" autoCapitalize="none" value={username} onChange={(event) => setUsername(event.target.value)} />
        </div>
        <div>
          <Label htmlFor="new-pass">Contraseña</Label>
          <Input id="new-pass" value={password} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Creando…" : "Crear cuenta"}
        </Button>
      </form>
    </Card>
  );
}

function FamilyCard({
  user,
  people,
  onRun,
  onNotice,
}: {
  user: AdminUser;
  people: AdminPerson[];
  onRun: (action: () => Promise<void>) => Promise<void>;
  onNotice: (value: string) => void;
}) {
  const family = people.filter((person) => person.userId === user.id);
  const open = family.some((person) => !person.recipientId);
  const [childName, setChildName] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState(user.phone);
  const [email, setEmail] = useState(user.email);

  return (
    <details className="rounded-3xl bg-white p-4 shadow-sm">
      <summary className="cursor-pointer font-display text-2xl font-bold">
        {user.displayName}
        <span className="ml-2 text-sm font-extrabold text-ink/45">
          {user.username}
          {open ? " · falta elegir" : ""}
        </span>
      </summary>
      <div className="mt-4 flex flex-col gap-4">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onRun(async () => {
              await api(`/api/admin/users/${user.id}`, {
                method: "PATCH",
                body: JSON.stringify({ phone, email, ...(password ? { password } : {}) }),
              });
              setPassword("");
              onNotice(`Datos de ${user.displayName} actualizados`);
            });
          }}
        >
          <div>
            <Label htmlFor={`phone-${user.id}`}>WhatsApp</Label>
            <Input id={`phone-${user.id}`} value={phone} onChange={(event) => setPhone(event.target.value)} />
          </div>
          <div>
            <Label htmlFor={`email-${user.id}`}>Email</Label>
            <Input id={`email-${user.id}`} value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div>
            <Label htmlFor={`pass-${user.id}`}>Nueva contraseña</Label>
            <Input id={`pass-${user.id}`} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Dejala vacía si no cambia" />
          </div>
          <Button type="submit" variant="outline">
            Guardar cuenta
          </Button>
        </form>

        {family.map((person) => (
          <PersonRow key={person.id} person={person} people={people} onRun={onRun} />
        ))}

        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onRun(async () => {
              await api("/api/admin/children", {
                method: "POST",
                body: JSON.stringify({ userId: user.id, displayName: childName }),
              });
              setChildName("");
              onNotice("Chico agregado");
            });
          }}
        >
          <Label htmlFor={`child-${user.id}`}>Agregar un hijo o hija</Label>
          <Input id={`child-${user.id}`} value={childName} onChange={(event) => setChildName(event.target.value)} placeholder="Nombre" />
          <Button type="submit" variant="outline">
            Agregar
          </Button>
        </form>

        {user.role === "guest" ? (
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!window.confirm(`¿Reiniciar la cuenta de ${user.displayName}? Va a cargar de nuevo el WhatsApp, el email y a quién le escribe. Se borran los mensajes de esta cuenta. El usuario y la contraseña quedan.`)) return;
                void onRun(async () => {
                  await api(`/api/admin/users/${user.id}/restart`, { method: "POST" });
                  onNotice(`${user.displayName} puede entrar de nuevo y completar los datos`);
                });
              }}
            >
              Reiniciar esta cuenta
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (!window.confirm(`¿Borrar la cuenta de ${user.displayName}?`)) return;
                void onRun(() => api(`/api/admin/users/${user.id}`, { method: "DELETE" }));
              }}
            >
              Borrar esta cuenta
            </Button>
          </div>
        ) : null}
      </div>
    </details>
  );
}

function PersonRow({
  person,
  people,
  onRun,
}: {
  person: AdminPerson;
  people: AdminPerson[];
  onRun: (action: () => Promise<void>) => Promise<void>;
}) {
  const [name, setName] = useState(person.displayName);

  return (
    <div className="rounded-2xl bg-cream p-3">
      <p className="text-xs font-extrabold uppercase tracking-wide text-ink/50">
        {person.kind === "adult" ? "Adulto" : "Hijo/a"}
      </p>
      {person.kind === "child" ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void onRun(() => api(`/api/admin/people/${person.id}`, {
              method: "PATCH",
              body: JSON.stringify({ displayName: name }),
            }));
          }}
        >
          <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Nombre" />
          <Button type="submit" size="sm" variant="outline">
            Nombre
          </Button>
        </form>
      ) : (
        <p className="mt-1 font-extrabold">{person.displayName}</p>
      )}
      <Label className="mt-3" htmlFor={`assign-${person.id}`}>
        Le escribe a
      </Label>
      <select
        id={`assign-${person.id}`}
        className="h-12 w-full rounded-2xl border border-ink/10 bg-white px-3 text-base"
        value={person.recipientId ?? ""}
        onChange={(event) => {
          const recipientPersonId = event.target.value || null;
          void onRun(() => api(`/api/admin/people/${person.id}/assignment`, {
            method: "PUT",
            body: JSON.stringify({ recipientPersonId }),
          }));
        }}
      >
        <option value="">Sin elegir</option>
        {people
          .filter((option) => option.id !== person.id)
          .map((option) => {
            const takenBy = people.find((other) => other.id !== person.id && other.recipientId === option.id);
            return (
              <option key={option.id} value={option.id} disabled={Boolean(takenBy)}>
                {option.displayName}
                {takenBy ? ` · ya lo eligió ${takenBy.displayName}` : ""}
              </option>
            );
          })}
      </select>
      {person.kind === "child" ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => {
            if (!window.confirm(`¿Sacar a ${person.displayName} del juego?`)) return;
            void onRun(() => api(`/api/admin/people/${person.id}`, { method: "DELETE" }));
          }}
        >
          Sacar del juego
        </Button>
      ) : null}
    </div>
  );
}

function Messages({
  messages,
  onRun,
  onNotice,
}: {
  messages: AdminMessage[];
  onRun: (action: () => Promise<void>) => Promise<void>;
  onNotice: (value: string) => void;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-2xl font-bold">Mensajes</h2>
      {messages.length === 0 ? <Card>Todavía no hay mensajes.</Card> : null}
      {messages.map((message) => {
        const pending = message.delivery.whatsapp.status !== "sent" || message.delivery.email.status !== "sent";
        return (
          <Card key={message.id}>
            <p className="text-sm font-extrabold">
              {message.senderName} → {message.recipientName}
            </p>
            <p className="text-xs font-bold text-ink/45">{formatWhen(message.createdAt)}</p>
            {message.text ? <p className="mt-2 whitespace-pre-wrap">{message.text}</p> : null}
            {message.hasImage ? (
              <img src={`/api/messages/${message.id}/image`} alt="" className="mt-3 w-full rounded-2xl" />
            ) : null}
            <p className="mt-2 text-xs font-bold text-ink/55">
              WhatsApp: {message.delivery.whatsapp.status}
              {message.delivery.whatsapp.detail ? ` (${message.delivery.whatsapp.detail})` : ""} · Email:{" "}
              {message.delivery.email.status}
              {message.delivery.email.detail ? ` (${message.delivery.email.detail})` : ""}
            </p>
            {pending ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() => {
                  void onRun(async () => {
                    const result = await api<{ notice: string }>(`/api/admin/messages/${message.id}/resend`, {
                      method: "POST",
                    });
                    onNotice(result.notice);
                  });
                }}
              >
                Reenviar
              </Button>
            ) : null}
          </Card>
        );
      })}
    </section>
  );
}

function ResetSeason({
  onRun,
  onNotice,
}: {
  onRun: (action: () => Promise<void>) => Promise<void>;
  onNotice: (value: string) => void;
}) {
  const [confirmation, setConfirmation] = useState("");

  return (
    <Card>
      <h2 className="font-display text-2xl font-bold">Próxima Navidad</h2>
      <p className="mt-1 text-sm text-ink/70">
        Borra los mensajes y a quién le escribe cada uno. Las cuentas, los chicos y los teléfonos quedan.
      </p>
      <form
        className="mt-3 flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void onRun(async () => {
            await api("/api/admin/reset", {
              method: "POST",
              body: JSON.stringify({ confirmation }),
            });
            setConfirmation("");
            onNotice("Listo para el año que viene");
          });
        }}
      >
        <Label htmlFor="reset">Escribí NAVIDAD para confirmar</Label>
        <Input id="reset" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        <Button type="submit" variant="outline">
          Reiniciar
        </Button>
      </form>
    </Card>
  );
}
