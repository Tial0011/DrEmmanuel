/* Single source of truth for site-wide content. Edit here, not in the HTML. */
export const config = {
  site: {
    name: "Dr. Emmanuel A. Owolabi",
    monogram: "EAO",
    tagline: "Physician · Health Innovator · Institution Builder",
    email: "abiodunowolabi2000@gmail.com",
    enquiryApi: "https://emmanuel-daily-posts.netlify.app/api/enquiry",
    year: new Date().getFullYear(),
  },

  // Section links use an `id` matching /sections/*.html; page links use `href`.
  nav: [
    { id: "about", label: "About" },
    { id: "work", label: "Work & Impact" },
    { id: "research", label: "Research" },
    { id: "speaking", label: "Speaking & Media" },
    { id: "insights", label: "Insights" },
    { id: "gallery", label: "Gallery", href: "gallery.html" },
  ],
  navCta: { label: "Collaborate", target: "contact" },

  socials: [
    { label: "LinkedIn", href: "https://www.linkedin.com/in/emmaco4real" },
    { label: "X", href: "https://x.com/_emmaco4real_" },
    { label: "Instagram", href: "https://www.instagram.com/_emmaco4real_/" },
  ],

  // Components and sections are fetched in this order.
  components: {
    navbar: "components/navbar.html",
    footer: "components/footer.html",
  },
  sections: [
    "sections/home.html",
    "sections/today.html",
    "sections/about.html",
    "sections/selected-works.html",
    "sections/publications.html",
    "sections/recognition.html",
    "sections/impact.html",
    "sections/memory-wall.html",
    "sections/current-focus.html",
    "sections/contact.html",
  ],
};
