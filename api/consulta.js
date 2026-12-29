import { encryptField } from "./_lib/crypto.js";

// Substitua ou alimente via variável/Storage/Supabase (ex.: tabela ou JSON estático importado)
const BASES_POR_PEDIDO = {};

function escapeHtml(v = "") {
  return String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export default async function handler(req, res) {
  const pedido = String(req.query?.pedido || "").trim();
  if (!pedido) {
    return res.status(400).send("<p class='text-rose-400'>Informe o número do pedido.</p>");
  }

  const linhas = BASES_POR_PEDIDO[pedido];
  if (!linhas || linhas.length === 0) {
    return res
      .status(200)
      .send(`<p class='text-rose-400'>Pedido <b>${escapeHtml(pedido)}</b> não encontrado na base carregada.</p>`);
  }

  const keyB64 = process.env.AES_KEY_B64 || "";
  const rowsHtml = linhas
    .map((l) => {
      const notaCifrada = keyB64 ? encryptField(keyB64, l.nota) : "";
      return `
        <tr class="border-t border-slate-800">
          <td class="p-2.5">${escapeHtml(pedido)}</td>
          <td class="p-2.5 font-mono" title="${escapeHtml(notaCifrada)}">${escapeHtml(l.nota)}</td>
          <td class="p-2.5">
            <form hx-post="/api/lancar" hx-target="#status-lancamento" class="flex gap-2">
              <input type="hidden" name="pedido" value="${escapeHtml(pedido)}" />
              <input type="hidden" name="nota" value="${escapeHtml(l.nota)}" />
              <input type="hidden" name="observacoes" value="${escapeHtml(l.observacoes)}" />
              <input type="hidden" name="possui_canhoto" value="${escapeHtml(l.possui_canhoto)}" />
              <input type="hidden" name="voltar_estoque" value="${escapeHtml(l.voltar_estoque)}" />
              <input type="hidden" name="nota_cifrada" value="${escapeHtml(notaCifrada)}" />
              <input name="rua_pallet" placeholder="Ex.: RUA 05-09" class="px-2 py-1 rounded bg-slate-900 border border-slate-700 w-36" />
              <button type="submit" class="px-3 py-1 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300">Lançar</button>
            </form>
          </td>
          <td class="p-2.5">${escapeHtml(l.observacoes)}</td>
          <td class="p-2.5">${escapeHtml(l.possui_canhoto)}</td>
          <td class="p-2.5">${escapeHtml(l.voltar_estoque)}</td>
        </tr>`;
    })
    .join("");

  return res.status(200).send(`
    <div class="overflow-x-auto rounded border border-slate-800">
      <table class="w-full text-sm text-left">
        <thead class="bg-slate-900 text-slate-300">
          <tr>
            <th class="p-2.5">PEDIDO</th>
            <th class="p-2.5">NOTAS</th>
            <th class="p-2.5">RUA DO PALLET / AÇÃO</th>
            <th class="p-2.5">OBSERVAÇÕES</th>
            <th class="p-2.5">Possui Canhoto</th>
            <th class="p-2.5">Voltar P/ Estoque</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div id="status-lancamento" class="mt-3 text-emerald-400 text-sm"></div>
  `);
}