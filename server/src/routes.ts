import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { z } from "zod";
import {
  clearLoginFailures,
  loginBlocked,
  markLoginFailure,
  requireAdmin,
  requireUser,
  setSessionCookie,
  clearSessionCookie,
  signSession,
} from "./auth.js";
import { IMAGE_LIMIT_BYTES, TEXT_LIMIT, config } from "./config.js";
import {
  Message,
  MessageImage,
  Person,
  User,
  type ChannelResult,
  type MessageDoc,
  type PersonDoc,
  type UserDoc,
} from "./db.js";
import { deliveryNotice, sendNotification } from "./notify.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_LIMIT_BYTES },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
      return;
    }
    cb(new Error("La foto tiene que ser JPG, PNG o WEBP"));
  },
});

function asyncRoute(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

function uploadImage(req: Request, res: Response, next: NextFunction) {
  upload.single("image")(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "La foto es muy pesada. Probá con otra." });
    }
    const message = error instanceof Error ? error.message : "No se pudo leer la foto";
    return res.status(400).json({ error: message });
  });
}

function isDuplicate(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: number }).code === 11000;
}

function foldName(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

const nameSchema = z.string().trim().min(2, "El nombre es muy corto").max(40, "El nombre es muy largo");
const usernameSchema = z
  .string()
  .trim()
  .min(3, "El usuario necesita al menos 3 caracteres")
  .max(24)
  .regex(/^[a-zA-Z0-9._-]+$/, "El usuario solo puede tener letras, números, punto, guión o _");
const passwordSchema = z.string().min(6, "La contraseña necesita al menos 6 caracteres").max(72);
const phoneSchema = z
  .string()
  .trim()
  .min(8, "El WhatsApp es muy corto")
  .max(24)
  .refine((value) => value.replace(/\D/g, "").length >= 8, "El WhatsApp es muy corto");
const emailSchema = z.string().trim().email("El email no es válido").max(120);

function hasContact(user: { phone?: string; email?: string } | null | undefined) {
  return Boolean(user?.phone?.trim() && user?.email?.trim());
}

async function nameTaken(name: string, exceptPersonId?: string) {
  const wanted = foldName(name);
  const people = await Person.find().select("displayName");
  return people.some(
    (person) => foldName(person.displayName) === wanted && String(person._id) !== exceptPersonId,
  );
}

function idOf(value: unknown) {
  return value ? String(value) : null;
}

async function loadPortal(user: UserDoc) {
  const [people, operators] = await Promise.all([
    Person.find().sort({ displayName: 1 }),
    User.find().select("displayName phone email"),
  ]);
  const operatorName = new Map(operators.map((item) => [String(item._id), item.displayName]));
  const canReceive = new Map(operators.map((item) => [String(item._id), hasContact(item)]));
  const byId = new Map(people.map((person) => [String(person._id), person]));
  const taken = new Set(
    people
      .map((person) => idOf(person.recipientPersonId))
      .filter((value): value is string => Boolean(value)),
  );

  const mine = people
    .filter((person) => String(person.userId) === String(user._id))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "adult" ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, "es");
    });

  const mineIds = mine.map((person) => person._id);
  const messages = mineIds.length
    ? await Message.find({
        $or: [{ senderPersonId: { $in: mineIds } }, { recipientPersonId: { $in: mineIds } }],
      }).sort({ createdAt: -1 })
    : [];

  const card = (person: PersonDoc) => ({
    id: String(person._id),
    displayName: person.displayName,
    kind: person.kind,
    operatorName: operatorName.get(String(person.userId)) || "",
  });

  const inboxMessage = (message: MessageDoc) => ({
    id: String(message._id),
    text: message.text,
    hasImage: message.hasImage,
    createdAt: message.createdAt,
  });

  const sentMessage = (message: MessageDoc) => ({
    ...inboxMessage(message),
    delivery: message.delivery,
  });

  return {
    user: {
      id: String(user._id),
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      phone: user.phone || "",
      email: user.email || "",
    },
    people: mine.map((person) => {
      const recipient = person.recipientPersonId ? byId.get(String(person.recipientPersonId)) : undefined;
      const personId = String(person._id);
      return {
        ...card(person),
        recipient: recipient
          ? {
              id: String(recipient._id),
              displayName: recipient.displayName,
              canReceive: canReceive.get(String(recipient.userId)) === true,
            }
          : null,
        inbox: messages
          .filter((message) => String(message.recipientPersonId) === personId)
          .map(inboxMessage),
        sent: messages
          .filter((message) => String(message.senderPersonId) === personId)
          .map(sentMessage),
      };
    }),
    available: people.filter((person) => !taken.has(String(person._id))).map(card),
  };
}

