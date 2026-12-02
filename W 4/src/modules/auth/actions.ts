"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { randomToken } from "@/lib/crypto";
import { slugify } from "@/lib/utils";
import { loginSchema, registerSchema } from "@/modules/auth/schemas";
import { createSession, destroySession } from "@/modules/auth/session";
import { recordAudit } from "@/modules/audit/log";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const SETUP_ERROR =
  "The server could not reach its database. If you run this app, check DATABASE_URL, ENCRYPTION_KEY and that migrations were applied (see /api/health).";

// A real hash, verified against when the email is unknown, so response time does not reveal
// which emails exist.
let dummyHash: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomToken(16));
  return dummyHash;
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    workspaceName: formData.get("workspaceName"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const { name, email, password, workspaceName } = parsed.data;

  let existing: { id: string } | null;
  try {
    existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  } catch (err) {
    console.error("register: database unavailable", err);
    return { error: SETUP_ERROR };
  }
  if (existing) {
    return { fieldErrors: { email: ["An account with this email already exists"] } };
  }

  const passwordHash = await hashPassword(password);
  const slug = `${slugify(workspaceName)}-${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;

  let userId: string;
  try {
    userId = await db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name, email, passwordHash }, select: { id: true } });
      const workspace = await tx.workspace.create({ data: { name: workspaceName, slug }, select: { id: true } });
      await tx.membership.create({ data: { userId: user.id, workspaceId: workspace.id, role: "OWNER" } });
      await recordAudit({ workspaceId: workspace.id, actorId: user.id, action: "workspace.created" }, tx);
      return user.id;
    });
  } catch (err) {
    // Unique violation: a concurrent registration with the same email won the race.
    if ((err as { code?: string }).code === "P2002") {
      return { fieldErrors: { email: ["An account with this email already exists"] } };
    }
    console.error("register failed", err);
    return { error: "Could not create your account. Please try again." };
  }

  try {
    await createSession(userId);
  } catch (err) {
    console.error("register: could not create session", err);
    return { error: SETUP_ERROR };
  }
  redirect("/dashboard");
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const { email, password } = parsed.data;

  let user: { id: string; passwordHash: string } | null;
  try {
    user = await db.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
  } catch (err) {
    console.error("login: database unavailable", err);
    return { error: SETUP_ERROR };
  }
  const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), password);
  if (!user || !ok) {
    return { error: "Incorrect email or password" };
  }

  try {
    await createSession(user.id);
  } catch (err) {
    console.error("login: could not create session", err);
    return { error: SETUP_ERROR };
  }
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}
