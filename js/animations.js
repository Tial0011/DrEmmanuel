/* Motion is intentionally restrained: the page reveals its story as visitors
   scroll, while CSS handles the actual transitions. */
export function initAnimations() {
  const revealTargets = [
    ".section-heading",
    ".about-path article",
    ".impact-case",
    ".work-moment",
    ".research-card",
    ".recognition-frame",
    ".speaking-grid article",
    ".speaker-engagement-card",
    ".insights-list article"
  ].flatMap((selector) => [...document.querySelectorAll(selector)]);

  revealTargets.forEach((element, index) => {
    element.classList.add("reveal");
    element.style.setProperty("--reveal-delay", `${Math.min(index % 4, 3) * 85}ms`);
  });

  const reveal = () => {
    document.documentElement.classList.add("is-ready");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      revealTargets.forEach((element) => element.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries, instance) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        instance.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -7%" });
    revealTargets.forEach((element) => observer.observe(element));
  };

  const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
  Promise.race([fonts, new Promise((r) => setTimeout(r, 1200))]).then(() => requestAnimationFrame(reveal));
}
