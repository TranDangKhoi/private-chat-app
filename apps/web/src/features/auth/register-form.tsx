import { type RegisterInput, registerSchema } from "@chat/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useRegister } from "./auth-mutations";

interface RegisterFormField {
  name: keyof RegisterInput;
  label: string;
  inputType?: string;
  autoComplete: string;
}

const REGISTER_FORM_FIELDS: RegisterFormField[] = [
  { name: "displayName", label: "Display name", autoComplete: "name" },
  { name: "username", label: "Username", autoComplete: "username" },
  { name: "email", label: "Email", inputType: "email", autoComplete: "email" },
  { name: "password", label: "Password", inputType: "password", autoComplete: "new-password" },
];

export function RegisterForm({ onRegistered }: { onRegistered: () => void }) {
  const registerMutation = useRegister();
  const form = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: "", username: "", email: "", password: "" },
  });

  const submitForm = form.handleSubmit((newAccount) =>
    registerMutation.mutate(newAccount, { onSuccess: onRegistered }),
  );

  return (
    <form onSubmit={submitForm}>
      <FieldGroup>
        {REGISTER_FORM_FIELDS.map(({ name, label, inputType, autoComplete }) => (
          <Controller
            key={name}
            name={name}
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={name}>{label}</FieldLabel>
                <Input
                  {...field}
                  id={name}
                  type={inputType}
                  autoComplete={autoComplete}
                  aria-invalid={fieldState.invalid}
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        ))}
        {registerMutation.error && <FieldError>{registerMutation.error.message}</FieldError>}
        <Button type="submit" size="lg" disabled={registerMutation.isPending}>
          {registerMutation.isPending ? "Creating account…" : "Create account"}
        </Button>
      </FieldGroup>
    </form>
  );
}
