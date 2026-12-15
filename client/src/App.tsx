import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ApiError, api, type Overview, type Portal } from "./lib/api.ts";
import { Splash } from "./components/Shell.tsx";
import { Admin } from "./pages/Admin.tsx";
import { Assign } from "./pages/Assign.tsx";
import { Contact } from "./pages/Contact.tsx";
import { Home } from "./pages/Home.tsx";
import { Login } from "./pages/Login.tsx";
import { MessageLink } from "./pages/MessageLink.tsx";

function usePortal() {
  const [portal, setPortal] = useState<Portal | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setPortal(await api<Portal>("/api/portal"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setPortal(null);
      else throw error;
    }
  }, []);

  useEffect(() => {
    refresh()
      .catch(() => setPortal(null))
      .finally(() => setLoading(false));
  }, [refresh]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setPortal(null);
  }

  return { portal, setPortal, loading, logout };
}

function PlayerScreen() {
  const { portal, setPortal, loading, logout } = usePortal();
  if (loading) return <Splash />;
  if (!portal) return <Login onSuccess={setPortal} />;
  if (!portal.user.phone || !portal.user.email) {
    return <Contact portal={portal} onSaved={setPortal} onLogout={logout} />;
  }
  const pending = portal.people.find((person) => !person.recipient);
  if (pending) {
    return <Assign key={pending.id} portal={portal} person={pending} onSaved={setPortal} onLogout={logout} />;
  }
  return <Home portal={portal} onChange={setPortal} onLogout={logout} />;
}

function AdminScreen() {
  const { portal, setPortal, loading, logout } = usePortal();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  const loadOverview = useCallback(async () => {
    setOverview(await api<Overview>("/api/admin/overview"));
  }, []);

  useEffect(() => {
    if (!portal || portal.user.role !== "admin") return;
    loadOverview().catch((caught) => {
      setError(caught instanceof Error ? caught.message : "No se pudo cargar");
    });
  }, [portal, loadOverview]);

  if (loading) return <Splash />;
  if (!portal) return <Login onSuccess={setPortal} />;
  if (portal.user.role !== "admin") return <Navigate to="/" replace />;
  if (!overview) {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <p className="font-bold">{error || "Cargando…"}</p>
      </div>
    );
  }

  return (
    <Admin
      overview={overview}
      onLogout={logout}
      onChange={async () => {
        await loadOverview();
      }}
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/admin" element={<AdminScreen />} />
        <Route path="/m/:token" element={<MessageLink />} />
        <Route path="*" element={<PlayerScreen />} />
      </Routes>
    </BrowserRouter>
  );
}
