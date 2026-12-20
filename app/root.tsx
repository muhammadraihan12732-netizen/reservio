import type { LinksFunction, LoaderFunctionArgs, MetaFunction } from "@remix-run/node";
import { json } from "@remix-run/node";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useRouteError } from "@remix-run/react";
import { Link } from "@remix-run/react";
import { Toaster } from "sonner";
import { Home, RefreshCw } from "lucide-react";
import stylesheet from "~/styles/app.css?url";
import { getTheme } from "~/lib/theme.server";
import { getPublicPlatformSettings } from "~/modules/admin/admin.server";
import { getUser } from "~/lib/auth.server";
import { readFlash } from "~/lib/flash.server";
import { FlashToaster } from "~/components/shared/flash-toaster";
import { Logo } from "~/components/shared/logo";
import { buttonVariants } from "~/components/ui/button";
import { ThemeProvider } from "~/hooks/use-theme";
import { cn } from "~/lib/utils/cn";

export const links: LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
  { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" },
  { rel: "stylesheet", href: stylesheet },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  // upgrade v5: script interaktif
  { rel: "preload", href: "/js/upgrade-interactive.js", as: "script" },
];

export const meta: MetaFunction = () => [
  { title: "Reservio — Smart Booking & Reservation Platform" },
  { name: "description", content: "Platform reservasi pintar untuk salon, klinik, studio, restoran, dan bisnis layanan lainnya." },
  { name: "theme-color", content: "#0c0716" },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const [theme, platform, user, flashData] = await Promise.all([
    getTheme(request),
    getPublicPlatformSettings().catch(() => null),
    getUser(request).catch(() => null),
    readFlash(request),
  ]);
  const url = new URL(request.url);
  // Mode pemeliharaan: hanya Super Admin & halaman auth/health yang tetap bisa diakses.
  if (platform?.maintenanceMode && !(user?.globalRole === "SUPER_ADMIN") && !/^\/(login|logout|api)/.test(url.pathname)) {
    throw new Response(platform.maintenanceMessage || "Sedang dalam pemeliharaan.", { status: 503, statusText: "Maintenance" });
  }
  const headers = new Headers();
  if (flashData.clearCookie) headers.append("Set-Cookie", flashData.clearCookie);
  return json({ theme, appName: platform?.appName ?? "Reservio", flash: flashData.flash }, { headers });
}

export default function App() {
  const { theme, flash } = useLoaderData<typeof loader>();
  return (
    <html lang="id" className={cn(theme === "light" && "light")} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <ThemeProvider initial={theme}>
          <Outlet />
          <Toaster position="top-right" theme={theme} richColors closeButton toastOptions={{ classNames: { toast: "!rounded-xl !border-border" } }} />
          <FlashToaster flash={flash} />
        </ThemeProvider>
        <ScrollRestoration />
        <Scripts />
        {/* upgrade v5: script interaktif dimuat setelah hydration */}
        <script src="/js/upgrade-interactive.js" defer></script>
      </body>
    </html>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const text = isRouteErrorResponse(error) ? (typeof error.data === "string" && error.data ? error.data : error.statusText) : "Terjadi kesalahan tak terduga.";
  const title = status === 404 ? "Halaman tidak ditemukan" : status === 403 ? "Akses ditolak" : status === 401 ? "Perlu masuk" : status === 503 ? "Sedang pemeliharaan" : "Ups, ada masalah";
  if (!isRouteErrorResponse(error)) console.error(error);

  return (
    <html lang="id" className="">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${status} — Reservio`}</title>
        <Meta />
        <Links />
      </head>
      <body>
        <main className="bg-aurora flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center">
          <Logo />
          <div className="text-gradient text-7xl font-extrabold">{status}</div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold">{title}</h1>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">{text}</p>
          </div>
          <div className="flex gap-3">
            <Link to="/" className={buttonVariants({ variant: "default" })}>
              <Home className="size-4" /> Ke beranda
            </Link>
            <a href="" className={buttonVariants({ variant: "outline" })}>
              <RefreshCw className="size-4" /> Muat ulang
            </a>
          </div>
        </main>
        <Scripts />
      </body>
    </html>
  );
}
