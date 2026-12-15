export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type Role = "admin" | "guest";
export type Kind = "adult" | "child";

export type ChannelState = {
  status: "sent" | "failed" | "skipped";
  detail: string;
};

export type ChatMessage = {
  id: string;
  text: string;
  hasImage: boolean;
  createdAt: string;
  delivery?: {
    whatsapp: ChannelState;
    email: ChannelState;
  };
};

export type PersonOption = {
  id: string;
  displayName: string;
  kind: Kind;
  operatorName: string;
};

export type PortalPerson = PersonOption & {
  recipient: { id: string; displayName: string; canReceive: boolean } | null;
  inbox: ChatMessage[];
  sent: ChatMessage[];
};

export type Portal = {
  user: {
    id: string;
    username: string;
    displayName: string;
    role: Role;
    phone: string;
    email: string;
  };
  people: PortalPerson[];
  available: PersonOption[];
};

export type AdminPerson = {
  id: string;
  displayName: string;
  kind: Kind;
  userId: string;
  operatorName: string;
  recipientId: string | null;
  recipientName: string;
};

export type AdminUser = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  phone: string;
  email: string;
  people: Array<{
    id: string;
    displayName: string;
    kind: Kind;
    recipientId: string | null;
  }>;
};

export type AdminMessage = {
  id: string;
  text: string;
  hasImage: boolean;
  createdAt: string;
  senderName: string;
  recipientName: string;
  delivery: {
    whatsapp: ChannelState;
    email: ChannelState;
  };
};

export type Overview = {
  users: AdminUser[];
  people: AdminPerson[];
  messages: AdminMessage[];
};

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, { ...init, headers, credentials: "include" });
  const raw = await response.text();
  let data: { error?: string } = {};
  if (raw) {
    try {
      data = JSON.parse(raw) as { error?: string };
    } catch {
      data = { error: "Respuesta inválida del servidor" };
    }
  }
  if (!response.ok) {
    throw new ApiError(data.error || "No se pudo completar", response.status);
  }
  return data as T;
}

export async function shrinkImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la foto");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("No se pudo preparar la foto");
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
}
