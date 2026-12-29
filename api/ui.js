import fs from "node:fs";
import path from "node:path";

function escapeHtml(v = "") {
  return String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export default async function handler(req, res) {
  const tab = req.query?.tab === "central" ? "central" : "consulta";
  const templatesDir = path.join(process.cwd(), "consulta-pedidos", "templates");

  if (tab === "consulta") {
    const html = fs.readFileSync(path.join(templatesDir, "consulta_partial.html"), "utf8");
    return res.status(200).send(html);
  }

  const baseUrl = `${process.env.SUPABASE_URL}/rest/v1/inputs_lancados?select=data_busca,pedido,nota,rua_pallet,observacoes,possui_canhoto,voltar_estoque&order=data_busca.desc,created_at.desc`;
  const resp = await fetch(baseUrl, {
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return res
      .status(500)
      .send(`<p class="text-rose-400">Erro ao carregar Central: ${escapeHtml(errText)}</p>`);
  }

  const rows = await resp.json();
  const rowsHtml = rows
    .map(
      (r) => `
      <tr class="border-t border-slate-800">
        <td class="p-2.5">${escapeHtml(r.data_busca)}</td>
        <td class="p-2.5">${escapeHtml(r.pedido)}</td>
        <td class="p-2.5">${escapeHtml(r.nota)}</td>
        <td class="p-2.5">${escapeHtml(r.rua_pallet || "Não Informado")}</td>
        <td class="p-2.5">${escapeHtml(r.observacoes)}</td>
        <td class="p-2.5">${escapeHtml(r.possui_canhoto)}</td>
        <td class="p-2.5">${escapeHtml(r.voltar_estoque)}</td>
      </tr>`
    )
    .join("");

  const tpl = fs.readFileSync(path.join(templatesDir, "central_partial.html"), "utf8");
  return res.status(200).send(tpl.replace("{{ROWS_HTML}}", rowsHtml));
}