function newShareToken() {
  return randomBytes(24).toString("base64url");
}

function shareLink(token: string) {
  return `${config.publicUrl}/m/${token}`;
}

function outboundBody(text: string, hasImage: boolean, link: string) {
  const clean = text.trim();
  if (clean && hasImage) return `${clean} También hay una foto: ${link}`;
  if (clean) return clean;
  return `Te dejó una foto. Abrila acá: ${link}`;
}

async function ensureShareToken(message: MessageDoc) {
  if (message.shareToken) return message.shareToken;
  message.shareToken = newShareToken();
  await message.save();
  return message.shareToken;
}

async function deliver(message: MessageDoc, onlyMissing = false) {
  const token = await ensureShareToken(message);
  const link = shareLink(token);
  const recipient = await Person.findById(message.recipientPersonId);
  const operator = recipient ? await User.findById(recipient.userId) : null;
  const title = recipient ? `Para ${recipient.displayName}` : "Tu amigo invisible";
  const body = outboundBody(message.text, message.hasImage, link);
  const imageUrl = message.hasImage ? `${config.publicUrl}/api/share/${token}/image` : undefined;
  const base = String(message._id);

  let whatsapp: ChannelResult = !operator?.phone
    ? { status: "skipped", detail: "Sin WhatsApp en el perfil" }
    : await sendNotification({
        idempotencyKey: `${base}:whatsapp`,
        channel: "whatsapp",
        phone: operator.phone,
        title,
        body,
        recipientName: recipient?.displayName || "alguien",
        link,
        imageUrl,
      });

  let email: ChannelResult = !operator?.email
    ? { status: "skipped", detail: "Sin email en el perfil" }
    : await sendNotification({
        idempotencyKey: `${base}:email`,
        channel: "email",
        email: operator.email,
        title,
        body,
        link,
        imageUrl,
      });

  if (onlyMissing && message.delivery?.whatsapp?.status === "sent") whatsapp = message.delivery.whatsapp;
  if (onlyMissing && message.delivery?.email?.status === "sent") email = message.delivery.email;

  message.delivery = { whatsapp, email };
  await message.save();
  return message.delivery;
}

