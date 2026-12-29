from __future__ import annotations

import os
from pathlib import Path
import pandas as pd
from supabase import create_client


def normalize_code(value: object) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = str(value).strip()
    if text.endswith(".0"):
        text = text[:-2]
    return text.strip()


def resolve_data_dir() -> Path:
    env_dir = os.environ.get("DATA_DIR", "").strip()
    candidates = [
        Path(env_dir) if env_dir else None,
        Path("data"),
        Path("..") / "data",
        Path(__file__).resolve().parent.parent / "data",
    ]
    for candidate in candidates:
        if candidate and (candidate / "DadosPedidos.xlsx").exists():
            return candidate
    raise FileNotFoundError("Não foi possível localizar data/DadosPedidos.xlsx.")


def load_nf_set(path: Path, sheet_candidates: list[str], col_index: int) -> set[str]:
    excel = pd.ExcelFile(path)
    sheet_name = next((s for s in sheet_candidates if s in excel.sheet_names), excel.sheet_names[0])
    df = pd.read_excel(excel, sheet_name=sheet_name, dtype=str)
    if df.shape[1] <= col_index:
        return set()
    return {
        code
        for code in (normalize_code(v) for v in df.iloc[:, col_index].tolist())
        if code
    }


def main() -> None:
    supabase_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    service_role_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_role_key:
        raise RuntimeError("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY antes de rodar o seed.")

    data_dir = resolve_data_dir()
    pedidos_path = data_dir / "DadosPedidos.xlsx"
    romaneios_path = data_dir / "DadosRomaneios.xlsx"
    entregues_path = data_dir / "NFsEntregues.xlsx"

    romaneio_nfs = load_nf_set(romaneios_path, ["DadosRomaneios", "Romaneios"], col_index=1)
    entregue_nfs = load_nf_set(entregues_path, ["Plan1", "NFsEntregues"], col_index=5)

    excel_pedidos = pd.ExcelFile(pedidos_path)
    sheet_pedidos = (
        "DadosPedidos" if "DadosPedidos" in excel_pedidos.sheet_names else excel_pedidos.sheet_names[0]
    )
    df_pedidos = pd.read_excel(excel_pedidos, sheet_name=sheet_pedidos, dtype=str)

    dedup: dict[tuple[str, str], dict[str, object]] = {}
    for _, row in df_pedidos.iloc[:, :2].iterrows():
        pedido = normalize_code(row.iloc[0])
        nota = normalize_code(row.iloc[1])
        if not pedido or not nota:
            continue

        possui_canhoto = nota in entregue_nfs
        dedup[(pedido, nota)] = {
            "pedido": pedido,
            "nota": nota,
            "possui_romaneio": nota in romaneio_nfs,
            "possui_canhoto": possui_canhoto,
            "voltar_estoque": possui_canhoto,
        }

    records = list(dedup.values())
    if not records:
        print("Nenhum registro válido encontrado em DadosPedidos.xlsx.")
        return

    client = create_client(supabase_url, service_role_key)
    batch_size = 500
    for i in range(0, len(records), batch_size):
        chunk = records[i : i + batch_size]
        client.table("base_pedidos_nf").upsert(chunk, on_conflict="pedido,nota").execute()

    print(f"Seed concluído: {len(records)} pares (pedido, nota) sincronizados em public.base_pedidos_nf.")


if __name__ == "__main__":
    main()