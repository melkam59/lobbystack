"use client";

import { useBranding } from "@/components/branding-provider";
import { brandLogoDarkSrc, brandLogoSrc } from "@/lib/branding-snapshot";
import { cn } from "@/lib/utils";

/** A logo beside a name, centered. Without a logo of its own, the built-in name shows the built-in mark and any other name, or any partner, stands alone. */
export function BrandLockup({ appName, logoUrl, partner = false, className }: { appName: string; logoUrl: string | null; partner?: boolean; className?: string | undefined }) {
  const logo = brandLogoSrc({ appName, logoUrl, partner });
  return (
    <div aria-label={appName} className={cn("flex w-full items-center justify-center gap-2.5", className)}>
      {logo ? <img alt="" aria-hidden="true" className={cn("h-6 w-auto max-w-24 select-none object-contain", logoUrl ? null : "dark:hidden")} draggable={false} src={logo} /> : null}
      {logo && !logoUrl ? <img alt="" aria-hidden="true" className="hidden h-6 w-auto max-w-24 select-none object-contain dark:block" draggable={false} src={brandLogoDarkSrc()} /> : null}
      <span className="font-heading text-xl font-semibold leading-none text-foreground">{appName}</span>
    </div>
  );
}

/** The deployment's logo and name, as sign-in and onboarding pages show them above their title. */
export function BrandMark({ className }: { className?: string }) {
  const { appName, logoUrl, partner, ready } = useBranding();
  // Hold the space until a prerendered page knows the name, so it never flashes another one.
  if (!ready) return <div aria-hidden="true" className={cn("h-6 w-full", className)} />;
  return <BrandLockup appName={appName} className={className} logoUrl={logoUrl} partner={partner !== null} />;
}

/** The marketing header's logo and name. */
export function BrandWordmark() {
  const { appName, logoUrl, ready } = useBranding();
  if (!ready) return <span aria-hidden="true" className="block h-7 w-[155px]" />;
  return (
    <span aria-label={appName} className="flex items-center gap-2">
      {logoUrl ? <img alt="" aria-hidden="true" className="h-7 w-auto max-w-28 object-contain" decoding="async" src={logoUrl} /> : null}
      <span className="font-heading text-lg font-semibold leading-none text-foreground">{appName}</span>
    </span>
  );
}
