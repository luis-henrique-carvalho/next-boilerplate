import type { ReactNode } from "react";
import { BookOpenIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { Separator } from "@/components/ui/separator";
import { Link } from "@/i18n/navigation";
import { getAppConfig } from "@/lib/shared/app-config";

interface AuthShellProps {
  children: ReactNode;
}

/**
 * Centered Shadcn login-03/signup-03 shell with brand link and language switcher.
 */
export async function AuthShell({ children }: AuthShellProps) {
  const tCommon = await getTranslations("Common");

  return (
    <div className="flex min-h-svh flex-col bg-muted text-foreground">
      <header className="w-full px-4 py-4 sm:px-6 md:px-10">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-lg px-1.5 font-semibold tracking-tight text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <BookOpenIcon className="size-4" aria-hidden="true" />
            </span>
            <span>
              {tCommon("brandName", { appName: getAppConfig().name })}
            </span>
          </Link>
          <LocaleSwitcher />
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 pt-2 pb-10 sm:px-6 md:px-10">
        <div className="flex w-full max-w-sm flex-col gap-6">{children}</div>
      </main>

      <footer className="w-full px-4 pb-6 sm:px-6 md:px-10">
        <nav
          aria-label={tCommon("legal.navLabel")}
          className="mx-auto flex w-full max-w-5xl items-center justify-center gap-4 text-xs text-muted-foreground"
        >
          <Link
            href="/terms"
            className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {tCommon("legal.terms")}
          </Link>
          <Separator orientation="vertical" className="h-3" />
          <Link
            href="/privacy"
            className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {tCommon("legal.privacy")}
          </Link>
        </nav>
      </footer>
    </div>
  );
}
