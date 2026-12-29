import fs from "node:fs";
import path from "node:path";

function readTemplateSafe(filename, fallbackHtml) {
  const candidates = [
    path.join(process.cwd(), "consulta-pedidos", "templates", filename),
    path.join(process.cwd(), "templates", filename),
    path.join(process.cwd(), "public", filename),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, "utf8");
      }
    } catch {
      // Ignora erro de acesso e tenta o próximo caminho
    }
  }
  return fallbackHtml;
}

const FALLBACK_CONSULTA_HTML = `
<div class="space-y-4">
  <form
    hx-get="/api/consulta"
    hx-target="#resultado-consulta"
    hx-indicator="#loading-consulta"
    class="flex flex-wrap gap-3 items-center"
  >
    <input
      type="text"
      name="pedido"
      placeholder="Digite o número do pedido (ex.: 64885)"
      required
      class="px-3 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 w-72"
    />
    <button
      type="submit"
      class="px-4 py-2 rounded bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400"
    >
      Consultar
    </button>
    <span id="loading-consulta" class="htmx-indicator text-sm text-slate-400">Buscando...</span>
  </form>
  <div id="resultado-consulta" class="mt-4"></div>
</div>
`;

export default async function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  const html = readTemplateSafe("consulta_partial.html", FALLBACK_CONSULTA_HTML);
  return res.status(200).send(html);
}