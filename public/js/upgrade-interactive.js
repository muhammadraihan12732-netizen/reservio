/**
 * [FILE BARU] upgrade-interactive.js — Reservio v5
 * Semua efek interaktif: scroll-reveal, ripple, back-to-top, scroll-progress,
 * keyboard shortcuts, search overlay, lightbox, lazy-image, counter animasi.
 *
 * Aturan:
 * - Tidak mengubah DOM atau fungsi yang sudah ada.
 * - Hanya menambah class / event listener.
 * - Menghormati prefers-reduced-motion.
 * - Semua listener pasif kecuali yang butuh preventDefault.
 */

(function () {
  "use strict";

  const prefersReduced =
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ─────────────────────────────────────────────
     1. Scroll Reveal (IntersectionObserver)
  ───────────────────────────────────────────── */
  function initScrollReveal() {
    if (prefersReduced) {
      document.querySelectorAll(".reveal").forEach(function (el) {
        el.classList.add("is-visible");
      });
      return;
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    document.querySelectorAll(".reveal").forEach(function (el) {
      io.observe(el);
    });
  }

  /* ─────────────────────────────────────────────
     2. Ripple Effect
  ───────────────────────────────────────────── */
  function createRipple(e) {
    var el = e.currentTarget;
    var rect = el.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height) * 1.6;
    var x = e.clientX - rect.left - size / 2;
    var y = e.clientY - rect.top - size / 2;
    var ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.cssText =
      "width:" + size + "px;height:" + size + "px;left:" + x + "px;top:" + y + "px;";
    el.appendChild(ripple);
    ripple.addEventListener("animationend", function () {
      ripple.remove();
    });
  }

  function initRipple() {
    document.querySelectorAll(".ripple-container").forEach(function (el) {
      el.addEventListener("mousedown", createRipple);
    });
  }

  /* ─────────────────────────────────────────────
     3. Back-to-top button
  ───────────────────────────────────────────── */
  function initBackToTop() {
    var btn = document.createElement("button");
    btn.className = "fab-back-top";
    btn.setAttribute("aria-label", "Kembali ke atas");
    btn.setAttribute("type", "button");
    btn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"' +
      ' fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"' +
      ' stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>';
    document.body.appendChild(btn);

    window.addEventListener(
      "scroll",
      debounce(function () {
        if (window.scrollY > 400) {
          btn.classList.add("is-visible");
        } else {
          btn.classList.remove("is-visible");
        }
      }, 80),
      { passive: true }
    );

    btn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
    });
  }

  /* ─────────────────────────────────────────────
     4. Scroll progress bar (vertikal kanan)
  ───────────────────────────────────────────── */
  function initScrollProgress() {
    var track = document.createElement("div");
    track.className = "scroll-progress-track";
    var fill = document.createElement("div");
    fill.className = "scroll-progress-fill";
    track.appendChild(fill);
    document.body.appendChild(track);

    window.addEventListener(
      "scroll",
      function () {
        var scrollTop = window.scrollY;
        var docHeight =
          document.documentElement.scrollHeight -
          document.documentElement.clientHeight;
        var pct = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
        fill.style.height = pct + "%";
      },
      { passive: true }
    );
  }

  /* ─────────────────────────────────────────────
     5. Keyboard shortcuts
  ───────────────────────────────────────────── */
  function initKeyboardShortcuts() {
    document.addEventListener("keydown", function (e) {
      // Tekan "/" → fokus ke search input
      if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(
          document.activeElement ? document.activeElement.tagName : ""
        )
      ) {
        e.preventDefault();
        var searchInput =
          document.querySelector('[name="q"]') ||
          document.querySelector('[type="search"]') ||
          document.querySelector('[placeholder*="Cari"]');
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      }

      // Tekan "Esc" → tutup overlay/modal/lightbox
      if (e.key === "Escape") {
        document
          .querySelectorAll(".search-overlay.is-open, .lightbox-overlay.is-open")
          .forEach(function (el) {
            el.classList.remove("is-open");
            document.body.style.overflow = "";
          });
      }
    });
  }

  /* ─────────────────────────────────────────────
     6. Lazy-load gambar
  ───────────────────────────────────────────── */
  function initLazyImages() {
    var imgIo = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          var wrapper = e.target;
          var img = wrapper.querySelector("img[data-src]");
          if (!img) {
            img = wrapper.querySelector("img");
            if (img) {
              wrapper.classList.add("is-loaded");
            }
            imgIo.unobserve(wrapper);
            return;
          }
          img.src = img.getAttribute("data-src") || "";
          img.removeAttribute("data-src");
          img.addEventListener("load", function () {
            wrapper.classList.add("is-loaded");
          });
          img.addEventListener("error", function () {
            wrapper.classList.add("is-loaded"); // hapus shimmer meski gagal
          });
          imgIo.unobserve(wrapper);
        });
      },
      { rootMargin: "200px" }
    );

    document.querySelectorAll(".img-lazy").forEach(function (el) {
      imgIo.observe(el);
    });
  }

  /* ─────────────────────────────────────────────
     7. Lightbox sederhana
  ───────────────────────────────────────────── */
  function initLightbox() {
    var overlay = document.createElement("div");
    overlay.className = "lightbox-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Tampilan gambar besar");
    overlay.innerHTML =
      '<button class="lightbox-close" aria-label="Tutup" style="position:absolute;top:1rem;right:1rem;' +
      'background:hsl(0 0% 0% / 0.5);color:#fff;border:none;border-radius:50%;width:40px;height:40px;' +
      'font-size:1.4rem;cursor:pointer;display:flex;align-items:center;justify-content:center;">✕</button>' +
      '<img class="lightbox-img" src="" alt="" />' +
      '<p class="lightbox-caption" style="position:absolute;bottom:1.5rem;left:50%;transform:translateX(-50%);' +
      'color:#fff;font-size:0.85rem;text-align:center;max-width:600px;padding:0 1rem;"></p>';
    document.body.appendChild(overlay);

    var lbImg = overlay.querySelector(".lightbox-img");
    var lbCaption = overlay.querySelector(".lightbox-caption");
    var lbClose = overlay.querySelector(".lightbox-close");

    function openLightbox(src, alt) {
      lbImg.src = src;
      lbImg.alt = alt || "";
      lbCaption.textContent = alt || "";
      overlay.classList.add("is-open");
      document.body.style.overflow = "hidden";
      lbClose.focus();
    }

    function closeLightbox() {
      overlay.classList.remove("is-open");
      document.body.style.overflow = "";
    }

    lbClose.addEventListener("click", closeLightbox);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeLightbox();
    });

    document.querySelectorAll("[data-lightbox]").forEach(function (el) {
      el.style.cursor = "zoom-in";
      el.addEventListener("click", function () {
        var src =
          el.getAttribute("data-lightbox") ||
          (el.tagName === "IMG" ? el.src : "");
        var alt =
          el.getAttribute("data-caption") ||
          el.getAttribute("alt") ||
          "";
        openLightbox(src, alt);
      });
    });

    // Navigasi keyboard di dalam lightbox
    overlay.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeLightbox();
    });
  }

  /* ─────────────────────────────────────────────
     8. Number count-up animasi
  ───────────────────────────────────────────── */
  function animateNumber(el, target, duration) {
    if (prefersReduced) {
      el.textContent = formatNum(el, target);
      return;
    }
    var start = 0;
    var startTime = null;

    function step(ts) {
      if (!startTime) startTime = ts;
      var progress = Math.min((ts - startTime) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      var current = Math.round(eased * target);
      el.textContent = formatNum(el, current);
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function formatNum(el, n) {
    if (el.getAttribute("data-format") === "rupiah") {
      return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0,
      }).format(n);
    }
    return new Intl.NumberFormat("id-ID").format(n);
  }

  function initCountUp() {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          var el = e.target;
          var target = Number(el.getAttribute("data-count-target") || el.textContent);
          if (!isNaN(target)) {
            var dur = Number(el.getAttribute("data-count-duration") || 1200);
            animateNumber(el, target, dur);
          }
          io.unobserve(el);
        });
      },
      { threshold: 0.5 }
    );
    document.querySelectorAll("[data-count-target]").forEach(function (el) {
      io.observe(el);
    });
  }

  /* ─────────────────────────────────────────────
     9. Accordion animasi
  ───────────────────────────────────────────── */
  function initAccordion() {
    document.querySelectorAll("[data-accordion-trigger]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var targetId = btn.getAttribute("data-accordion-trigger");
        var content = document.getElementById(targetId);
        if (!content) return;

        var isOpen = content.classList.contains("is-open");

        // Tutup semua dalam grup yang sama
        var group = btn.getAttribute("data-accordion-group");
        if (group) {
          document
            .querySelectorAll('[data-accordion-group="' + group + '"]')
            .forEach(function (sibling) {
              var sibId = sibling.getAttribute("data-accordion-trigger");
              var sibContent = sibId ? document.getElementById(sibId) : null;
              if (sibContent && sibContent !== content) {
                sibContent.classList.remove("is-open");
                sibling.setAttribute("aria-expanded", "false");
              }
            });
        }

        content.classList.toggle("is-open", !isOpen);
        btn.setAttribute("aria-expanded", String(!isOpen));
      });
    });
  }

  /* ─────────────────────────────────────────────
     10. Card tilt micro-interaction
  ───────────────────────────────────────────── */
  function initCardTilt() {
    if (prefersReduced) return;
    // Hanya aktif di desktop (pointer:fine)
    if (!window.matchMedia("(pointer:fine)").matches) return;

    document.querySelectorAll(".card-tilt").forEach(function (card) {
      card.addEventListener(
        "mousemove",
        function (e) {
          var rect = card.getBoundingClientRect();
          var x = (e.clientX - rect.left) / rect.width - 0.5;
          var y = (e.clientY - rect.top) / rect.height - 0.5;
          card.style.transform =
            "perspective(800px) rotateX(" +
            (-y * 6) +
            "deg) rotateY(" +
            (x * 6) +
            "deg) translateZ(6px)";
        },
        { passive: true }
      );
      card.addEventListener("mouseleave", function () {
        card.style.transform = "";
      });
    });
  }

  /* ─────────────────────────────────────────────
     11. Animated gradient text (data attr)
  ───────────────────────────────────────────── */
  function initGradientText() {
    document.querySelectorAll("[data-gradient-text]").forEach(function (el) {
      el.classList.add("text-gradient-animate");
    });
  }

  /* ─────────────────────────────────────────────
     12. Smooth hover pada nav links
  ───────────────────────────────────────────── */
  function initNavHover() {
    document.querySelectorAll("nav a:not([data-no-hover])").forEach(function (a) {
      if (!a.classList.contains("hover-underline")) {
        a.classList.add("hover-underline");
      }
    });
  }

  /* ─────────────────────────────────────────────
     Helpers
  ───────────────────────────────────────────── */
  function debounce(fn, ms) {
    var t;
    return function () {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  }

  /* ─────────────────────────────────────────────
     Init semua fitur saat DOM siap
  ───────────────────────────────────────────── */
  function init() {
    initScrollReveal();
    initRipple();
    initBackToTop();
    initScrollProgress();
    initKeyboardShortcuts();
    initLazyImages();
    initLightbox();
    initCountUp();
    initAccordion();
    initCardTilt();
    initGradientText();
    initNavHover();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Re-init saat Remix navigasi (soft navigation)
  if (typeof window.__remixContext !== "undefined" || typeof window.__remixRouteModules !== "undefined") {
    var observer = new MutationObserver(debounce(function () {
      initScrollReveal();
      initRipple();
      initLazyImages();
      initCountUp();
      initAccordion();
      initCardTilt();
    }, 300));
    observer.observe(document.body, { childList: true, subtree: false });
  }
})();
