use calamine::{open_workbook, Data, Reader, Xlsx};
use std::collections::{HashMap, HashSet};
use std::path::Path;

#[derive(Clone, Debug)]
pub struct LinhaCruzada {
    pub pedido: String,
    pub nota: String,
    pub nota_cifrada: String,
    pub observacoes: String,
    pub possui_canhoto: String,
    pub voltar_estoque: String,
}

fn normalizar(cell: &Data) -> String {
    match cell {
        Data::Int(v) => v.to_string(),
        Data::Float(v) => {
            if v.fract() == 0.0 {
                format!("{:.0}", v)
            } else {
                v.to_string()
            }
        }
        Data::String(s) => s.trim().trim_end_matches(".0").to_string(),
        _ => String::new(),
    }
}

pub fn carregar_bases(
    data_dir: &Path,
    chave_aes_b64: &str,
) -> Result<HashMap<String, Vec<LinhaCruzada>>, String> {
    let mut pedidos_wb: Xlsx<_> = open_workbook(data_dir.join("DadosPedidos.xlsx"))
        .map_err(|e| format!("Erro ao abrir DadosPedidos.xlsx: {e}"))?;
    let mut rom_wb: Xlsx<_> = open_workbook(data_dir.join("DadosRomaneios.xlsx"))
        .map_err(|e| format!("Erro ao abrir DadosRomaneios.xlsx: {e}"))?;
    let mut ent_wb: Xlsx<_> = open_workbook(data_dir.join("NFsEntregues.xlsx"))
        .map_err(|e| format!("Erro ao abrir NFsEntregues.xlsx: {e}"))?;

    let mut rom_nfs = HashSet::new();
    if let Ok(range) = rom_wb.worksheet_range("DadosRomaneios") {
        for row in range.rows().skip(1) {
            if row.len() > 1 {
                let nf = normalizar(&row[1]);
                if !nf.is_empty() {
                    rom_nfs.insert(nf);
                }
            }
        }
    }

    let mut ent_nfs = HashSet::new();
    if let Ok(range) = ent_wb.worksheet_range("Plan1") {
        for row in range.rows().skip(1) {
            if row.len() > 5 {
                let nf = normalizar(&row[5]); // Nr.NF
                if !nf.is_empty() {
                    ent_nfs.insert(nf);
                }
            }
        }
    }

    let mut por_pedido: HashMap<String, Vec<LinhaCruzada>> = HashMap::new();
    if let Ok(range) = pedidos_wb.worksheet_range("DadosPedidos") {
        for row in range.rows().skip(1) {
            if row.len() < 2 {
                continue;
            }
            let pv = normalizar(&row[0]);
            let nf = normalizar(&row[1]);
            if pv.is_empty() || nf.is_empty() {
                continue;
            }

            let lista = por_pedido.entry(pv.clone()).or_default();
            if lista.iter().any(|item| item.nota == nf) {
                continue;
            }

            let tem_rom = rom_nfs.contains(&nf);
            let tem_ent = ent_nfs.contains(&nf);
            let nota_cifrada = crate::crypto::encrypt_field(chave_aes_b64, &nf)?;

            lista.push(LinhaCruzada {
                pedido: pv,
                nota: nf,
                nota_cifrada,
                observacoes: if tem_rom {
                    "Possui Romaneio".to_string()
                } else {
                    "Não Possui Romaneio".to_string()
                },
                possui_canhoto: if tem_ent {
                    "Possui canhoto no sistema".to_string()
                } else {
                    "Não possui canhoto".to_string()
                },
                voltar_estoque: if tem_ent {
                    "Sim".to_string()
                } else {
                    "Não".to_string()
                },
            });
        }
    }

    Ok(por_pedido)
}