import { z } from "zod";

export const workspaceNameSchema = z.string().trim().min(2, "Workspace name needs at least 2 characters").max(60);

export const createWorkspaceSchema = z.object({ name: workspaceNameSchema });

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  role: z.enum(["ADMIN", "MEMBER", "VIEWER"]),
});

export const changeRoleSchema = z.object({
  membershipId: z.string().min(1).max(64),
  role: z.enum(["OWNER", "ADMIN", "MEMBER", "VIEWER"]),
});

export const idSchema = z.string().min(1).max(64);
