/* Oikonomia · Telegram review · interaction layer
   Tabs, device theme, reading progress and TOC. No dependencies. */
(() => {
  // ── Mock tabs ───────────────────────────────────────────────────────────
  document.querySelectorAll(".mock-stage").forEach((stage) => {
    const tabs = Array.from(stage.querySelectorAll(":scope > .mock-toolbar .mock-tab"));
    const panels = Array.from(stage.querySelectorAll(":scope > .mock-panel"));
    if (!tabs.length) return;

    const activate = (tab) => {
      const target = tab.dataset.panel;
      tabs.forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      panels.forEach((p) => p.classList.toggle("active", p.id === target));
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => activate(tab));
      tab.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const next =
          event.key === "ArrowRight"
            ? tabs[(index + 1) % tabs.length]
            : tabs[(index - 1 + tabs.length) % tabs.length];
        next.focus();
        activate(next);
      });
    });
  });

  // ── Device theme (light / dark) ─────────────────────────────────────────
  document.querySelectorAll(".mock-stage").forEach((stage) => {
    const buttons = Array.from(stage.querySelectorAll("[data-mock-theme]"));
    if (!buttons.length) return;

    const phones = Array.from(stage.querySelectorAll(".tg-phone, .app-phone"));
    const apply = (theme) => {
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mockTheme === theme)));
      phones.forEach((phone) => phone.classList.toggle("dark", theme === "dark"));
    };

    buttons.forEach((button) => {
      button.addEventListener("click", () => apply(button.dataset.mockTheme));
    });

    // Respect the OS preference on first paint, but keep the explicit
    // buttons in control after that.
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      apply("dark");
    }
  });

  // ── TOC scroll spy ──────────────────────────────────────────────────────
  const links = Array.from(document.querySelectorAll(".toc-nav a"));
  const sections = links
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        links.forEach((link) =>
          link.classList.toggle("active", link.getAttribute("href") === `#${visible.target.id}`)
        );
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: [0, 0.2, 0.6] }
    );
    sections.forEach((section) => observer.observe(section));
  }

  // ── Reading progress ────────────────────────────────────────────────────
  const bar = document.getElementById("read-progress");
  const updateProgress = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const value = max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0;
    if (bar) bar.style.width = `${value}%`;
  };
  window.addEventListener("scroll", updateProgress, { passive: true });
  updateProgress();

})();
