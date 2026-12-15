import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Portal } from "../lib/api.ts";
import { Button } from "./ui.tsx";

export function Brand({ large = false }: { large?: boolean }) {
  return (
    <div className={large ? "mx-auto w-full max-w-[280px]" : "w-24 shrink-0"}>
      <div className="overflow-hidden rounded-[1.6rem] bg-white shadow-sm">
        <img src="/logo.jpg" alt="Amigo Invisible by BuBu" className="block w-full" />
      </div>
    </div>
  );
}

export function Shell({
  user,
  onLogout,
  headerAction,
  children,
}: {
  user?: Portal["user"];
  onLogout?: () => void;
  headerAction?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-12 pt-4">
      <header className="mb-5 flex items-start justify-between gap-3">
        <Brand />
        {user && onLogout ? (
          <div className="flex flex-wrap items-center justify-end gap-1">
            {headerAction}
            {user.role === "admin" ? (
              <Button asChild variant="ghost" size="sm">
                <Link to="/admin">Admin</Link>
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onLogout}>
              Salir
            </Button>
          </div>
        ) : null}
      </header>
      <div className="flex flex-1 flex-col gap-4">{children}</div>
    </div>
  );
}

export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <Brand large />
    </div>
  );
}
