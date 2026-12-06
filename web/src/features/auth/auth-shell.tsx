import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

/** The two-panel layout of the admin sign-in pages: brand on the left, the form on the right. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-primary-deep via-primary to-[#0a6b51] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 size-96 rounded-full bg-emerald/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-32 -left-16 size-96 rounded-full bg-white/10 blur-3xl"
        />
        <div className="relative flex items-center gap-3">
          <img
            src="/favicon.svg"
            alt=""
            width={44}
            height={44}
            className="rounded-xl ring-2 ring-white/20"
          />
          <span className="text-xl font-extrabold tracking-tight">
            Carevia Admin
          </span>
        </div>
        <div className="relative max-w-md">
          {/* A tagline, not the heading: the brand panel is hidden on phones, and "Sign in" is what the page is. */}
          <p className="text-4xl leading-tight font-extrabold tracking-tight">
            Your Personal Digital Care Companion
          </p>
          <p className="mt-4 text-base text-white/80">
            Manage accounts, subscriptions and caregiver connections, and follow
            how the platform is growing.
          </p>
        </div>
        <p className="relative flex items-center gap-2 text-sm text-white/75">
          <ShieldCheck aria-hidden="true" className="size-4" />
          Patients’ medical information is never shown in this dashboard.
        </p>
      </section>

      {/* Form */}
      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/favicon.svg" alt="" width={40} height={40} />
            <span className="text-lg font-extrabold tracking-tight text-primary-deep">
              Carevia Admin
            </span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
