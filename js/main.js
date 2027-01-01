import { config } from "./config.js";
import { loadComponents, loadSections, showLoadError } from "./component-loader.js";
import { initNavigation } from "./navigation.js";
import { initAnimations } from "./animations.js";
import { initMemoryWall } from "./memory-wall.js";
import { bindConfig, $ } from "./utils.js";

function initHeroSlideshow() {
  const slideshow = document.querySelector("[data-hero-slideshow]");
  if (!slideshow || window.matchMedia("(min-width: 761px)").matches) return;

  const slides = [...slideshow.querySelectorAll(".portrait__slide")];
  const controls = [...document.querySelectorAll(".portrait__mobile-controls button")];
  if (!slides.length || !controls.length) return;

  let activeIndex = 0;
  let intervalId;

  const showSlide = (index) => {
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach((slide, slideIndex) => {
      slide.classList.toggle("is-active", slideIndex === activeIndex);
      slide.setAttribute("aria-hidden", slideIndex === activeIndex ? "false" : "true");
    });
    controls.forEach((control, controlIndex) => {
      const active = controlIndex === activeIndex;
      control.classList.toggle("is-active", active);
      control.setAttribute("aria-pressed", active ? "true" : "false");
    });
  };

  const stop = () => {
    if (intervalId) window.clearInterval(intervalId);
  };

  const start = () => {
    stop();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      intervalId = window.setInterval(() => showSlide(activeIndex + 1), 3000);
    }
  };

  controls.forEach((control, index) => {
    control.addEventListener("click", () => {
      showSlide(index);
      start();
    });
  });

  slideshow.addEventListener("pointerenter", stop);
  slideshow.addEventListener("pointerleave", start);
  slideshow.addEventListener("touchstart", stop, { passive: true });
  slideshow.addEventListener("touchend", start, { passive: true });

  showSlide(0);
  start();
}

/* Both enquiry forms send through the same service as the daily emails, and reach Emmanuel's inbox. */
function initEnquiryForm(formSelector, statusSelector, kind) {
  const form = $(formSelector);
  if (!form) return;

  const status = $(statusSelector);
  const button = form.querySelector("[type=submit]");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.textContent = "";

    if (!form.checkValidity()) {
      status.textContent = "Please complete the required fields.";
      form.reportValidity();
      return;
    }

    const data = Object.fromEntries(new FormData(form));
    button.disabled = true;
    status.textContent = "Sending…";
    try {
      const res = await fetch(config.site.enquiryApi, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, kind }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(res.status === 400 ? result.error : "");
      form.reset();
      status.textContent = `Thank you. Your enquiry has been sent, and the reply will come to ${data.email}.`;
    } catch (err) {
      const reason = err instanceof TypeError ? "" : err.message;
      status.textContent = reason || `Your enquiry could not be sent just now. Please try again, or write to ${config.site.email}.`;
    }
    button.disabled = false;
  });
}

async function boot() {
  try {
    const main = $("#main-content");
    if (!main.children.length) await loadSections(config.sections, main);
    await loadComponents();
    bindConfig();
    initNavigation();
    initAnimations();
    initHeroSlideshow();
    initMemoryWall();
    initEnquiryForm("#collaboration-form", "#form-status", "contact");
    initEnquiryForm("#speaking-enquiry-form", "#speaking-form-status", "speaking");

    // Portrait fallback if the real photo is missing
    const img = $("[data-portrait]");
    if (img) img.addEventListener("error", () => { img.src = "assets/images/portrait-placeholder.svg"; }, { once: true });
  } catch (err) {
    document.documentElement.classList.add("no-js");
    showLoadError(err);
  }
}

boot();
