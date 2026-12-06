import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
} from "lucide-react";

import { Button, Field, Input } from "@/components/ui";
import { useAdminSession } from "@/features/auth/admin-session";
import { AuthShell } from "@/features/auth/auth-shell";
import { safeNext } from "@/features/auth/guards";
import { ApiError, type SignInCodeChallenge } from "@/services/api";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sign-in for Carevia administrators. There is no sign-up: admins are created
 * on the server. Two steps when the server has email set up: the password,
 * then a 6-digit code emailed to the admin's address.
 */
export function LoginPage() {
  const { signIn, verifyCode, state } = useAdminSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<SignInCodeChallenge | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | undefined>();

  useEffect(() => {
    document.title = "Sign in · Carevia Admin";
  }, []);

  const notice =
    params.get("reason") === "expired" ||
    (state.status === "signed-out" && state.reason === "expired")
      ? "Your session ended, so you were signed out. Please sign in again."
      : state.status === "signed-out" && state.reason === "signed-out"
        ? "You have been signed out."
        : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!EMAIL.test(email.trim()))
      next.email = "Enter your administrator email address.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;

    setBusy(true);
    try {
      const next = await signIn(email.trim(), password);
      if (next) {
        // The password was right: now the emailed code.
        setPassword("");
        setChallenge(next);
        setCode("");
        setCodeError(undefined);
        setBusy(false);
        return;
      }
      navigate(safeNext(params.get("next")), { replace: true });
    } catch (error) {
      setPassword("");
      setFormError(
        error instanceof ApiError
          ? error.message
          : "Sign-in failed. Please try again.",
      );
      setBusy(false);
    }
  }

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    const digits = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(digits)) {
      setCodeError("Enter the 6-digit code from the email.");
      return;
    }
    setCodeError(undefined);
    setFormError(null);
    setBusy(true);
    try {
      await verifyCode(challenge.challengeId, digits);
      navigate(safeNext(params.get("next")), { replace: true });
    } catch (error) {
      setCode("");
      const message =
        error instanceof ApiError
          ? error.message
          : "The code could not be checked. Please try again.";
      // An expired or locked code: start again from the password.
      if (error instanceof ApiError && error.code === "login_code_locked")
        setChallenge(null);
      setFormError(message);
      setBusy(false);
    }
  }

  function backToPassword() {
    setChallenge(null);
    setCode("");
    setCodeError(undefined);
    setFormError(null);
  }

  return (
    <AuthShell>
      <>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">
          {challenge ? "Check your email" : "Sign in"}
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          {challenge
            ? `We sent a 6-digit sign-in code to ${challenge.sentTo}. It expires in ${challenge.expiresInMinutes} minutes.`
            : "For authorised Carevia administrators only."}
        </p>

        {notice && !challenge ? (
          <p
            role="status"
            className="mt-6 rounded-control bg-info-soft px-3 py-2.5 text-sm font-medium text-info"
          >
            {notice}
          </p>
        ) : null}
        {formError ? (
          <p
            role="alert"
            className="mt-6 rounded-control bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger"
          >
            {formError}
          </p>
        ) : null}

        {challenge ? (
          <form
            noValidate
            onSubmit={submitCode}
            className="mt-6 flex flex-col gap-5"
          >
            <Field label="Sign-in code" error={codeError}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={7}
                  leadingIcon={<KeyRound />}
                  value={code}
                  onChange={(e) =>
                    setCode(e.target.value.replace(/[^\d ]/g, ""))
                  }
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  disabled={busy}
                  className="tracking-[0.3em]"
                />
              )}
            </Field>
            <Button type="submit" loading={busy} className="mt-1 w-full">
              Verify and sign in
            </Button>
            <button
              type="button"
              onClick={backToPassword}
              disabled={busy}
              className="focus-ring inline-flex items-center justify-center gap-1.5 self-center rounded-lg px-2 py-1 text-sm font-semibold text-primary hover:underline"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back, or send a new code
            </button>
          </form>
        ) : (
          <form
            noValidate
            onSubmit={submit}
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

            <Field label="Password" error={errors.password}>
              {({ id, describedBy, invalid }) => (
                <div className="relative">
                  <Input
                    id={id}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    leadingIcon={<Lock />}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    disabled={busy}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    className="focus-ring absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-muted hover:text-primary"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="size-[18px]" />
                    ) : (
                      <Eye aria-hidden="true" className="size-[18px]" />
                    )}
                  </button>
                </div>
              )}
            </Field>

            <Button type="submit" loading={busy} className="mt-1 w-full">
              Sign in
            </Button>
          </form>
        )}
      </>
    </AuthShell>
  );
}