router.post(
  "/auth/login",
  asyncRoute(async (req, res) => {
    const parsed = z.object({ username: z.string().trim().min(1), password: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Completá usuario y contraseña" });
    }
    const username = parsed.data.username.toLowerCase();
    if (loginBlocked(username)) {
      return res.status(429).json({ error: "Demasiados intentos. Esperá unos minutos." });
    }
    const user = await User.findOne({ username });
    const matches = user ? await bcrypt.compare(parsed.data.password, user.passwordHash) : false;
    if (!user || !matches) {
      markLoginFailure(username);
      return res.status(401).json({ error: "Usuario o contraseña incorrectos" });
    }
    clearLoginFailures(username);
    setSessionCookie(res, signSession({ id: String(user._id), role: user.role }));
    return res.json(await loadPortal(user));
  }),
);

router.post("/auth/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get(
  "/portal",
  requireUser,
  asyncRoute(async (req, res) => {
    const user = await User.findById(req.user!.id);
    if (!user) return res.status(401).json({ error: "Tenés que entrar de nuevo" });
    return res.json(await loadPortal(user));
  }),
);

router.patch(
  "/me",
  requireUser,
  asyncRoute(async (req, res) => {
    const parsed = z.object({ phone: phoneSchema, email: emailSchema }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Revisá los datos" });
    }
    const user = await User.findById(req.user!.id);
    if (!user) return res.status(401).json({ error: "Tenés que entrar de nuevo" });
    user.phone = parsed.data.phone.trim();
    user.email = parsed.data.email.trim().toLowerCase();
    await user.save();
    return res.json(await loadPortal(user));
  }),
);

router.post(
  "/assignments",
  requireUser,
  asyncRoute(async (req, res) => {
    const parsed = z.object({ personId: z.string(), recipientPersonId: z.string() }).safeParse(req.body);
    if (!parsed.success || !mongoose.isValidObjectId(parsed.data?.personId) || !mongoose.isValidObjectId(parsed.data?.recipientPersonId)) {
      return res.status(400).json({ error: "Elegí a una persona" });
    }
    const { personId, recipientPersonId } = parsed.data;
    if (personId === recipientPersonId) {
      return res.status(400).json({ error: "No podés elegirte" });
    }

    const [sender, recipient, taken] = await Promise.all([
      Person.findById(personId),
      Person.findById(recipientPersonId),
      Person.findOne({ recipientPersonId }),
    ]);
    if (!sender || !recipient) return res.status(404).json({ error: "No encontramos a esa persona" });
    if (String(sender.userId) !== req.user!.id) {
      return res.status(403).json({ error: "Esa persona no está en tu cuenta" });
    }
    if (sender.recipientPersonId) {
      return res.status(409).json({ error: "Esa elección ya estaba guardada" });
    }
    if (taken) return res.status(409).json({ error: "Esa persona ya fue elegida" });

    try {
      const updated = await Person.findOneAndUpdate(
        { _id: sender._id, userId: req.user!.id, recipientPersonId: { $exists: false } },
        { $set: { recipientPersonId: recipient._id } },
        { new: true },
      );
      if (!updated) return res.status(409).json({ error: "Esa elección ya estaba guardada" });
    } catch (error) {
      if (isDuplicate(error)) return res.status(409).json({ error: "Esa persona ya fue elegida" });
      throw error;
    }

    const user = await User.findById(req.user!.id);
    return res.json(await loadPortal(user!));
  }),
);

router.post(
  "/messages",
  requireUser,
  uploadImage,
  asyncRoute(async (req, res) => {
    const personId = String(req.body?.personId || "");
    const text = String(req.body?.text || "").trim();
    const file = req.file;
    if (!mongoose.isValidObjectId(personId)) {
      return res.status(400).json({ error: "No encontramos a esa persona" });
    }
    if (!text && !file) return res.status(400).json({ error: "Escribí un mensaje o elegí una foto" });
    if (Array.from(text).length > TEXT_LIMIT) {
      return res.status(400).json({ error: `El mensaje puede tener hasta ${TEXT_LIMIT} caracteres` });
    }

    const sender = await Person.findById(personId);
    if (!sender) return res.status(404).json({ error: "No encontramos a esa persona" });
    if (String(sender.userId) !== req.user!.id) {
      return res.status(403).json({ error: "Esa persona no está en tu cuenta" });
    }
    if (!sender.recipientPersonId) {
      return res.status(400).json({ error: "Primero elegí a quién le escribe" });
    }

    const senderUser = await User.findById(req.user!.id);
    if (!hasContact(senderUser)) {
      return res.status(400).json({ error: "Primero guardá tu WhatsApp y tu email" });
    }
    const recipientPerson = await Person.findById(sender.recipientPersonId);
    const recipientUser = recipientPerson ? await User.findById(recipientPerson.userId) : null;
    if (!hasContact(recipientUser)) {
      const name = recipientPerson?.displayName || "Esa persona";
      return res.status(400).json({
        error: `La cuenta de ${name} todavía no tiene WhatsApp y email. Cuando estén cargados, vas a poder escribirle.`,
      });
    }

    const message = await Message.create({
      senderPersonId: sender._id,
      recipientPersonId: sender.recipientPersonId,
      text,
      hasImage: Boolean(file),
      shareToken: newShareToken(),
      delivery: {
        whatsapp: { status: "skipped", detail: "" },
        email: { status: "skipped", detail: "" },
      },
    });

    if (file) {
      try {
        await MessageImage.create({
          messageId: message._id,
          data: file.buffer,
          contentType: file.mimetype,
        });
      } catch (error) {
        await Message.deleteOne({ _id: message._id });
        throw error;
      }
    }

    const delivery = await deliver(message);
    return res.status(201).json({ notice: deliveryNotice(delivery) });
  }),
);

function validShareToken(value: string) {
  return /^[A-Za-z0-9_-]{16,128}$/.test(value);
}

router.get(
  "/share/:token",
  asyncRoute(async (req, res) => {
    const token = String(req.params.token || "");
    if (!validShareToken(token)) return res.status(404).json({ error: "No encontramos ese mensaje" });
    const message = await Message.findOne({ shareToken: token });
    if (!message) return res.status(404).json({ error: "No encontramos ese mensaje" });
    const recipient = await Person.findById(message.recipientPersonId);
    return res.json({
      title: recipient ? `Para ${recipient.displayName}` : "Tu amigo invisible",
      text: message.text,
      hasImage: message.hasImage,
    });
  }),
);

router.get(
  "/share/:token/image",
  asyncRoute(async (req, res) => {
    const token = String(req.params.token || "");
    if (!validShareToken(token)) return res.status(404).end();
    const message = await Message.findOne({ shareToken: token });
    if (!message?.hasImage) return res.status(404).end();
    const image = await MessageImage.findOne({ messageId: message._id });
    if (!image) return res.status(404).end();
    res.setHeader("Content-Type", image.contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.send(image.data);
  }),
);

router.get(
  "/messages/:id/image",
  requireUser,
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
    const message = await Message.findById(req.params.id);
    if (!message?.hasImage) return res.status(404).end();

    if (req.user!.role !== "admin") {
      const related = await Person.find({
        _id: { $in: [message.senderPersonId, message.recipientPersonId] },
        userId: req.user!.id,
      });
      if (!related.length) return res.status(404).end();
    }

    const image = await MessageImage.findOne({ messageId: message._id });
    if (!image) return res.status(404).end();
    res.setHeader("Content-Type", image.contentType);
    res.setHeader("Cache-Control", "private, max-age=86400");
    return res.send(image.data);
  }),
);

