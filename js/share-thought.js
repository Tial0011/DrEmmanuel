/* Turns a Thought for the Day into a picture to share. The site link and handle are
   drawn only on the picture, never on the page. Used by insights/index.html. */
"use strict";
(() => {
  const SITE = "dremmanuelowolabi.com";
  const HANDLE = "@_emmaco4real_";
  /* Full-screen story size, drawn at twice the size so it stays sharp. Everything that
     matters sits between SAFE_TOP and SAFE_BOTTOM, clear of the buttons that story apps
     lay over the picture and inside the 4:5 crop that feeds use. */
  const W = 1080, H = 1920, SCALE = 2, MARGIN = 104, SAFE_TOP = 300, SAFE_BOTTOM = 1620;
  const SERIF = 'Fraunces, Georgia, "Times New Roman", serif';
  const SANS = 'Inter, "Helvetica Neue", Arial, sans-serif';

  /* Keep a closing reference ("— Proverbs 16:3 (KJV).") on one line, and never leave
     the last word of a paragraph alone. */
  const tidy = (s) => s.trim()
    .replace(/[—–] [^—–\n]{1,26}$/, (reference) => reference.replace(/ /g, "\u00a0"))
    .replace(/[ \t]+(\S{1,12})$/, "\u00a0$1");

  function wrap(ctx, text, width) {
    const lines = [];
    for (const part of text.split("\n")) {
      let line = "";
      for (const word of part.split(/[ \t]+/)) {
        const next = line ? line + " " + word : word;
        if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; }
        else line = next;
      }
      lines.push(line);
    }
    return lines;
  }

  function layout(ctx, post, size) {
    const width = W - MARGIN * 2, rows = [];
    const titleSize = Math.round(size * 1.4);
    let y = 0;
    const add = (text, font, color, step) => {
      ctx.font = font;
      for (const line of wrap(ctx, tidy(text), width)) { rows.push({ line, font, color, y: y + step * 0.72 }); y += step; }
    };
    add(post.title, `500 ${titleSize}px ${SERIF}`, "#ffffff", titleSize * 1.14);
    y += size * 0.85;
    post.body.forEach((paragraph, i) => {
      if (i) y += size * 0.6;
      add(paragraph, `400 ${size}px ${SERIF}`, "#edf2ea", size * 1.52);
    });
    return { rows, height: y };
  }

  async function draw(post) {
    /* Canvas text does not wait for web fonts, so load them first, but never hang on them. */
    const words = [post.title, ...post.body, "“"].join(" ");
    await Promise.race([
      Promise.all([`400 50px Fraunces`, `500 70px Fraunces`, `600 32px Inter`].map((f) => document.fonts.load(f, words + SITE + HANDLE))).catch(() => {}),
      new Promise((done) => setTimeout(done, 4000)),
    ]);
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE; canvas.height = H * SCALE;
    const ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);

    const background = ctx.createLinearGradient(0, 0, W, H);
    background.addColorStop(0, "#030f1f"); background.addColorStop(1, "#0b2742");
    ctx.fillStyle = background; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ffc20e"; ctx.fillRect(0, 0, W, 12);

    const markHeight = 150, footer = 110, room = SAFE_BOTTOM - SAFE_TOP - markHeight - footer;
    let size = 58, block = layout(ctx, post, size);
    while (block.height > room && size > 22) block = layout(ctx, post, --size);
    const top = SAFE_TOP + Math.max(0, (room - block.height) / 2);

    ctx.fillStyle = "#ffc20e"; ctx.font = `400 210px ${SERIF}`;
    ctx.fillText("“", MARGIN, top + 150);
    for (const row of block.rows) {
      ctx.fillStyle = row.color; ctx.font = row.font;
      ctx.fillText(row.line, MARGIN, top + markHeight + row.y);
    }

    ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.fillRect(MARGIN, SAFE_BOTTOM - 62, W - MARGIN * 2, 2);
    ctx.font = `600 32px ${SANS}`;
    ctx.fillStyle = "#ffc20e"; ctx.fillText(SITE, MARGIN, SAFE_BOTTOM);
    ctx.fillStyle = "#c3d0dd"; ctx.textAlign = "right"; ctx.fillText(HANDLE, W - MARGIN, SAFE_BOTTOM);

    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.95));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("The picture could not be made");
    return new File([blob], `dr-emmanuel-owolabi-${post.id}.jpg`, { type: "image/jpeg" });
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* older browsers */ }
    const area = document.createElement("textarea");
    area.value = text; area.readOnly = true; area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area); area.select();
    let done = false;
    try { done = document.execCommand("copy"); } catch { /* reported below */ }
    area.remove();
    return done;
  }

  /* Returns the Share and Copy text buttons for one thought. */
  window.thoughtShare = (post) => {
    const box = document.createElement("div"), share = document.createElement("button"), copyText = document.createElement("button"), status = document.createElement("p");
    box.className = "thought-share";
    share.type = copyText.type = "button";
    share.className = "btn btn--primary"; share.textContent = "Share";
    copyText.className = "btn thought-share__copy"; copyText.textContent = "Copy text";
    status.className = "thought-share__status"; status.setAttribute("role", "status");
    box.append(share, copyText, status);

    /* Phones only open their share menu straight after a tap, so the picture is made in advance. */
    let picture = null, preview = null;
    const prepare = () => (picture ||= draw(post).catch((error) => { picture = null; throw error; }));
    prepare().catch(() => {});

    /* Computers, and apps whose built-in browser cannot share, get the picture itself. */
    function hand(file) {
      if (!preview) {
        preview = document.createElement("img");
        preview.className = "thought-share__preview";
        preview.alt = `Picture of the thought “${post.title}”`;
        preview.src = URL.createObjectURL(file);
        box.append(preview);
      }
      const link = document.createElement("a");
      link.href = preview.src; link.download = file.name;
      document.body.append(link); link.click(); link.remove();
      status.textContent = matchMedia("(pointer: coarse)").matches
        ? "Here is your picture. Press and hold it to save or share."
        : "Picture saved to your downloads, ready to post anywhere.";
    }

    share.addEventListener("click", async () => {
      share.disabled = true; status.textContent = "";
      try {
        const file = await prepare();
        /* Picture only: added text makes some apps drop the picture. */
        const data = { files: [file] };
        if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare(data)) {
          try { await navigator.share(data); }
          catch (error) {
            if (error.name === "NotAllowedError") status.textContent = "Your picture is ready. Tap Share again.";
            else if (error.name !== "AbortError") hand(file);
          }
        } else hand(file);
      } catch { status.textContent = "The picture could not be made. Please try again."; }
      finally { share.disabled = false; }
    });

    copyText.addEventListener("click", async () => {
      const link = `https://${SITE}/insights/#post/${encodeURIComponent(post.id)}`;
      const done = await copy([post.title, ...post.body, `Dr. Emmanuel A. Owolabi\n${link}`].join("\n\n"));
      status.textContent = done ? "Text copied." : "The text could not be copied. Press and hold it to copy.";
    });
    return box;
  };
})();
