(() => {
  const origin = new URL(location.href).origin;
  const send = payload => parent.postMessage(payload, origin);
  // Use native SVG labels. Diagram-level overrides must not change this policy.
  const mermaid = globalThis.mermaid;
  const rendererPolicy = {
    startOnLoad: false,
    securityLevel: "strict",
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    suppressErrorRendering: true,
    maxTextSize: 16000,
    maxEdges: 200,
    secure: ["secure", "startOnLoad", "securityLevel", "htmlLabels", "flowchart",
      "suppressErrorRendering", "maxTextSize", "maxEdges"],
  };
  mermaid?.initialize(rendererPolicy);

  function projectLabels(source) {
    const graph = /^\s*(?:graph|flowchart)\s+(TB|TD|BT|LR|RL)\b/u.exec(source);
    if (!graph) return { text: source, wrappingWidth: null };
    // Older flowcharts use bare b/i tags in quoted labels. Mermaid's
    // native Markdown strings support the same emphasis in SVG text.
    // Leave all other strings, tags and authored breaks alone.
    const text = source.replace(/"(?:[^"\\\r\n]|\\.)*"/gu, quoted => {
      const label = quoted.slice(1, -1);
      if (!/<[bi]>/iu.test(label) || /[`\\*_~\[\]]/u.test(label)) return quoted;
      const markdown = label.replace(/<([bi])>([^<>]+)<\/\1>/giu, (original, tag, body) => {
        const parts = /^(\s*)(\S(?:[\s\S]*?\S)?)(\s*)$/u.exec(body);
        if (!parts) return original;
        const marker = tag.toLowerCase() === "b" ? "**" : "*";
        return parts[1] + marker + parts[2] + marker + parts[3];
      });
      if (markdown === label || /<\/?[bi]>/iu.test(markdown)) return quoted;
      // A numbered line is label text, not a Markdown list. Mermaid's
      // SVG layout cannot wrap the list block returned by the Markdown lexer.
      const literalNumbering = markdown.replace(
        /(^|<br\s*\/?>)(\s*\d{1,9}[.)])[ \t]+(?=\S)/giu,
        "$1$2\u00a0"
      );
      return '"`' + literalNumbering + '`"';
    });
    const wrappingWidth = text === source ? null : /^(TB|TD|BT)$/u.test(graph[1]) ? 300 : 230;
    return { text, wrappingWidth };
  }

  // Mermaid's native flowchart renderer centers edge text on its route.
  // Shift only labels on a horizontal run; vertical labels keep their layout.
  function liftHorizontalEdgeLabels(root, holder, bounds) {
    const groups = [...root.querySelectorAll("g.edgeLabels > g.edgeLabel")].filter(
      group => group.querySelector(":scope > g.label[data-id] rect.background")
    );
    if (!groups.length) return;
    const paths = [...root.querySelectorAll("path[data-edge='true'][data-id][data-points]")];
    if (!paths.length) return;

    // Measure the strict output inside the existing isolated, offline frame.
    // The frame is invisible and the parent still receives an inert image.
    holder.append(root);
    const rootMatrix = root.getCTM();
    if (!rootMatrix) return;
    const inverse = rootMatrix.inverse();
    const offset = el => {
      const current = el.getCTM();
      if (!current) return null;
      const m = inverse.multiply(current);
      return Math.abs(m.a - 1) < .001 && Math.abs(m.d - 1) < .001
        && Math.abs(m.b) < .001 && Math.abs(m.c) < .001
        && Number.isFinite(m.e) && Number.isFinite(m.f) ? m : null;
    };
    const box = el => {
      const pos = offset(el);
      if (!pos) return null;
      const {x, y, width, height} = el.getBBox();
      return {left:x+pos.e, right:x+pos.e+width, top:y+pos.f, bottom:y+pos.f+height};
    };
    const nodes = [...root.querySelectorAll("g.nodes > g.node")].map(box).filter(Boolean);
    const routes = new Map(paths.map(path => {
      const pos = offset(path);
      if (!pos) return [path.dataset.id, []];
      let points;
      try { points = JSON.parse(atob(path.dataset.points)); } catch { return [path.dataset.id, []]; }
      if (!Array.isArray(points) || !points.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))) {
        return [path.dataset.id, []];
      }
      return [path.dataset.id, points.slice(1).map((end, i) => {
        const start = points[i];
        return [{x:start.x+pos.e,y:start.y+pos.f}, {x:end.x+pos.e,y:end.y+pos.f}];
      })];
    }));
    const labels = groups.map(group => ({group, box:box(group), anchor:offset(group)}));
    const overlaps = (a,b) => a.left < b.right+2 && a.right > b.left-2
      && a.top < b.bottom+2 && a.bottom > b.top-2;
    const crosses = (r, [a,b]) => {
      const left = Math.max(r.left, Math.min(a.x,b.x));
      const right = Math.min(r.right, Math.max(a.x,b.x));
      if (left > right) return false;
      const y = x => a.y + (x-a.x)*(b.y-a.y)/(b.x-a.x);
      const ys = a.x === b.x ? [a.y,b.y] : [y(left),y(right)];
      return Math.min(...ys) <= r.bottom && Math.max(...ys) >= r.top;
    };
    const allSegments = [...routes.values()].flat();
    let top = bounds[1];
    for (const label of labels) {
      if (!label.box || !label.anchor) continue;
      const {e:x, f:y} = label.anchor;
      const id = label.group.querySelector(":scope > .label").dataset.id;
      const run = routes.get(id)?.find(([a,b]) => Math.abs(a.y - b.y) < 1
        && Math.abs(a.y - y) < 3 && Math.abs(a.x - b.x) > 12
        && x >= Math.min(a.x,b.x) && x <= Math.max(a.x,b.x));
      if (!run) continue;
      const dy = Math.min(run[0].y, run[1].y) - 5 - label.box.bottom;
      if (dy >= 0) continue;
      const candidate = {...label.box, top:label.box.top+dy, bottom:label.box.bottom+dy};
      if (nodes.some(node => overlaps(candidate, node))
          || labels.some(other => other !== label && other.box && overlaps(candidate, other.box))
          || allSegments.some(segment => crosses(candidate, segment))) continue;
      label.group.setAttribute("transform", `${label.group.getAttribute("transform")} translate(0,${dy})`);
      label.group.setAttribute("data-markledge-edge-label", "above");
      label.box = candidate;
      top = Math.min(top, candidate.top - 8);
    }
    if (top < bounds[1]) {
      bounds[3] += bounds[1] - top;
      bounds[1] = top;
      root.setAttribute("viewBox", bounds.join(" "));
    }
  }

  window.addEventListener("message", async ({source: sender, origin: caller, data}) => {
    if (sender !== parent || caller !== origin || data?.kind !== "markledge-mermaid-render") return;
    const {id, source} = data;
    let stage = "input";
    try {
      if (!mermaid || typeof source !== "string" || source.length > 16000) throw new Error();
      const holder = document.createElement("div");
      document.body.append(holder);
      try {
        stage = "render";
        const projection = projectLabels(source);
        mermaid.initialize(projection.wrappingWidth === null ? rendererPolicy : {
          ...rendererPolicy,
          flowchart: { ...rendererPolicy.flowchart, wrappingWidth: projection.wrappingWidth }
        });
        const {svg} = await mermaid.render(`diagram-${id}`, projection.text, holder);
        stage = "svg";
        const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
        if (root.namespaceURI !== "http://www.w3.org/2000/svg" || root.localName !== "svg") throw new Error();
        const viewBox = root.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
        if (viewBox?.length === 4 && viewBox.every(Number.isFinite)
            && viewBox[2] > 0 && viewBox[3] > 0) {
          if (/^\s*(?:graph|flowchart)\b/u.test(source)) liftHorizontalEdgeLabels(root, holder, viewBox);
          // A standalone image needs intrinsic dimensions, not the inner
          // document percentage width used by Mermaid's in-page SVG.
          root.setAttribute("width", String(viewBox[2]));
          root.setAttribute("height", String(viewBox[3]));
        }
        const alt = ["title", "desc"].map(tag => root.querySelector(`:scope > ${tag}`)?.textContent?.trim())
          .filter(Boolean).join(" — ");
        send({ kind: "markledge-mermaid-result", id, svg: new XMLSerializer().serializeToString(root), alt });
      } finally {
        holder.remove();
      }
    } catch (error) {
      // Return only a stage, never parser messages or fragments of the source.
      if (stage === "render" && (error?.hash || error?.name === "UnknownDiagramError")) stage = "syntax";
      send({ kind: "markledge-mermaid-result", id, failure: stage });
    }
  });
  send({ kind: "markledge-mermaid-ready", ok: Boolean(mermaid) });
})();
