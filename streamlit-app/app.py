from __future__ import annotations

import os
import pandas as pd
import streamlit as st
from supabase import Client, create_client

st.set_page_config(page_title="Alimentador Base • ConsultaPedidos", layout="wide")


def get_secret_or_env(name: str) -> str:
    try:
        if name in st.secrets:
            return str(st.secrets[name]).strip()
    except Exception:
        pass
    return os.environ.get(name, "").strip()


@st.cache_resource
def get_supabase() -> Client:
    url = get_secret_or_env("SUPABASE_URL").rstrip("/")
    key = get_secret_or_env("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        st.error("Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em Secrets.")
        st.stop()
    return create_client(url, key)


def normalize_code(value: object) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = str(value).strip()
    if text.endswith(".0"):
        text = text[:-2]
    return text.strip()


def read_sheet_auto(uploaded_file, preferred_names: list[str]) -> pd.DataFrame:
    excel = pd.ExcelFile(uploaded_file)
    sheet = next((s for s in preferred_names if s in excel.sheet_names), excel.sheet_names[0])
    return pd.read_excel(excel, sheet_name=sheet, dtype=str)


sb = get_supabase()

st.title("Alimentador de Base • ConsultaPedidos")
st.caption("Carregue as 3 planilhas abaixo para atualizar public.base_pedidos_nf consumida pelo site no Vercel.")

c1, c2, c3 = st.columns(3)
with c1:
    file_pedidos = st.file_uploader("1. DadosPedidos.xlsx", type=["xlsx"])
with c2:
    file_romaneios = st.file_uploader("2. DadosRomaneios.xlsx", type=["xlsx"])
with c3:
    file_entregues = st.file_uploader("3. NFsEntregues.xlsx", type=["xlsx"])

limpar_antes = st.checkbox("Substituir base antiga antes de gravar (recomendado em carga completa)", value=True)

if st.button("Processar e Enviar ao Supabase", type="primary", disabled=not (file_pedidos and file_romaneios and file_entregues)):
    try:
        df_ped = read_sheet_auto(file_pedidos, ["DadosPedidos"])
        df_rom = read_sheet_auto(file_romaneios, ["DadosRomaneios", "Romaneios"])
        df_ent = read_sheet_auto(file_entregues, ["Plan1", "NFsEntregues"])

        nfs_rom = {normalize_code(v) for v in df_rom.iloc[:, 1].tolist() if normalize_code(v)}
        nfs_ent = {normalize_code(v) for v in df_ent.iloc[:, 5].tolist() if normalize_code(v)}

        dedup: dict[tuple[str, str], dict[str, object]] = {}
        for _, row in df_ped.iloc[:, :2].iterrows():
            pv = normalize_code(row.iloc[0])
            nf = normalize_code(row.iloc[1])
            if not pv or not nf:
                continue
            tem_ent = nf in nfs_ent
            dedup[(pv, nf)] = {
                "pedido": pv,
                "nota": nf,
                "possui_romaneio": nf in nfs_rom,
                "possui_canhoto": tem_ent,
                "voltar_estoque": tem_ent,
            }

        records = list(dedup.values())
        if not records:
            st.warning("Nenhum par (Pedido, NF) válido encontrado em DadosPedidos.xlsx.")
            st.stop()

        if limpar_antes:
            sb.table("base_pedidos_nf").delete().neq("id", 0).execute()

        batch_size = 500
        progress = st.progress(0.0)
        for i in range(0, len(records), batch_size):
            chunk = records[i : i + batch_size]
            sb.table("base_pedidos_nf").upsert(chunk, on_conflict="pedido,nota").execute()
            progress.progress(min(1.0, (i + len(chunk)) / len(records)))

        st.success(f"Base sincronizada com sucesso: {len(records)} linhas gravadas em public.base_pedidos_nf.")
        st.dataframe(pd.DataFrame(records[:20]), use_container_width=True, hide_index=True)

    except Exception as exc:
        st.error(f"Erro ao sincronizar com Supabase: {exc}")