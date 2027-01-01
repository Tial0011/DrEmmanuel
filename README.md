# Dr. Emmanuel A. Owolabi: Portfolio (Stage 1 of 5)

Plain HTML, CSS and vanilla JavaScript. No framework or runtime build step.

## Run it locally

The homepage is generated as static HTML so crawlers and visitors can read its content without JavaScript. Run the generator after editing the homepage template, components or sections:

```bash
node scripts/build-homepage.mjs
```

The generated `index.html` is committed and served directly. JavaScript progressively adds the interactive navigation, animation and gallery features. To preview locally, serve the project over HTTP:

```bash
cd dr-emmanuel-owolabi-portfolio
python3 -m http.server 8000
# open http://localhost:8000
```

(Any static server works: `npx serve`, VS Code Live Server, and so on.)

## Deploy

Upload the folder as is to Netlify, GitHub Pages or any static host; publish directory is the project root. Regenerate `index.html` and commit it whenever you change its template or included fragments.

## Architecture

| Folder | Purpose |
|---|---|
| `components/` | Reusable fragments (navbar, footer) |
| `sections/` | One file per homepage section, included in order in the generated `<main>` |
| `index.template.html` | Homepage template and list of fragments to include |
| `index.html` | Generated, crawler-readable homepage served by static hosts |
| `scripts/build-homepage.mjs` | Builds `index.html` from the template and its fragments |
| `css/main.css` | The whole site's styles; colour and type tokens are at the top |
| `css/insights.css` | Extra styles for the Insights archive only |
| `assets/fonts/` | Archivo (headings) and Instrument Sans (text), self-hosted |
| `js/config.js` | Single source of truth: name, email, nav links, socials, section order |
| `js/component-loader.js` | Fetches fragments only as a fallback when a page has not been pre-rendered |

**Why generated HTML:** section files remain easy to edit independently, while the generated homepage contains their full markup in the initial response. This lets crawlers read the page without rendering JavaScript.

## Adding or editing

- **Nav links:** edit `js/config.js` (`nav`). A nav item's `id` must match the section's `id`.
- **Homepage section order:** edit the `include:sections/...` entries in `index.template.html`, then run `node scripts/build-homepage.mjs`.
- **Homepage section content:** edit its file in `sections/`, then run `node scripts/build-homepage.mjs`.
- **Colours and type:** edit the tokens at the top of `css/main.css`. When the CSS changes, raise the `?v=` number in `index.template.html`, `gallery.html` and `scripts/insights/index.template.html`, then rebuild.
- **Email and socials:** `js/config.js`, plus the three social links in `components/footer.html` (currently generic placeholders).
- **Portrait:** the hero uses `assets/images/portrait-cutout.webp`, a background-free version of `assets/images/portrait.jpg`. A higher-resolution original (about 1400px wide) would look sharper on large screens.

## Motion

One entrance in the hero, then small reveals on scroll. Everything respects `prefers-reduced-motion`.
