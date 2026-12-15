import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Brand } from "../components/Shell.tsx";
import { Card } from "../components/ui.tsx";
import { api } from "../lib/api.ts";

type SharedMessage = {
  title: string;
  text: string;
  hasImage: boolean;
};

export function MessageLink() {
  const { token = "" } = useParams();
  const [message, setMessage] = useState<SharedMessage | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    api<SharedMessage>(`/api/share/${encodeURIComponent(token)}`)
      .then((data) => {
        if (active) setMessage(data);
      })
      .catch(() => {
        if (active) setMissing(true);
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pb-12 pt-6">
      <Brand large />
      {message ? (
        <Card>
          <p className="text-xs font-extrabold uppercase tracking-wide text-ink/50">Tu amigo invisible</p>
          <h1 className="mt-1 font-display text-3xl font-bold">{message.title}</h1>
          {message.text ? <p className="mt-3 whitespace-pre-wrap">{message.text}</p> : null}
          {message.hasImage ? (
            <img
              src={`/api/share/${encodeURIComponent(token)}/image`}
              alt=""
              className="mt-4 w-full rounded-2xl"
            />
          ) : null}
        </Card>
      ) : (
        <Card>
          <p className="font-bold">{missing ? "Ese mensaje no está." : "Cargando…"}</p>
        </Card>
      )}
    </div>
  );
}
