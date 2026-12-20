import { Link, useFetcher } from "@remix-run/react";
import { Bell, CheckCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "~/components/ui/dropdown-menu";
import { formatRelative } from "~/lib/utils/format";
import { cn } from "~/lib/utils/cn";

type Item = { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };
type Data = { items: Item[]; unread: number };

export function NotificationBell({ allHref }: { allHref: string }) {
  const fetcher = useFetcher<Data>();
  const mark = useFetcher();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetcher.load("/api/resources/notifications");
    const t = setInterval(() => { if (document.visibilityState === "visible") fetcher.load("/api/resources/notifications"); }, 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (mark.state === "idle" && mark.data) fetcher.load("/api/resources/notifications"); }, [mark.state, mark.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = fetcher.data;
  const unread = data?.unread ?? 0;
  return (
    <DropdownMenu open={open} onOpenChange={(o) => { setOpen(o); if (o) fetcher.load("/api/resources/notifications"); }}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifikasi${unread ? `, ${unread} belum dibaca` : ""}`}>
          <Bell />
          {unread > 0 && <span className="absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-gradient-brand px-1 text-[10px] font-bold leading-4 text-white">{unread > 9 ? "9+" : unread}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[22rem] max-w-[calc(100vw-1.5rem)] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">Notifikasi</p>
          {unread > 0 && (
            <mark.Form method="post" action="/api/resources/notifications">
              <input type="hidden" name="intent" value="read-all" />
              <button type="submit" className="inline-flex items-center gap-1 text-xs text-primary hover:underline"><CheckCheck className="size-3.5" /> Tandai semua dibaca</button>
            </mark.Form>
          )}
        </div>
        <ul className="max-h-80 divide-y divide-border overflow-y-auto">
          {!data && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Memuat…</li>}
          {data?.items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Belum ada notifikasi.</li>}
          {data?.items.map((n) => {
            const inner = (
              <div className={cn("flex gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50", !n.readAt && "bg-primary/5")}>
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} aria-hidden />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{n.title}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground/80">{formatRelative(n.createdAt)}</p>
                </div>
              </div>
            );
            const onClick = () => { if (!n.readAt) mark.submit({ intent: "read", id: n.id }, { method: "post", action: "/api/resources/notifications" }); setOpen(false); };
            return <li key={n.id}>{n.link ? <Link to={n.link} onClick={onClick}>{inner}</Link> : <button type="button" className="w-full" onClick={onClick}>{inner}</button>}</li>;
          })}
        </ul>
        <Link to={allHref} onClick={() => setOpen(false)} className="block border-t border-border px-4 py-2.5 text-center text-xs font-medium text-primary hover:bg-accent/50">Lihat semua</Link>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
