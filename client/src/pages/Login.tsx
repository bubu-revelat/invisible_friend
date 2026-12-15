import { useState, type FormEvent } from "react";
import { api, type Portal } from "../lib/api.ts";
import { Brand } from "../components/Shell.tsx";
import { Button, ErrorText, Input, Label, PasswordInput } from "../components/ui.tsx";

export function Login({ onSuccess }: { onSuccess: (portal: Portal) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      onSuccess(await api<Portal>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo entrar");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <Brand large />
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
        <div>
          <Label htmlFor="username">Usuario</Label>
          <Input
            id="username"
            autoComplete="username"
            autoCapitalize="none"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="password">Contraseña</Label>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
        </Button>
      </form>
    </main>
  );
}
