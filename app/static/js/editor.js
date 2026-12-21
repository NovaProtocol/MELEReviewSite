/* A Markdown editor with a rich-text view of the same text.

   The stored value is always Markdown. Switching to rich text sends the source to
   the server and shows the HTML the reader will see, so there is one parser and
   no chance of the editor and the page disagreeing. Switching back serialises the
   DOM into Markdown in the browser, because the DOM is already parsed there.

   Media is uploaded, not linked: the insert is `![](/media/<uid>)`, a path on this
   site. A stored question therefore survives a change of domain.
*/
(function () {
"use strict";

const { api, apiJson, escapeHtml } = window.MELE_API;

const TOOLS = [
  { id: "bold", label: "B", title: "Bold", md: ["**", "**"], rich: () => document.execCommand("bold") },
  { id: "italic", label: "I", title: "Italic", md: ["*", "*"], rich: () => document.execCommand("italic") },
  { id: "strike", label: "S", title: "Strikethrough", md: ["~~", "~~"], rich: () => document.execCommand("strikeThrough") },
  { id: "sup", label: "X\u00b2", title: "Superscript", md: ["^", "^"], rich: () => document.execCommand("superscript") },
  { id: "heading", label: "H", title: "Heading", md: ["## ", ""], rich: () => document.execCommand("formatBlock", false, "h2") },
  { id: "quote", label: "\u201c", title: "Quote", md: ["> ", ""], rich: () => document.execCommand("formatBlock", false, "blockquote") },
  { id: "code", label: "</>", title: "Code block", md: ["```\n", "\n```"], rich: () => document.execCommand("formatBlock", false, "pre") },
  { id: "list", label: "\u2022", title: "Bulleted list", md: ["- ", ""], rich: () => document.execCommand("insertUnorderedList") },
  { id: "number", label: "1.", title: "Numbered list", md: ["1. ", ""], rich: () => document.execCommand("insertOrderedList") },
  { id: "spoiler", label: "Spoiler", title: "Spoiler", md: [">!", "!<"], rich: "spoiler" },
  { id: "link", label: "\u2197", title: "Link", md: null, rich: "link" },
  { id: "table", label: "\u25a6", title: "Table", md: null, rich: "table" },
  { id: "media", label: "Image", title: "Image", md: null, rich: "media" },
  { id: "math", label: "Math", title: "Formula", md: null, rich: "math" },
];

/* The palette is the point of the math panel: nobody should have to know that a
   fraction is \frac. Empty braces mark where the next thing goes. */
const STRUCTURES = [
  { preview: "\\frac{a}{b}", tex: "\\frac{}{}", title: "Fraction" },
  { preview: "x^{2}", tex: "^{}", title: "Power" },
  { preview: "x_{2}", tex: "_{}", title: "Subscript" },
  { preview: "\\sqrt{x}", tex: "\\sqrt{}", title: "Square root" },
  { preview: "\\sqrt[n]{x}", tex: "\\sqrt[n]{}", title: "Nth root" },
  { preview: "\\sum_{i=1}^{n}", tex: "\\sum_{i=1}^{n} ", title: "Sum" },
  { preview: "\\prod_{i=1}^{n}", tex: "\\prod_{i=1}^{n} ", title: "Product" },
  { preview: "\\int_{a}^{b}", tex: "\\int_{a}^{b} ", title: "Integral" },
  { preview: "\\lim_{x \\to 0}", tex: "\\lim_{x \\to 0} ", title: "Limit" },
  { preview: "\\left( \\right)", tex: "\\left( \\right)", title: "Brackets" },
  { preview: "\\left| \\right|", tex: "\\left| \\right|", title: "Absolute value" },
  { preview: "\\frac{d}{dx}", tex: "\\frac{d}{dx}", title: "Derivative" },
  { preview: "\\frac{\\partial}{\\partial x}", tex: "\\frac{\\partial}{\\partial x}", title: "Partial derivative" },
  {
    preview: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
    tex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
    title: "Matrix",
  },
];

const SYMBOLS = [
  "\\alpha", "\\beta", "\\gamma", "\\delta", "\\theta", "\\lambda", "\\mu",
  "\\pi", "\\sigma", "\\phi", "\\omega", "\\Delta", "\\Sigma", "\\Omega",
  "\\leq", "\\geq", "\\neq", "\\approx", "\\pm", "\\times", "\\div",
  "\\infty", "\\rightarrow", "\\Rightarrow", "\\partial", "\\in", "\\forall",
  "\\exists", "\\therefore",
];

function serialise(node) {
  const out = [];
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      out.push(child.nodeValue.replace(/\u00a0/g, " "));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const tex = child.getAttribute("data-tex");
    if (tex) {
      out.push(
        child.classList.contains("math-display") ? "\n$$\n" + tex + "\n$$\n" : "$" + tex + "$"
      );
      continue;
    }
    const tag = child.tagName.toLowerCase();
    const inner = () => serialise(child);
    if (tag === "br") out.push("\n");
    else if (tag === "strong" || tag === "b") out.push(`**${inner()}**`);
    else if (tag === "em" || tag === "i") out.push(`*${inner()}*`);
    else if (tag === "del" || tag === "s" || tag === "strike") out.push(`~~${inner()}~~`);
    else if (tag === "sup") out.push(`^${inner()}^`);
    else if (tag === "code") out.push(`\`${inner()}\``);
    else if (tag === "a") out.push(`[${inner()}](${child.getAttribute("href") || ""})`);
    else if (tag === "img") out.push(`![](${child.getAttribute("src") || ""})`);
    else if (child.classList && child.classList.contains("md-spoiler")) out.push(`>!${inner()}!<`);
    else if (tag === "h1" || tag === "h2" || tag === "h3") {
      const marks = tag === "h1" ? "# " : tag === "h2" ? "## " : "### ";
      out.push(`\n${marks}${inner()}\n\n`);
    } else if (tag === "blockquote") out.push(`\n> ${inner().trim()}\n\n`);
    else if (tag === "pre") out.push(`\n\`\`\`\n${child.textContent}\n\`\`\`\n\n`);
    else if (tag === "ul" || tag === "ol") {
      const lines = [];
      let marker = 1;
      for (const item of child.querySelectorAll(":scope > li")) {
        lines.push((tag === "ol" ? `${marker++}. ` : "- ") + serialise(item).trim());
      }
      out.push(`\n${lines.join("\n")}\n\n`);
    } else if (tag === "table") {
      out.push(`\n${table(child)}\n\n`);
    } else if (tag === "div" || tag === "p" || tag === "section") {
      const body = inner();
      out.push(`\n${body.trim()}\n`);
    } else out.push(inner());
  }
  return out.join("");
}

function table(node) {
  const rows = [...node.querySelectorAll("tr")].map((tr) =>
    [...tr.children].map((cell) => serialise(cell).trim() || " ")
  );
  if (!rows.length) return "";
  const width = rows[0].length;
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const out = [line(rows[0]), `|${" --- |".repeat(width)}`];
  for (const row of rows.slice(1)) out.push(line(row));
  return out.join("\n");
}

function tidy(source) {
  return source
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function create(root) {
  if (!root) return null;
  const source = root.querySelector(".editor__source");
  const rich = root.querySelector(".editor__rich");
  const bar = root.querySelector(".editor__tools");
  const mediaPanel = root.querySelector(".editor__media");
  // Uploads made in this editing session, so an abandoned edit can hand them back.
  const uploaded = [];
  let mode = "markdown";

  /* ---- Markdown mode helpers ---- */
  function surround(before, after) {
    const start = source.selectionStart;
    const end = source.selectionEnd;
    const chosen = source.value.slice(start, end);
    source.value = source.value.slice(0, start) + before + chosen + after + source.value.slice(end);
    source.focus();
    source.selectionStart = start + before.length;
    source.selectionEnd = start + before.length + chosen.length;
  }

  /* ---- Rich mode helpers ---- */
  function insertHtml(html) {
    rich.focus();
    document.execCommand("insertHTML", false, html);
  }

  function selectedText() {
    return window.getSelection ? window.getSelection().toString() : "";
  }

  async function toRich() {
    if (mode === "rich") return;
    let response;
    try {
      response = await apiJson("/api/editor/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: source.value }),
      });
    } catch (error) {
      // Stay in Markdown and say why, rather than looking like a dead button.
      report(error.message);
      return;
    }
    rich.innerHTML = response.html || "<p><br></p>";
    paintMath();
    source.hidden = true;
    rich.hidden = false;
    mode = "rich";
    root.dataset.mode = "rich";
  }

  function toMarkdown() {
    if (mode === "markdown") return;
    source.value = tidy(serialise(rich));
    rich.hidden = true;
    source.hidden = false;
    mode = "markdown";
    root.dataset.mode = "markdown";
  }

  function apply(tool) {
    if (mode === "markdown") {
      if (tool.md) {
        surround(tool.md[0], tool.md[1]);
        return;
      }
      if (tool.rich === "link") {
        const url = window.prompt("Link address", "https://");
        if (!url) return;
        surround("[", `](${url})`);
        return;
      }
      if (tool.rich === "table") {
        surround("| Column | Column |\n| --- | --- |\n| Cell | Cell |\n", "");
        return;
      }
      if (tool.rich === "media") {
        openMedia();
        return;
      }
      if (tool.rich === "math") {
        openMath(null);
        return;
      }
      return;
    }

    rich.focus();
    if (tool.rich === "spoiler") {
      const chosen = selectedText() || "spoiler";
      insertHtml(`<span class="md-spoiler">${escapeHtml(chosen)}</span>`);
      return;
    }
    if (tool.rich === "link") {
      const url = window.prompt("Link address", "https://");
      if (!url) return;
      if (selectedText()) document.execCommand("createLink", false, url);
      else insertHtml(`<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`);
      return;
    }
    if (tool.rich === "table") {
      insertHtml(
        '<table class="md-table"><thead><tr><th>Column</th><th>Column</th></tr></thead>' +
          "<tbody><tr><td>Cell</td><td>Cell</td></tr></tbody></table><p><br></p>"
      );
      return;
    }
    if (tool.rich === "media") {
      openMedia();
      return;
    }
    if (tool.rich === "math") {
      openMath(null);
      return;
    }
    if (typeof tool.rich === "function") tool.rich();
  }

  /* ---- Media ---- */
  async function upload(file) {
    const data = new FormData();
    data.append("file", file);
    const response = await api("/api/media", { method: "POST", body: data });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error((payload.error && payload.error.message) || "Upload failed");
    }
    return payload;
  }

  function insertMedia(url) {
    if (mode === "rich") {
      insertHtml(`<img src="${escapeHtml(url)}" alt="" loading="lazy"><p><br></p>`);
    } else {
      surround(`![](${url})`, "");
    }
  }

  function openMedia() {
    mathPanel.hidden = true;
    mediaPanel.hidden = false;
    mediaPanel.querySelector("input[type=url]").focus();
  }

  /* ---- Formulas ---- */
  const mathPanel = root.querySelector(".editor__math");
  const mathSource = mathPanel.querySelector(".math-source");
  const mathPreview = mathPanel.querySelector(".math-preview");
  const mathKind = mathPanel.querySelector(".math-kind");
  const mathError = mathPanel.querySelector(".math-error");
  let mathTarget = null;

  function paintMath() {
    if (!window.MELE_MATH) return;
    for (const node of rich.querySelectorAll("[data-tex]")) {
      // A rendered formula must not be half-deleted: the whole widget is the unit.
      node.setAttribute("contenteditable", "false");
    }
    window.MELE_MATH.render(rich);
  }

  function previewMath() {
    mathError.hidden = true;
    const tex = mathSource.value.trim();
    mathPreview.replaceChildren();
    if (!tex) return;
    if (!window.katex) {
      mathPreview.textContent = tex;
      return;
    }
    try {
      window.katex.render(tex, mathPreview, {
        displayMode: mathKind.value === "display",
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch (error) {
      mathPreview.textContent = tex;
    }
  }

  function insertMath(tex, display) {
    if (mode === "rich") {
      const cls = display ? "math-display" : "math-inline";
      const safe = escapeHtml(tex);
      const html =
        `<span class="${cls}" data-tex="${safe}">${safe}</span>` + (display ? "<p><br></p>" : "");
      if (mathTarget) {
        mathTarget.outerHTML = html;
        mathTarget = null;
      } else {
        insertHtml(html);
      }
      paintMath();
      return;
    }
    surround(display ? `\n$$\n${tex}\n$$\n` : "$" + tex + "$", "");
  }

  function openMath(node) {
    mathTarget = node || null;
    mediaPanel.hidden = true;
    mathPanel.hidden = false;
    mathSource.value = node ? node.getAttribute("data-tex") || "" : "";
    mathKind.value = node && node.classList.contains("math-display") ? "display" : "inline";
    previewMath();
    mathSource.focus();
  }

  function closeMath() {
    mathPanel.hidden = true;
    mathTarget = null;
    // Back to the page, where the caret was, without scrolling it.
    if (mode === "rich") rich.focus({ preventScroll: true });
    else source.focus({ preventScroll: true });
  }

  // The backdrop closes it, and so does Escape; both are what a dialog owes you.
  mathPanel.addEventListener("mousedown", (event) => {
    if (event.target === mathPanel) closeMath();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !mathPanel.hidden) {
      event.stopPropagation();
      closeMath();
    }
  });

  function paletteButton(label, title, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "math-key";
    button.textContent = label;
    button.title = title || label;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", onClick);
    return button;
  }

  function insertIntoSource(text) {
    const start = mathSource.selectionStart;
    const end = mathSource.selectionEnd;
    mathSource.value =
      mathSource.value.slice(0, start) + text + mathSource.value.slice(end);
    const hole = text.indexOf("{}");
    const caret = hole >= 0 ? start + hole + 1 : start + text.length;
    mathSource.focus();
    mathSource.selectionStart = caret;
    mathSource.selectionEnd = caret;
    previewMath();
  }

  /* The palette shows the symbol, not its name: a click target that reads
     "alpha" asks the reader to know TeX before they can avoid learning it. */
  function typesetKey(button, tex, fallback) {
    button.dataset.tex = tex;
    if (!window.katex) {
      button.textContent = fallback;
      return;
    }
    try {
      window.katex.render(tex, button, { throwOnError: false, strict: false, trust: false });
    } catch (error) {
      button.textContent = fallback;
    }
  }

  const structureHost = mathPanel.querySelector('[data-role="structures"]');
  for (const item of STRUCTURES) {
    const button = paletteButton("", item.title, () => insertIntoSource(item.tex));
    typesetKey(button, item.preview, item.title);
    structureHost.appendChild(button);
  }
  const symbolHost = mathPanel.querySelector('[data-role="symbols"]');
  for (const command of SYMBOLS) {
    const button = paletteButton("", command, () => insertIntoSource(command + " "));
    typesetKey(button, command, command.replace(/\\/g, ""));
    symbolHost.appendChild(button);
  }

  mathSource.addEventListener("input", previewMath);
  mathKind.addEventListener("change", previewMath);
  mathPanel.querySelector(".math-insert").addEventListener("click", () => {
    const tex = mathSource.value.trim();
    if (!tex) {
      mathError.textContent = "Type a formula first, or pick one above.";
      mathError.hidden = false;
      return;
    }
    insertMath(tex, mathKind.value === "display");
    closeMath();
  });
  mathPanel.querySelector(".math-close").addEventListener("click", closeMath);

  // Clicking a formula in the rich view reopens it for editing.
  rich.addEventListener("click", (event) => {
    const node = event.target.closest("[data-tex]");
    if (!node) return;
    event.preventDefault();
    openMath(node);
  });

  /* ---- Wiring ---- */
  for (const tool of TOOLS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "editor__tool";
    button.title = tool.title;
    button.setAttribute("aria-label", tool.title);
    button.textContent = tool.label;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => apply(tool));
    bar.appendChild(button);
  }

  for (const tab of root.querySelectorAll(".editor__mode")) {
    tab.addEventListener("click", async () => {
      const wanted = tab.dataset.mode;
      if (wanted === mode) return;
      if (wanted === "rich") await toRich();
      else toMarkdown();
      for (const other of root.querySelectorAll(".editor__mode")) {
        other.classList.toggle("is-active", other.dataset.mode === mode);
      }
    });
  }

  const fileInput = mediaPanel.querySelector("input[type=file]");
  const drop = mediaPanel.querySelector(".editor__drop");
  const urlInput = mediaPanel.querySelector("input[type=url]");
  const mediaError = mediaPanel.querySelector(".editor__media-error");

  function report(message) {
    mediaError.textContent = message;
    mediaError.hidden = !message;
  }

  async function send(files) {
    report("");
    for (const file of files) {
      try {
        const result = await upload(file);
        uploaded.push(result.uid);
        insertMedia(result.url);
      } catch (error) {
        report(error.message);
        return;
      }
    }
    mediaPanel.hidden = true;
  }

  // Clicking the zone opens the picker, unless the click was on the input itself,
  // which already opens it.
  drop.addEventListener("click", (event) => {
    if (event.target === fileInput) return;
    fileInput.click();
  });
  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) send([...fileInput.files]);
  });
  for (const type of ["dragenter", "dragover"]) {
    drop.addEventListener(type, (event) => {
      event.preventDefault();
      drop.classList.add("is-over");
    });
  }
  for (const type of ["dragleave", "drop"]) {
    drop.addEventListener(type, (event) => {
      event.preventDefault();
      drop.classList.remove("is-over");
    });
  }
  drop.addEventListener("drop", (event) => {
    if (event.dataTransfer.files.length) send([...event.dataTransfer.files]);
  });

  mediaPanel.querySelector(".editor__insert-url").addEventListener("click", () => {
    const url = urlInput.value.trim();
    if (!url) {
      report("Paste an image address first.");
      return;
    }
    insertMedia(url);
    urlInput.value = "";
    mediaPanel.hidden = true;
  });
  mediaPanel.querySelector(".editor__media-close").addEventListener("click", () => {
    mediaPanel.hidden = true;
  });

  root.querySelectorAll(".editor__mode").forEach((tab) => {
    tab.classList.toggle("is-active", tab.dataset.mode === mode);
  });
  root.dataset.mode = mode;

  return {
    /* Reading the value must not change what the reader is looking at. This used to
       call toMarkdown(), which is a visible mode switch, so anything that read the
       document threw the reader out of the rich editor: a tool adding its working did
       exactly that. The rich view is serialised into a string here instead. */
    value: () => (mode === "rich" ? tidy(serialise(rich)) : source.value.trim()),
    /* Hand back anything uploaded here that was never saved. The server ignores
       uids a question already claims, so this is safe to call on any cancel. */
    discard: async () => {
      if (!uploaded.length) return;
      const uids = uploaded.splice(0, uploaded.length);
      try {
        await apiJson("/api/media/discard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uids }),
        });
      } catch (error) {
        /* the startup sweep will catch it */
        void error;
      }
    },
    /* Setting the value while the rich view is open has to update what is shown.
       Writing only the hidden textarea left the reader looking at the old prose, which
       is what made "Add to solution" appear to do nothing in rich mode. */
    setValue: async (text) => {
      source.value = text || "";
      if (mode !== "rich") return;
      try {
        const response = await apiJson("/api/editor/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markdown: source.value }),
        });
        rich.innerHTML = response.html || "<p><br></p>";
        paintMath();
      } catch (error) {
        /* The text is in the textarea either way; the preview can be refreshed by
           flipping the mode. */
        void error;
      }
    },
  };
}

function wireAll() {
  const editors = window.MELE_EDITOR || {};
  for (const root of document.querySelectorAll(".editor")) {
    const key = root.dataset.editor;
    // Already wired: a second pass would double the handlers on one editor.
    if (key && editors[key]) continue;
    const instance = create(root);
    if (key && instance) editors[key] = instance;
  }
  window.MELE_EDITOR = editors;
}

/* Mounting an editor later is normal for a client that renders it on demand; the
   page-load pass cannot see markup that did not exist yet. */
window.MELE_EDITOR_WIRE = wireAll;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", wireAll);
} else {
  wireAll();
}
})();
