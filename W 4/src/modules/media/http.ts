import { NextResponse } from "next/server";
import { getWorkspaceContext, type WorkspaceContext } from "@/modules/workspaces/context";
import { StorageNotConfiguredError } from "@/lib/storage";

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status });
}

type Handler<P> = (ctx: WorkspaceContext, req: Request, params: P) => Promise<Response>;

/**
 * Wraps a route handler: requires a signed-in workspace member and converts
 * known failures to consistent JSON errors. Unknown errors are logged, never leaked.
 */
export function withWorkspace<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: Request, routeCtx: { params: Promise<P> }): Promise<Response> => {
    const ctx = await getWorkspaceContext();
    if (!ctx) return json({ error: "unauthorized" }, 401);
    try {
      return await handler(ctx, req, await routeCtx.params);
    } catch (err) {
      if (err instanceof StorageNotConfiguredError) {
        return json({ error: "storage_not_configured", message: "Object storage is not configured on this server." }, 503);
      }
      console.error("media route failed", err);
      return json({ error: "internal_error" }, 500);
    }
  };
}
