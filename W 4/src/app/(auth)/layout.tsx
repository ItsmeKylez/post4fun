export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="bg-glow flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-accent shadow-glow text-lg font-bold">
            P
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">SocialHub</h1>
          <p className="mt-1 text-sm text-muted">Multi-platform social publishing</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-glow sm:p-8">{children}</div>
      </div>
    </main>
  );
}
