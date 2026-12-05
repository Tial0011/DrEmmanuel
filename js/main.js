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

function initContactForm() {
  const form = $("#collaboration-form");
  if (!form) return;

  const status = $("#form-status");
  document.querySelectorAll("[data-contact-type]").forEach((button) => {
    button.addEventListener("click", () => {
      const select = $("#contact-type");
      if (!select) return;
      select.value = button.dataset.contactType;
      document.querySelectorAll("[data-contact-type]").forEach((item) => item.classList.toggle("is-active", item === button));
      $("#contact-name")?.focus();
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    status.textContent = "";

    if (!form.checkValidity()) {
      status.textContent = "Please complete the required fields.";
      form.reportValidity();
      return;
    }

    const data = new FormData(form);
    if (String(data.get("company") || "").trim()) return;

    const subject = `Website enquiry: ${data.get("type")}`;
    const body = [
      `Name: ${data.get("name")}`,
      `Email: ${data.get("email")}`,
      `Organisation: ${data.get("organisation") || "Not provided"}`,
      `Enquiry type: ${data.get("type")}`,
      `Optional timeframe: ${data.get("timeframe") || "Not provided"}`,
      "",
      "Message:",
      String(data.get("message")),
    ].join("\n");

    status.textContent = "Your enquiry is ready. Opening your email application for final review.";
    window.location.href = `mailto:${config.site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });
}

function initSpeakingForm() {
  const form = $("#speaking-enquiry-form");
  if (!form) return;

  const status = $("#speaking-form-status");
  document.querySelectorAll("[data-speaking-topic]").forEach((button) => {
    button.addEventListener("click", () => {
      const topic = button.dataset.speakingTopic;
      const topicSelect = $("#speaker-topic");
      const formatSelect = $("#speaker-format");
      const message = $("#speaker-message");

      if (topicSelect) topicSelect.value = topic;
      if (formatSelect) formatSelect.value = "Talk or keynote";
      if (message && !message.value.trim()) {
        message.value = `I would like to invite Dr. Owolabi to speak on ${topic}. Please share availability and event requirements.`;
      }

      $("#speaking-enquiry-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => $("#speaker-name")?.focus({ preventScroll: true }), 450);
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    status.textContent = "";

    if (!form.checkValidity()) {
      status.textContent = "Please complete the required fields.";
      form.reportValidity();
      return;
    }

    const data = new FormData(form);
    if (String(data.get("company") || "").trim()) return;

    const subject = `Speaking and media enquiry: ${data.get("format")}`;
    const body = [
      `Name: ${data.get("name")}`,
      `Email: ${data.get("email")}`,
      `Organisation or outlet: ${data.get("organisation") || "Not provided"}`,
      `Event or programme: ${data.get("event") || "Not provided"}`,
      `Format: ${data.get("format")}`,
      `Topic: ${data.get("topic")}`,
      `Proposed date or timeframe: ${data.get("date") || "Not provided"}`,
      "",
      "Request:",
      String(data.get("message")),
    ].join("\n");

    status.textContent = "Opening your email application to review this enquiry.";
    window.location.href = `mailto:${config.site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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
    initContactForm();
    initSpeakingForm();

    // Portrait fallback if the real photo is missing
    const img = $("[data-portrait]");
    if (img) img.addEventListener("error", () => { img.src = "assets/images/portrait-placeholder.svg"; }, { once: true });
  } catch (err) {
    document.documentElement.classList.add("no-js");
    showLoadError(err);
  }
}

boot();
