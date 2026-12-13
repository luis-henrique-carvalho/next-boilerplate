import { BookOpenIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Typography } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { getAppConfig } from "@/lib/shared/app-config";

/**
 * Localized footer shared on the landing page with legal links.
 */
export async function LandingFooter() {
  const [tCommon, tLanding] = await Promise.all([
    getTranslations("Common"),
    getTranslations("Landing"),
  ]);

  const appName = getAppConfig().name;
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <BookOpenIcon className="size-4 text-primary" aria-hidden="true" />
          <span>{tCommon("brandName", { appName })}</span>
          <span className="font-normal text-muted-foreground">
            {tLanding("footer.tagline")}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <nav
            aria-label={tCommon("legal.navLabel")}
            className="flex items-center gap-4 text-sm text-muted-foreground"
          >
            <Link
              href="/terms"
              className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              {tCommon("legal.terms")}
            </Link>
            <Link
              href="/privacy"
              className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              {tCommon("legal.privacy")}
            </Link>
          </nav>
          <Typography variant="muted">
            {tLanding("footer.copyright", { year: currentYear, appName })}
          </Typography>
        </div>
      </div>
    </footer>
  );
}
