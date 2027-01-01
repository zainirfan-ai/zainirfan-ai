import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4173;
const cardsDir = path.join(__dirname, "profile", "cards");
const configPath = path.join(__dirname, "profile", "config.json");

function renderCardImg(name, mode, alt, width) {
  return `<img class="card-img" src="/cards/${name}-${mode}.svg" alt="${alt}" style="width:${width};height:auto;display:block;">`;
}

function buildColumn(mode, config) {
  const projectPairs = [];
  for (let i = 0; i < config.projects.length; i += 2) {
    const p1 = config.projects[i];
    const p2 = config.projects[i + 1];
    projectPairs.push(`
      <div class="row pair">
        <a href="${p1.url}" target="_blank" rel="noreferrer">${renderCardImg(`project-${i}`, mode, p1.name, "100%")}</a>
        ${p2 ? `<a href="${p2.url}" target="_blank" rel="noreferrer">${renderCardImg(`project-${i + 1}`, mode, p2.name, "100%")}</a>` : ""}
      </div>
    `);
  }

  const links = config.links
    .map(
      (link, i) =>
        `<a href="${link.url}" target="_blank" rel="noreferrer">${renderCardImg(`link-${i}`, mode, link.label, "100%")}</a>`,
    )
    .join("\n");

  return `
    <section class="readme-pane ${mode}">
      <div class="pane-label">GitHub README Preview — <strong>${mode.toUpperCase()}</strong> (896px wide)</div>
      <div class="readme-body">
        <div class="row">${renderCardImg("header", mode, "Header", "100%")}</div>
        <div class="row">${renderCardImg("about", mode, "About", "100%")}</div>
        <div class="row">${renderCardImg("stack", mode, "Stack", "100%")}</div>
        <div class="row pair">
          <div>${renderCardImg("stats", mode, "Stats", "100%")}</div>
          <div>${renderCardImg("languages", mode, "Languages", "100%")}</div>
        </div>
        <div class="row">${renderCardImg("streak", mode, "Streak", "100%")}</div>
        <div class="row">${renderCardImg("projects-heading", mode, "Projects Heading", "100%")}</div>
        ${projectPairs.join("\n")}
        <div class="row links">${links}</div>
        <div class="row">${renderCardImg("footer", mode, "Footer", "100%")}</div>
      </div>
    </section>
  `;
}

function buildHtml(config) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${config.username} — GitHub Profile Card Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: #1a1a1d;
      color: #f5f5f7;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 20px;
      background: rgba(20, 20, 22, 0.92);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid #2e2e32;
    }
    header h1 { font-size: 14px; margin: 0; font-weight: 600; }
    .controls { display: flex; gap: 8px; }
    button {
      font: inherit;
      font-size: 12px;
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid #3c3c42;
      background: #27272a;
      color: #f5f5f7;
      cursor: pointer;
    }
    button.active {
      background: #e1141a;
      border-color: #e1141a;
      color: #fff;
    }
    main {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 32px;
      padding: 28px 16px 64px;
    }
    .readme-pane {
      width: 100%;
      max-width: 944px;
      padding: 24px;
      border-radius: 12px;
      border: 1px solid #d0d7de;
    }
    .readme-pane.light {
      background: #ffffff;
      color: #1f2328;
      border-color: #d0d7de;
    }
    .readme-pane.dark {
      background: #0d1117;
      color: #e6edf3;
      border-color: #30363d;
    }
    .pane-label {
      font-size: 12px;
      opacity: 0.7;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid currentColor;
      border-bottom-color: rgba(128,128,128,0.25);
    }
    .readme-body {
      max-width: 896px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .row { width: 100%; }
    .row.pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }
    .row.links {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
    }
    .row a { display: block; text-decoration: none; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <header>
    <h1>${config.username} — Profile SVG Cards Preview</h1>
    <div class="controls">
      <button id="btn-both" class="active">Both</button>
      <button id="btn-light">Light</button>
      <button id="btn-dark">Dark</button>
    </div>
  </header>
  <main>
    ${buildColumn("light", config)}
    ${buildColumn("dark", config)}
  </main>
  <script>
    const light = document.querySelector(".readme-pane.light");
    const dark = document.querySelector(".readme-pane.dark");
    const btns = {
      both: document.getElementById("btn-both"),
      light: document.getElementById("btn-light"),
      dark: document.getElementById("btn-dark"),
    };
    function setMode(mode) {
      Object.values(btns).forEach((b) => b.classList.remove("active"));
      btns[mode].classList.add("active");
      light.classList.toggle("hidden", mode === "dark");
      dark.classList.toggle("hidden", mode === "light");
    }
    btns.both.onclick = () => setMode("both");
    btns.light.onclick = () => setMode("light");
    btns.dark.onclick = () => setMode("dark");
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const reqPath = (req.url || "/").split("?")[0];
    if (reqPath === "/" || reqPath === "/index.html") {
      const config = JSON.parse(await fs.readFile(configPath, "utf8"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(buildHtml(config));
      return;
    }
    if (reqPath.startsWith("/cards/") && reqPath.endsWith(".svg")) {
      const fileName = path.basename(reqPath);
      const svg = await fs.readFile(path.join(cardsDir, fileName), "utf8");
      res.writeHead(200, {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(svg);
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  } catch (err) {
    res.writeHead(500);
    res.end(String(err));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Preview server running at http://localhost:${PORT}`);
});