router.get(
  "/admin/overview",
  requireUser,
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const [users, people, messages] = await Promise.all([
      User.find().sort({ displayName: 1 }),
      Person.find().sort({ displayName: 1 }),
      Message.find().sort({ createdAt: -1 }).limit(300),
    ]);
    const personName = new Map(people.map((person) => [String(person._id), person.displayName]));
    const operatorName = new Map(users.map((user) => [String(user._id), user.displayName]));

    return res.json({
      users: users.map((user) => ({
        id: String(user._id),
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        phone: user.phone || "",
        email: user.email || "",
        people: people
          .filter((person) => String(person.userId) === String(user._id))
          .map((person) => ({
            id: String(person._id),
            displayName: person.displayName,
            kind: person.kind,
            recipientId: idOf(person.recipientPersonId),
          })),
      })),
      people: people.map((person) => ({
        id: String(person._id),
        displayName: person.displayName,
        kind: person.kind,
        userId: String(person.userId),
        operatorName: operatorName.get(String(person.userId)) || "",
        recipientId: idOf(person.recipientPersonId),
        recipientName: person.recipientPersonId ? personName.get(String(person.recipientPersonId)) || "" : "",
      })),
      messages: messages.map((message) => ({
        id: String(message._id),
        text: message.text,
        hasImage: message.hasImage,
        createdAt: message.createdAt,
        senderName: personName.get(String(message.senderPersonId)) || "Alguien",
        recipientName: personName.get(String(message.recipientPersonId)) || "Alguien",
        delivery: message.delivery,
      })),
    });
  }),
);

router.post(
  "/admin/users",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const parsed = z
      .object({
        displayName: nameSchema,
        username: usernameSchema,
        password: passwordSchema,
        phone: z.string().optional().default(""),
        email: z.string().optional().default(""),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Revisá los datos" });
    }

    const phone = parsed.data.phone.trim();
    const email = parsed.data.email.trim().toLowerCase();
    if (phone && !phoneSchema.safeParse(phone).success) {
      return res.status(400).json({ error: "El WhatsApp es muy corto" });
    }
    if (email && !emailSchema.safeParse(email).success) {
      return res.status(400).json({ error: "El email no es válido" });
    }
    if (await nameTaken(parsed.data.displayName)) {
      return res.status(409).json({ error: "Ya hay alguien con ese nombre" });
    }

    try {
      const user = await User.create({
        username: parsed.data.username.toLowerCase(),
        passwordHash: await bcrypt.hash(parsed.data.password, 10),
        displayName: parsed.data.displayName,
        role: "guest",
        phone,
        email,
      });
      await Person.create({
        displayName: parsed.data.displayName,
        kind: "adult",
        userId: user._id,
      });
    } catch (error) {
      if (isDuplicate(error)) return res.status(409).json({ error: "Ese usuario ya existe" });
      throw error;
    }
    return res.status(201).json({ ok: true });
  }),
);

