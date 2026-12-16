import { config } from "./config.js";
import type { ChannelResult } from "./db.js";

export function notificationsConfigured() {
  return Boolean(config.notificationsUrl && config.notificationsKey);
}

function templateText(value: string) {
  return value.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
}

function errorDetail(data: unknown, fallback: string) {
  if (!data || typeof data !== "object") return fallback;
  const record = data as {
    message?: unknown;
    error?: unknown;
  };
  const nested = record.message;
  if (nested && typeof nested === "object" && "error" in nested) {
    const meta = (nested as { error?: { message?: string } }).error?.message;
    if (meta) return meta;
  }
  if (typeof nested === "string" && nested && nested !== "[object Object]") return nested;
  if (typeof record.error === "string" && record.error) return record.error;
  return fallback;
}

/**
 * Same contract SIGA uses: POST /v1/notifications.
 * WhatsApp fills the system_event template with title, body and timestamp.
 * Email uses the title, the body, content.structured.links.ctaUrl,
 * and content.structured.imageUrl when there is a photo.
 */
export async function sendNotification(input: {
  idempotencyKey: string;
  channel: "whatsapp" | "email";
  phone?: string;
  email?: string;
  title: string;
  body: string;
  recipientName?: string;
  link: string;
  imageUrl?: string;
}): Promise<ChannelResult> {
  if (!notificationsConfigured()) {
    return { status: "skipped", detail: "El servicio de avisos no está configurado" };
  }

  const payload = {
    idempotencyKey: input.idempotencyKey,
    source: config.notificationsSource,
    customerId: config.notificationsCustomerId,
    channel: input.channel,
    recipient: input.channel === "whatsapp" ? { phone: input.phone } : { email: input.email },
    content: {
      title: templateText(input.title),
      body: templateText(input.body),
      structured: {
        timestamp: new Date().toISOString(),
        ...(input.recipientName ? { recipientName: templateText(input.recipientName) } : {}),
        links: { ctaUrl: input.link },
        ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
      },
    },
    locale: "es",
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${config.notificationsUrl}/v1/notifications`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.notificationsKey,
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    if (!response.ok) {
      return {
        status: "failed",
        detail: errorDetail(data, `HTTP ${response.status}`).slice(0, 300),
      };
    }
    return { status: "sent", detail: "" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error de red";
    return { status: "failed", detail: message.slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}

export function deliveryNotice(delivery: { whatsapp: ChannelResult; email: ChannelResult }) {
  const whatsapp = delivery.whatsapp.status === "sent";
  const email = delivery.email.status === "sent";
  if (whatsapp && email) return "Listo. Llegó por WhatsApp y por email, y quedó en la app.";
  if (whatsapp) return "Listo. Llegó por WhatsApp y quedó en la app. El email no salió.";
  if (email) return "Listo. Llegó por email y quedó en la app. WhatsApp no salió.";
  return "Quedó guardado en la app. WhatsApp y el email no salieron.";
}
