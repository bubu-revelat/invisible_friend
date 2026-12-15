import bcrypt from "bcryptjs";
import mongoose, { Schema, type Types } from "mongoose";
import { config } from "./config.js";

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    displayName: { type: String, required: true, trim: true },
    role: { type: String, enum: ["admin", "guest"], default: "guest" },
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
  },
  { timestamps: true },
);

const personSchema = new Schema(
  {
    displayName: { type: String, required: true, trim: true },
    kind: { type: String, enum: ["adult", "child"], required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    recipientPersonId: { type: Schema.Types.ObjectId, ref: "Person" },
  },
  { timestamps: true },
);

personSchema.index({ recipientPersonId: 1 }, { unique: true, sparse: true });

const channelSchema = new Schema(
  {
    status: { type: String, enum: ["sent", "failed", "skipped"], required: true },
    detail: { type: String, default: "" },
  },
  { _id: false },
);

const messageSchema = new Schema(
  {
    senderPersonId: { type: Schema.Types.ObjectId, ref: "Person", required: true, index: true },
    recipientPersonId: { type: Schema.Types.ObjectId, ref: "Person", required: true, index: true },
    text: { type: String, default: "" },
    hasImage: { type: Boolean, default: false },
    shareToken: { type: String, unique: true, sparse: true },
    delivery: {
      whatsapp: { type: channelSchema, required: true },
      email: { type: channelSchema, required: true },
    },
  },
  { timestamps: true },
);

const imageSchema = new Schema({
  messageId: { type: Schema.Types.ObjectId, ref: "Message", required: true, unique: true },
  data: { type: Buffer, required: true },
  contentType: { type: String, required: true },
});

export type Role = "admin" | "guest";
export type ChannelStatus = "sent" | "failed" | "skipped";

export type ChannelResult = {
  status: ChannelStatus;
  detail: string;
};

export type UserDoc = mongoose.Document & {
  username: string;
  passwordHash: string;
  displayName: string;
  role: Role;
  phone: string;
  email: string;
};

export type PersonDoc = mongoose.Document & {
  displayName: string;
  kind: "adult" | "child";
  userId: Types.ObjectId;
  recipientPersonId?: Types.ObjectId | null;
};

export type MessageDoc = mongoose.Document & {
  senderPersonId: Types.ObjectId;
  recipientPersonId: Types.ObjectId;
  text: string;
  hasImage: boolean;
  shareToken?: string;
  delivery: { whatsapp: ChannelResult; email: ChannelResult };
  createdAt: Date;
};

export const User = mongoose.model<UserDoc>("User", userSchema);
export const Person = mongoose.model<PersonDoc>("Person", personSchema);
export const Message = mongoose.model<MessageDoc>("Message", messageSchema);
export const MessageImage = mongoose.model(
  "MessageImage",
  imageSchema,
);

export async function connectDb() {
  // Render often dials Atlas over IPv6. Atlas answers that with a TLS
  // internal error unless ::/0 is allowed. IPv4 is covered by 0.0.0.0/0.
  await mongoose.connect(config.mongoUri, { family: 4 });
}

export async function ensureAdmin() {
  if (!config.adminUsername || !config.adminPassword) {
    console.warn("Faltan ADMIN_USERNAME o ADMIN_PASSWORD en el .env");
    return;
  }

  const passwordHash = await bcrypt.hash(config.adminPassword, 10);
  const existing = await User.findOne({ username: config.adminUsername });
  if (!existing) {
    const user = await User.create({
      username: config.adminUsername,
      passwordHash,
      displayName: config.adminName,
      role: "admin",
    });
    await Person.create({
      displayName: config.adminName,
      kind: "adult",
      userId: user._id,
    });
    console.log(`Cuenta admin creada: ${config.adminUsername}`);
    return;
  }

  const matches = await bcrypt.compare(config.adminPassword, existing.passwordHash);
  if (!matches || existing.role !== "admin") {
    existing.passwordHash = passwordHash;
    existing.role = "admin";
    await existing.save();
    console.log(`Contraseña admin actualizada desde el .env: ${config.adminUsername}`);
  }

  const person = await Person.findOne({ userId: existing._id, kind: "adult" });
  if (!person) {
    await Person.create({
      displayName: existing.displayName || config.adminName,
      kind: "adult",
      userId: existing._id,
    });
  }
}
