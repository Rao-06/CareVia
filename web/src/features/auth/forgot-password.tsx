import { useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, KeyRound, Lock, Mail } from "lucide-react";

import { Button, Field, Input } from "@/components/ui";
import {
  ApiError,
  MIN_ADMIN_PASSWORD,
  confirmPasswordReset,
  requestPasswordReset,
} from "@/services/api";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Step = "email" | "code" | "done";

/**
 * Forgot password on the sign-in page: a 6-digit code is emailed to the
 * administrator, then they choose a new password. Every session they had is
 * signed out. A disabled admin account still needs a super administrator.
 */
export function ForgotPassword({
  initialEmail,
  onBack,
}: {
  initialEmail: string;
  onBack: (email: string) => void;
}) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [minutes, setMinutes] = useState(15);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const message = (error: unknown, fallback: string) =>
    error instanceof ApiError ? error.message : fallback;

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setFormError(null);
    if (!EMAIL.test(email.trim())) {
      setErrors({ email: "Enter your administrator email address." });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const r = await requestPasswordReset(email.trim());
      setMinutes(r.expiresInMinutes);
      setCode("");
      setStep("code");
    } catch (error) {
      setFormError(
        message(error, "The code could not be sent. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const digits = code.replace(/\s/g, "");
    const found: Record<string, string | undefined> = {};
    if (!/^\d{6}$/.test(digits))
      found.code = "Enter the 6-digit code from the email.";
    if (password.length < MIN_ADMIN_PASSWORD)
      found.password = `Use at least ${MIN_ADMIN_PASSWORD} characters.`;
    if (repeat !== password) found.repeat = "The passwords do not match.";
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    setBusy(true);
    try {
      await confirmPasswordReset(email.trim(), digits, password);
      setPassword("");
      setRepeat("");
      setStep("done");
    } catch (error) {
      setCode("");
      if (error instanceof ApiError && error.code === "reset_code_locked")
        setStep("email");
      setFormError(
        message(error, "Your password could not be reset. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  const title =
    step === "email"
      ? "Reset your password"
      : step === "code"
        ? "Check your email"
        : "Password changed";
  const subtitle =
    step === "email"
      ? "Enter your administrator email. We will email you a 6-digit code."
      : step === "code"
        ? `If ${email.trim()} belongs to an active administrator, we sent a code to it. It expires in ${minutes} minutes.`
        : "Your new password is saved and you were signed out everywhere. Sign in with it now.";

  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight text-ink">
        {title}
      </h1>
      <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>

      {formError ? (
        <p
          role="alert"
          className="mt-6 rounded-control bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger"
        >
          {formError}
        </p>
      ) : null}

      {step === "email" ? (
        <form
          noValidate
          onSubmit={sendCode}
          className="mt-6 flex flex-col gap-5"
        >
          <Field label="Email" error={errors.email}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="email"
                autoComplete="username"
                autoFocus
                leadingIcon={<Mail />}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                disabled={busy}
              />
            )}
          </Field>
          <Button type="submit" loading={busy} className="mt-1 w-full">
            Email me a code
          </Button>
        </form>
      ) : null}

      {step === "code" ? (
        <form noValidate onSubmit={reset} className="mt-6 flex flex-col gap-5">
          <Field label="Reset code" error={errors.code}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={7}
                leadingIcon={<KeyRound />}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                disabled={busy}
                className="tracking-[0.3em]"
              />
            )}
          </Field>
          <Field
            label="New password"
            error={errors.password}
            hint={`At least ${MIN_ADMIN_PASSWORD} characters.`}
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="password"
                autoComplete="new-password"
                leadingIcon={<Lock />}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                disabled={busy}
              />
            )}
          </Field>
          <Field label="Repeat new password" error={errors.repeat}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="password"
                autoComplete="new-password"
                leadingIcon={<Lock />}
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                disabled={busy}
              />
            )}
          </Field>
          <Button type="submit" loading={busy} className="mt-1 w-full">
            Save new password
          </Button>
          <button
            type="button"
            onClick={() => sendCode()}
            disabled={busy}
            className="focus-ring self-center rounded-lg px-2 py-1 text-sm font-semibold text-primary hover:underline"
          >
            Send a new code
          </button>
        </form>
      ) : null}

      {step === "done" ? (
        <div className="mt-6 flex flex-col gap-5">
          <p className="flex items-center gap-2 rounded-control bg-success-soft px-3 py-2.5 text-sm font-medium text-success">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            Password changed.
          </p>
          <Button className="w-full" onClick={() => onBack(email.trim())}>
            Back to sign in
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onBack(email.trim())}
          disabled={busy}
          className="focus-ring mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to sign in
        </button>
      )}

      <p className="mt-6 text-sm text-ink-secondary">
        Is your admin account disabled? A super administrator has to turn it
        back on.
      </p>
    </>
  );
}
