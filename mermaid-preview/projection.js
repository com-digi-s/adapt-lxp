// A read/test-only projection. Markdown remains the source of truth.
export function mountMermaidPreview({ window, document, root }) {
  const workspace = root?.closest(".workspace");
  if (!window?.MutationObserver || !document?.body || !workspace) return;
  mountMermaidProjection({
    window, document, root,
    frameUrl: new URL("dist/mermaid-preview/frame.html", document.baseURI),
    enabled: () => workspace.classList.contains("is-rendered")
      && (document.body.classList.contains("is-visual-read") || document.body.classList.contains("is-visual-test")),
    watchClassesOf: [workspace, document.body]
  });
}

// Both the authoring view and the BW reader make display-only projections.
// Neither host parses SVG markup into its own live DOM.
export function mountMermaidProjection({
  window, document, root, frameUrl,
  enabled = () => true,
  shouldRender = () => true,
  selector = "pre > code.language-mermaid",
  watchClassesOf = [],
  watchVisibility = false,
  labels = {}
}) {
  const {alt = "Mermaid diagram", show = "Show Mermaid source", hide = "Hide Mermaid source",
    error = "Mermaid preview unavailable. The source is shown below."} = labels;
  const diagrams = new Map();
  let frame;
  let ready;
  let settleReady;
  let pending;
  let requestId = 0;
  let queue = Promise.resolve();
  let scheduled = false;

  window.addEventListener("message", event => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== "null") return;
    const response = event.data;
    if (response?.kind === "markledge-mermaid-ready") settleReady?.(response.ok);
    if (response?.kind === "markledge-mermaid-result" && pending?.id === response.id) {
      pending.finish(response);
    }
  });

  function loadRenderer() {
    if (!ready) ready = new Promise((resolve, reject) => {
      frame = document.createElement("iframe");
      frame.title = "Local Mermaid renderer";
      frame.setAttribute("aria-hidden", "true");
      frame.tabIndex = -1;
      // Mermaid measures labels in the DOM; display:none disables layout.
      Object.assign(frame.style, {
        position: "fixed", inlineSize: "40rem", blockSize: "8rem",
        insetInlineStart: "-100rem", insetBlockStart: "0", opacity: "0", pointerEvents: "none"
      });
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.src = frameUrl.href;
      const timer = window.setTimeout(() => settleReady(false), 12000);
      settleReady = ok => {
        window.clearTimeout(timer);
        settleReady = null;
        if (ok) resolve();
        else {
          frame.remove();
          reject(new Error("Mermaid renderer unavailable"));
        }
      };
      document.body.append(frame);
    });
    return ready;
  }

  function render(source) {
    return new Promise((resolve, reject) => {
      const id = ++requestId;
      const timer = window.setTimeout(() => {
        pending = null;
        reject(new Error("Mermaid preview timed out"));
      }, 12000);
      pending = { id, finish(result) {
        window.clearTimeout(timer);
        pending = null;
        if (typeof result.svg === "string" && result.svg.length <= 1_000_000) resolve(result);
        else reject(new Error(["input", "syntax", "render", "svg"].includes(result.failure) ? result.failure : "diagram"));
      }};
      // The sandboxed frame has an opaque origin; verify the reply by window and job id.
      frame.contentWindow.postMessage({ kind: "markledge-mermaid-render", id, source }, "*");
    });
  }

  function current(code, record) {
    return enabled() && root.contains(code) && diagrams.get(code) === record;
  }

  function makeFigure(code, record, result) {
    const figure = document.createElement("figure");
    figure.setAttribute("data-rendered-control", "");
    figure.setAttribute("contenteditable", "false");
    figure.className = "mermaid-preview";
    record.figure = figure;
    const image = document.createElement("img");
    image.alt = result.alt || alt;
    image.style.maxInlineSize = "100%";
    image.style.blockSize = "auto";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = show;
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => {
      record.pre.hidden = !record.pre.hidden;
      button.textContent = record.pre.hidden ? show : hide;
      button.setAttribute("aria-expanded", String(!record.pre.hidden));
    });
    const caption = document.createElement("figcaption");
    caption.append(button);
    figure.append(image, caption);
    record.pre.before(figure);
    record.url = window.URL.createObjectURL(new window.Blob([result.svg], {type: "image/svg+xml"}));
    image.addEventListener("load", () => { if (current(code, record)) record.pre.hidden = true; }, {once: true});
    image.addEventListener("error", () => showFailure(code, record, "image"), {once: true});
    image.src = record.url;
  }

  function showFailure(code, record, reason = "unavailable") {
    if (!current(code, record)) return;
    clear(record);
    const message = document.createElement("p");
    message.textContent = error;
    message.setAttribute("data-rendered-control", "");
    message.setAttribute("data-mermaid-preview-error",
      ["input", "syntax", "render", "svg", "image"].includes(reason) ? reason : "unavailable");
    message.setAttribute("contenteditable", "false");
    record.figure = message;
    record.pre.before(message);
  }

  function clear(record) {
    record.pre.hidden = false;
    record.figure?.remove();
    if (record.url) window.URL.revokeObjectURL(record.url);
    record.url = null;
  }

  function synchronize() {
    scheduled = false;
    for (const [code, record] of diagrams) {
      if (current(code, record) && record.source === code.textContent) continue;
      diagrams.delete(code);
      clear(record);
    }
    if (!enabled()) return;
    for (const code of root.querySelectorAll(selector)) {
      if (diagrams.has(code) || !shouldRender(code)) continue;
      const record = { pre: code.parentElement, source: code.textContent };
      diagrams.set(code, record);
      queue = queue.then(async () => {
        if (!current(code, record)) return;
        try {
          await loadRenderer();
          if (!current(code, record)) return;
          const result = await render(record.source);
          if (current(code, record)) makeFigure(code, record, result);
        } catch (failure) {
          showFailure(code, record, failure?.message);
        }
      });
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.queueMicrotask(synchronize);
  }

  const observer = new window.MutationObserver(schedule);
  observer.observe(root, { subtree: true, childList: true, characterData: true,
    ...(watchVisibility ? {attributes: true, attributeFilter: ["hidden", "aria-hidden", "open", "data-markledge-current"]} : {})
  });
  for (const element of watchClassesOf) observer.observe(element, {
    attributes: true, attributeFilter: ["class"]
  });
  if (watchVisibility) window.addEventListener("resize", schedule);
  schedule();
}
