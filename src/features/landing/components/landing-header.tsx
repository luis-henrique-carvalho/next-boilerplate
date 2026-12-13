import { BookOpenIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { ModeToggle } from "@/components/shared/mode-toggle";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getAppConfig } from "@/lib/shared/app-config";

/**
 * Sticky navigation bar shared on the localized landing page.
 */
export async function LandingHeader() {
  const tCommon = await getTranslations("Common");
  const appName = getAppConfig().name;

  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-1.5 px-3 py-3 sm:gap-2 sm:px-6">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 font-semibold tracking-tight text-foreground"
        >
          <BookOpenIcon className="size-5 text-primary" aria-hidden="true" />
          <span>{tCommon("brandName", { appName })}</span>
        </Link>

        <nav
          aria-label={tCommon("brandName", { appName })}
          className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex"
        >
          <a
            href="#features"
            className="transition-colors hover:text-foreground"
          >
            {tCommon("nav.features")}
          </a>
          <a
            href="#workflow"
            className="transition-colors hover:text-foreground"
          >
            {tCommon("nav.workflow")}
          </a>
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <LocaleSwitcher />
          <ModeToggle />
          <Button
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex"
            render={<Link href="/sign-in" />}
            nativeButton={false}
          >
            {tCommon("nav.signIn")}
          </Button>
          <Button
            size="sm"
            render={<Link href="/sign-up" />}
            nativeButton={false}
          >
            {tCommon("nav.signUp")}
          </Button>
        </div>
      </div>
    </header>
  );
}
