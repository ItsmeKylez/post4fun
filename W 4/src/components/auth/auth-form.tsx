"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { FormState } from "@/modules/auth/actions";

type Field = { name: string; label: string; type: string; autoComplete: string; placeholder?: string };

export function AuthForm({
  action,
  fields,
  submitLabel,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  fields: Field[];
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {fields.map((f) => {
        const err = state.fieldErrors?.[f.name]?.[0];
        return (
          <div key={f.name}>
            <Label htmlFor={f.name}>{f.label}</Label>
            <Input
              id={f.name}
              name={f.name}
              type={f.type}
              autoComplete={f.autoComplete}
              placeholder={f.placeholder}
              aria-invalid={err ? true : undefined}
              aria-describedby={err ? `${f.name}-error` : undefined}
              required
            />
            {err && (
              <p id={`${f.name}-error`} className="mt-1 text-xs text-danger">
                {err}
              </p>
            )}
          </div>
        );
      })}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Please wait…" : submitLabel}
      </Button>
    </form>
  );
}