router.patch(
  "/admin/users/:id",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: "No encontramos la cuenta" });
    }
    const parsed = z
      .object({
        displayName: nameSchema.optional(),
        phone: z.string().optional(),
        email: z.string().optional(),
        password: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Revisá los datos" });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "No encontramos la cuenta" });
    const adult = await Person.findOne({ userId: user._id, kind: "adult" });

    if (parsed.data.displayName) {
      if (await nameTaken(parsed.data.displayName, adult ? String(adult._id) : undefined)) {
        return res.status(409).json({ error: "Ya hay alguien con ese nombre" });
      }
      user.displayName = parsed.data.displayName;
      if (adult) adult.displayName = parsed.data.displayName;
    }
    if (parsed.data.phone !== undefined) {
      const phone = parsed.data.phone.trim();
      if (phone && !phoneSchema.safeParse(phone).success) {
        return res.status(400).json({ error: "El WhatsApp es muy corto" });
      }
      user.phone = phone;
    }
    if (parsed.data.email !== undefined) {
      const email = parsed.data.email.trim().toLowerCase();
      if (email && !emailSchema.safeParse(email).success) {
        return res.status(400).json({ error: "El email no es válido" });
      }
      user.email = email;
    }
    if (parsed.data.password) {
      const password = passwordSchema.safeParse(parsed.data.password);
      if (!password.success) {
        return res.status(400).json({ error: password.error.issues[0]?.message || "Revisá la contraseña" });
      }
      user.passwordHash = await bcrypt.hash(password.data, 10);
    }

    await user.save();
    if (adult) await adult.save();
    return res.json({ ok: true });
  }),
);

async function blockedByHistory(personIds: mongoose.Types.ObjectId[]) {
  const messages = await Message.countDocuments({
    $or: [{ senderPersonId: { $in: personIds } }, { recipientPersonId: { $in: personIds } }],
  });
  if (messages) return "Hay mensajes de esta persona. Reiniciá la Navidad antes de borrarla.";
  const pointed = await Person.countDocuments({
    recipientPersonId: { $in: personIds },
    _id: { $nin: personIds },
  });
  if (pointed) return "Alguien le escribe a esta persona. Cambiá esa asignación primero.";
  return null;
}

router.delete(
  "/admin/users/:id",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: "No encontramos la cuenta" });
    }
    if (req.params.id === req.user!.id) {
      return res.status(400).json({ error: "No podés borrar tu propia cuenta" });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "No encontramos la cuenta" });
    if (user.role === "admin") {
      const admins = await User.countDocuments({ role: "admin" });
      if (admins <= 1) return res.status(400).json({ error: "Tiene que quedar un administrador" });
    }
    const people = await Person.find({ userId: user._id });
    const reason = await blockedByHistory(people.map((person) => person._id));
    if (reason) return res.status(409).json({ error: reason });
    await Person.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
    return res.json({ ok: true });
  }),
);

router.post(
  "/admin/users/:id/restart",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: "No encontramos la cuenta" });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "No encontramos la cuenta" });
    if (user.role === "admin") {
      return res.status(400).json({ error: "La cuenta de administrador no se reinicia por acá" });
    }

    const people = await Person.find({ userId: user._id });
    const personIds = people.map((person) => person._id);
    const messages = await Message.find({
      $or: [{ senderPersonId: { $in: personIds } }, { recipientPersonId: { $in: personIds } }],
    }).select("_id");
    const messageIds = messages.map((message) => message._id);
    await MessageImage.deleteMany({ messageId: { $in: messageIds } });
    await Message.deleteMany({ _id: { $in: messageIds } });
    if (personIds.length) {
      await Person.updateMany({ _id: { $in: personIds } }, { $unset: { recipientPersonId: 1 } });
    }
    user.phone = "";
    user.email = "";
    await user.save();
    return res.json({ ok: true });
  }),
);

