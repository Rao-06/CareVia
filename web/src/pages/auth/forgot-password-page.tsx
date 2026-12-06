import { useEffect } from "react";
import { useNavigate } from "react-router";

import { AuthShell } from "@/features/auth/auth-shell";
import { ForgotPassword } from "@/features/auth/forgot-password";

/**
 * /forgot-password: not linked from the sign-in page. An administrator who
 * forgot their password opens this address directly.
 */
export function ForgotPasswordPage() {
  const navigate = useNavigate();

  useEffect(() => {
    document.title = "Reset password · Carevia Admin";
  }, []);

  return (
    <AuthShell>
      <ForgotPassword
        initialEmail=""
        onBack={() => navigate("/login", { replace: true })}
      />
    </AuthShell>
  );
}
