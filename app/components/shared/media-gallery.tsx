/**
 * [FILE BARU] MediaGallery — galeri foto interaktif dengan lightbox,
 * lazy-load, swipe/keyboard navigation, dan caption overlay.
 */
import { useState, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import { cn } from "~/lib/utils/cn";

export type MediaItem = {
  src: string;
  thumb?: string;
  alt?: string;
  caption?: string;
};

export function MediaGallery({
  items,
  columns = 3,
  className,
}: {
  items: MediaItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const colClass =
    columns === 2
      ? "grid-cols-2"
      : columns === 4
        ? "grid-cols-2 sm:grid-cols-4"
        : "grid-cols-2 sm:grid-cols-3";

  const open = (i: number) => setLightboxIdx(i);
  const close = useCallback(() => setLightboxIdx(null), []);
  const prev = useCallback(
    () => setLightboxIdx((i) => (i !== null ? (i - 1 + items.length) % items.length : null)),
    [items.length],
  );
  const next = useCallback(
    () => setLightboxIdx((i) => (i !== null ? (i + 1) % items.length : null)),
    [items.length],
  );

  useEffect(() => {
    if (lightboxIdx === null) return;
    document.body.style.overflow = "hidden";
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = "";
    };
  }, [lightboxIdx, close, prev, next]);

  return (
    <>
      {/* Grid galeri */}
      <div className={cn("grid gap-2", colClass, className)}>
        {items.map((item, i) => (
          <button
            key={i}
            type="button"
            onClick={() => open(i)}
            className="group img-lazy relative aspect-square overflow-hidden rounded-xl border border-border transition-all hover:border-primary/50 hover:shadow-[var(--shadow-glow)]"
            aria-label={`Lihat gambar: ${item.alt ?? i + 1}`}
          >
            <img
              src={item.thumb ?? item.src}
              alt={item.alt ?? ""}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
              loading="lazy"
            />
            {/* Overlay */}
            <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-all group-hover:bg-black/30">
              <ZoomIn className="size-6 text-white opacity-0 drop-shadow-lg transition-opacity group-hover:opacity-100" />
            </div>
            {item.caption && (
              <div className="absolute inset-x-0 bottom-0 translate-y-full bg-black/60 px-2 py-1.5 text-xs text-white transition-transform group-hover:translate-y-0">
                {item.caption}
              </div>
            )}
          </button>
        ))}
      </div>

      {/* Lightbox */}
      {lightboxIdx !== null && (
        <div
          className="lightbox-overlay is-open"
          onClick={(e) => { if (e.target === e.currentTarget) close(); }}
          role="dialog"
          aria-modal
          aria-label="Tampilan gambar besar"
        >
          {/* Tombol tutup */}
          <button
            type="button"
            onClick={close}
            aria-label="Tutup"
            className="absolute right-4 top-4 z-10 flex size-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-all hover:bg-black/70"
          >
            <X className="size-5" />
          </button>

          {/* Navigasi prev/next */}
          {items.length > 1 && (
            <>
              <button
                type="button"
                onClick={prev}
                aria-label="Gambar sebelumnya"
                className="absolute left-4 top-1/2 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-all hover:bg-black/70"
              >
                <ChevronLeft className="size-5" />
              </button>
              <button
                type="button"
                onClick={next}
                aria-label="Gambar berikutnya"
                className="absolute right-16 top-1/2 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-all hover:bg-black/70"
              >
                <ChevronRight className="size-5" />
              </button>
            </>
          )}

          {/* Gambar utama */}
          <div className="flex flex-col items-center gap-3 px-4">
            <img
              key={lightboxIdx}
              src={items[lightboxIdx]?.src ?? ""}
              alt={items[lightboxIdx]?.alt ?? ""}
              className="lightbox-img max-h-[80vh] max-w-[90vw] object-contain"
            />
            {items[lightboxIdx]?.caption && (
              <p className="text-center text-sm text-white/80">
                {items[lightboxIdx]?.caption}
              </p>
            )}
            {/* Indikator posisi */}
            {items.length > 1 && (
              <div className="flex gap-1.5">
                {items.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setLightboxIdx(i)}
                    aria-label={`Gambar ${i + 1}`}
                    className={cn(
                      "size-1.5 rounded-full transition-all",
                      i === lightboxIdx ? "w-4 bg-white" : "bg-white/40 hover:bg-white/70",
                    )}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Gambar tunggal dengan lazy-load dan lightbox opsional. */
export function LazyImage({
  src,
  alt = "",
  caption,
  className,
  aspectRatio = "auto",
  enableLightbox = false,
}: {
  src: string;
  alt?: string;
  caption?: string;
  className?: string;
  aspectRatio?: "auto" | "square" | "video" | "portrait";
  enableLightbox?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [lbOpen, setLbOpen] = useState(false);

  const aspectClass =
    aspectRatio === "square"
      ? "aspect-square"
      : aspectRatio === "video"
        ? "aspect-video"
        : aspectRatio === "portrait"
          ? "aspect-[3/4]"
          : "";

  return (
    <>
      <figure
        className={cn(
          "img-lazy overflow-hidden rounded-xl",
          loaded && "is-loaded",
          enableLightbox && "cursor-zoom-in",
          aspectClass,
          className,
        )}
        onClick={enableLightbox ? () => setLbOpen(true) : undefined}
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          className="h-full w-full object-cover"
        />
        {caption && (
          <figcaption className="mt-1 px-1 text-xs text-muted-foreground">
            {caption}
          </figcaption>
        )}
      </figure>

      {enableLightbox && lbOpen && (
        <div
          className="lightbox-overlay is-open"
          onClick={() => setLbOpen(false)}
          role="dialog"
          aria-modal
          aria-label={alt || "Tampilan gambar besar"}
        >
          <button
            type="button"
            onClick={() => setLbOpen(false)}
            className="absolute right-4 top-4 flex size-10 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70"
            aria-label="Tutup"
          >
            <X className="size-5" />
          </button>
          <img src={src} alt={alt} className="lightbox-img" />
          {caption && (
            <p className="absolute bottom-6 left-1/2 -translate-x-1/2 text-sm text-white/80">
              {caption}
            </p>
          )}
        </div>
      )}
    </>
  );
}