router.post(
  "/admin/children",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const parsed = z.object({ userId: z.string(), displayName: nameSchema }).safeParse(req.body);
    if (!parsed.success || !mongoose.isValidObjectId(parsed.data?.userId)) {
      return res.status(400).json({ error: parsed.error?.issues[0]?.message || "Elegí la cuenta de la familia" });
    }
    const parent = await User.findById(parsed.data.userId);
    if (!parent) return res.status(404).json({ error: "No encontramos esa cuenta" });
    if (await nameTaken(parsed.data.displayName)) {
      return res.status(409).json({ error: "Ya hay alguien con ese nombre" });
    }
    await Person.create({
      displayName: parsed.data.displayName,
      kind: "child",
      userId: parent._id,
    });
    return res.status(201).json({ ok: true });
  }),
);

router.patch(
  "/admin/people/:id",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const parsed = z.object({ displayName: nameSchema }).safeParse(req.body);
    if (!parsed.success || !mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: parsed.error?.issues[0]?.message || "Revisá el nombre" });
    }
    const person = await Person.findById(req.params.id);
    if (!person) return res.status(404).json({ error: "No encontramos a esa persona" });
    if (person.kind !== "child") {
      return res.status(400).json({ error: "El nombre del adulto se cambia en su cuenta" });
    }
    if (await nameTaken(parsed.data.displayName, String(person._id))) {
      return res.status(409).json({ error: "Ya hay alguien con ese nombre" });
    }
    person.displayName = parsed.data.displayName;
    await person.save();
    return res.json({ ok: true });
  }),
);

router.delete(
  "/admin/people/:id",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: "No encontramos a esa persona" });
    }
    const person = await Person.findById(req.params.id);
    if (!person) return res.status(404).json({ error: "No encontramos a esa persona" });
    if (person.kind !== "child") {
      return res.status(400).json({ error: "Para sacar a un adulto, borrá su cuenta" });
    }
    const reason = await blockedByHistory([person._id]);
    if (reason) return res.status(409).json({ error: reason });
    await Person.deleteOne({ _id: person._id });
    return res.json({ ok: true });
  }),
);

router.put(
  "/admin/people/:id/assignment",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: "No encontramos a esa persona" });
    }
    const parsed = z.object({ recipientPersonId: z.string().nullable() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Elegí a una persona" });

    const person = await Person.findById(req.params.id);
    if (!person) return res.status(404).json({ error: "No encontramos a esa persona" });

    const recipientId = parsed.data.recipientPersonId;
    if (!recipientId) {
      await Person.updateOne({ _id: person._id }, { $unset: { recipientPersonId: 1 } });
      return res.json({ ok: true });
    }
    if (!mongoose.isValidObjectId(recipientId)) {
      return res.status(400).json({ error: "Elegí a una persona" });
    }
    if (recipientId === String(person._id)) {
      return res.status(400).json({ error: "No puede elegirse a sí mismo" });
    }
    const recipient = await Person.findById(recipientId);
    if (!recipient) return res.status(404).json({ error: "No encontramos a esa persona" });
    const taken = await Person.findOne({
      recipientPersonId: recipient._id,
      _id: { $ne: person._id },
    });
    if (taken) {
      return res.status(409).json({ error: `${taken.displayName} ya le escribe a ${recipient.displayName}` });
    }

    try {
      await Person.updateOne({ _id: person._id }, { $set: { recipientPersonId: recipient._id } });
    } catch (error) {
      if (isDuplicate(error)) {
        return res.status(409).json({ error: "Esa persona ya fue elegida" });
      }
      throw error;
    }
    return res.json({ ok: true });
  }),
);

router.post(
  "/admin/messages/:id/resend",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: "No encontramos el mensaje" });
    }
    const message = await Message.findById(req.params.id);
    if (!message) return res.status(404).json({ error: "No encontramos el mensaje" });
    const delivery = await deliver(message, true);
    return res.json({ notice: deliveryNotice(delivery), delivery });
  }),
);

router.post(
  "/admin/reset",
  requireUser,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const parsed = z.object({ confirmation: z.string() }).safeParse(req.body);
    if (parsed.data?.confirmation !== "NAVIDAD") {
      return res.status(400).json({ error: "Escribí NAVIDAD para confirmar" });
    }
    const messages = await Message.find().select("_id");
    await MessageImage.deleteMany({ messageId: { $in: messages.map((message) => message._id) } });
    await Message.deleteMany({});
    await Person.updateMany({}, { $unset: { recipientPersonId: 1 } });
    return res.json({ ok: true });
  }),
);

export default router;
