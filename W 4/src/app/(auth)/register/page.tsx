import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { registerAction } from "@/modules/auth/actions";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <>
      <h2 className="mb-6 text-lg font-semibold">Create your account</h2>
      <AuthForm
        action={registerAction}
        submitLabel="Create account"
        fields={[
          { name: "name", label: "Your name", type: "text", autoComplete: "name" },
          { name: "email", label: "Email", type: "email", autoComplete: "email" },
          { name: "password", label: "Password (10+ characters)", type: "password", autoComplete: "new-password" },
          { name: "workspaceName", label: "Workspace name", type: "text", autoComplete: "organization", placeholder: "Acme Media" },
        ]}
      />
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="text-accent-2 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
