#!/usr/bin/env python3
"""
Idempotent migration script: imports Foglio di lavoro senza nome.xlsx into Supabase.
Authenticates via the verify-pin Edge Function so all writes strictly obey RLS.
"""

import argparse
import datetime
import json
import os
import sys
import urllib.request
import urllib.error
import openpyxl

SUPABASE_URL = "https://ivvthyhbuiupfpuynixc.supabase.co"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml2dnRoeWhidWl1cGZwdXluaXhjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNTczOTUsImV4cCI6MjExMTYzMzM5NX0.Vy1250rJuXirKSqTI3NtJUFZ8FHlI74LN-qr3LO_d_E"

CATEGORY_COLORS = {
    "Trasporti": "#3b82f6",
    "Cibo": "#10b981",
    "Svago": "#8b5cf6",
    "Abbigliamento": "#ec4899",
    "Hobby": "#f59e0b",
    "Vacanze": "#06b6d4",
    "Abbonamenti": "#6366f1",
    "Lavoro": "#64748b",
    "Imprevisti": "#ef4444",
}

ASSET_CONFIG = {
    "iShares Core MSCI World (IWDA)": {"yahoo": "IWDA.AS", "type": "ETF", "currency": "EUR"},
    "WisdomTree Gold EUR Hdg (GBSE)": {"yahoo": "GBSE.MI", "type": "ETC", "currency": "EUR"},
    "Amundi Corp Bond ESG (CBEF)": {"yahoo": "CBEF.MI", "type": "ETF", "currency": "EUR"},
    "iShares Core MSCI EMI IMI USD": {"yahoo": "EIMI.L", "type": "ETF", "currency": "USD"},
    "XEON": {"yahoo": "XEON.DE", "type": "ETF", "currency": "EUR"},
    "NVIDIA Corporation": {"yahoo": "NVDA", "type": "Azione", "currency": "USD"},
    "Rheinmetall AG": {"yahoo": "RHM.DE", "type": "Azione", "currency": "EUR"},
    "Bitcoin": {"yahoo": "BTC-EUR", "type": "Crypto", "currency": "EUR"},
    "ServiceNow": {"yahoo": "NOW", "type": "Azione", "currency": "USD"},
}


def http_json(method, url, body=None, token=None, extra_headers=None):
    headers = {
        "apikey": ANON_KEY,
        "Content-Type": "application/json",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if extra_headers:
        headers.update(extra_headers)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {e.code} on {url}: {err_body}")


def rest(method, path, body=None, token=None, prefer="return=representation"):
    url = f"{SUPABASE_URL}/rest/v1/{path}"
    extra = {"Prefer": prefer} if prefer else {}
    return http_json(method, url, body=body, token=token, extra_headers=extra)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", default="Foglio di lavoro senza nome.xlsx")
    parser.add_argument("--pin", required=True)
    parser.add_argument("--reset", action="store_true", help="Clear existing data before importing")
    args = parser.parse_args()

    print(f"Authenticating via verify-pin...")
    auth_res = http_json("POST", f"{SUPABASE_URL}/functions/v1/verify-pin", {"pin": args.pin})
    token = auth_res["session"]["access_token"]
    user_id = auth_res["user"]["id"]
    print(f"Authenticated as user_id={user_id}")

    if args.reset:
        print("Resetting existing finance tables for clean idempotent import...")
        for tbl in [
            "expenses",
            "recurring_expenses",
            "pac_plans",
            "asset_prices",
            "asset_transactions",
            "assets",
            "bank_accounts",
            "income_entries",
            "monthly_snapshots",
            "subcategories",
            "categories",
            "payment_methods",
        ]:
            rest("DELETE", f"{tbl}?user_id=eq.{user_id}", token=token, prefer="return=minimal")

    wb = openpyxl.load_workbook(args.file, data_only=True)

    # 1. Categories & Subcategories & Payment Methods
    ws_db = wb["⚙️ DATABASE"]
    cat_names = []
    for r in range(6, 18):
        val = ws_db.cell(r, 2).value
        if val:
            cat_names.append(str(val).strip())

    cat_payload = [
        {
            "user_id": user_id,
            "name": name,
            "color": CATEGORY_COLORS.get(name, "#6366f1"),
            "sort_order": idx,
            "is_active": True,
        }
        for idx, name in enumerate(cat_names)
    ]
    cats_created = rest(
        "POST",
        "categories?on_conflict=user_id,name",
        cat_payload,
        token=token,
        prefer="resolution=merge-duplicates,return=representation",
    )
    cat_map = {c["name"]: c["id"] for c in cats_created}
    print(f"Upserted {len(cat_map)} categories.")

    sub_payload = []
    for c in range(4, 15):
        cat_name = ws_db.cell(6, c).value
        if not cat_name:
            continue
        cat_name = str(cat_name).strip()
        cat_id = cat_map.get(cat_name)
        if not cat_id:
            continue
        for idx, r in enumerate(range(7, 30)):
            sub_val = ws_db.cell(r, c).value
            if sub_val is not None:
                sub_payload.append({
                    "user_id": user_id,
                    "category_id": cat_id,
                    "name": str(sub_val).strip(),
                    "sort_order": idx,
                    "is_active": True,
                })
    subs_created = rest(
        "POST",
        "subcategories?on_conflict=category_id,name",
        sub_payload,
        token=token,
        prefer="resolution=merge-duplicates,return=representation",
    )
    # Build lookup (cat_id, lower_name) -> sub_id
    sub_map = {(s["category_id"], s["name"].lower()): s["id"] for s in subs_created}
    print(f"Upserted {len(subs_created)} subcategories.")

    pm_names = []
    for r in range(19, 30):
        val = ws_db.cell(r, 2).value
        if val:
            pm_names.append(str(val).strip())
    pm_payload = [
        {
            "user_id": user_id,
            "name": name,
            "is_default": (name.lower() == "carta di debito"),
            "is_active": True,
        }
        for name in pm_names
    ]
    pms_created = rest(
        "POST",
        "payment_methods?on_conflict=user_id,name",
        pm_payload,
        token=token,
        prefer="resolution=merge-duplicates,return=representation",
    )
    default_pm = next((p["id"] for p in pms_created if p["is_default"]), pms_created[0]["id"])
    print(f"Upserted {len(pms_created)} payment methods (default: Carta di debito).")

    # 2. Expenses
    ws_s = wb["📝 Spese"]
    expense_rows = []
    for r in range(5, ws_s.max_row + 1):
        dt = ws_s.cell(r, 2).value
        cat = ws_s.cell(r, 3).value
        sub = ws_s.cell(r, 4).value
        amt = ws_s.cell(r, 5).value
        notes = ws_s.cell(r, 6).value
        if dt is None or cat is None:
            continue
        cat_str = str(cat).strip()
        cat_id = cat_map.get(cat_str)
        if not cat_id:
            print(f"Warning: skipping row {r} unknown category {cat_str}")
            continue
        sub_id = None
        if sub is not None and str(sub).strip():
            sub_id = sub_map.get((cat_id, str(sub).strip().lower()))
        date_str = dt.strftime("%Y-%m-%d") if isinstance(dt, (datetime.datetime, datetime.date)) else str(dt)[:10]
        expense_rows.append({
            "user_id": user_id,
            "expense_date": date_str,
            "category_id": cat_id,
            "subcategory_id": sub_id,
            "payment_method_id": default_pm,
            "amount": round(float(amt or 0), 2),
            "notes": str(notes).strip() if notes is not None and str(notes).strip() else None,
        })

    # Insert expenses in batches of 100
    for i in range(0, len(expense_rows), 100):
        rest("POST", "expenses", expense_rows[i:i+100], token=token, prefer="return=minimal")
    print(f"Imported {len(expense_rows)} expenses.")

    # 3. Stipendio & Extra Income
    ws_st = wb["💰 Stipendio"]
    income_rows = []
    # Row 6 = 2025 salary (C=Gen..N=Dic -> cols 3..14)
    for m_idx, col in enumerate(range(3, 15), start=1):
        val = ws_st.cell(6, col).value
        if val is not None:
            income_rows.append({
                "user_id": user_id,
                "year": 2025,
                "month": m_idx,
                "entry_type": "salary",
                "amount": round(float(val), 2),
            })
    # Row 7 = 2026 salary, Row 11 = 2026 extra
    for m_idx, col in enumerate(range(3, 15), start=1):
        val_sal = ws_st.cell(7, col).value
        if val_sal is not None:
            income_rows.append({
                "user_id": user_id,
                "year": 2026,
                "month": m_idx,
                "entry_type": "salary",
                "amount": round(float(val_sal), 2),
            })
        val_ext = ws_st.cell(11, col).value
        if val_ext is not None and float(val_ext) != 0:
            income_rows.append({
                "user_id": user_id,
                "year": 2026,
                "month": m_idx,
                "entry_type": "extra",
                "amount": round(float(val_ext), 2),
            })
    rest(
        "POST",
        "income_entries?on_conflict=user_id,year,month,entry_type",
        income_rows,
        token=token,
        prefer="resolution=merge-duplicates,return=minimal",
    )
    print(f"Imported {len(income_rows)} income entries.")

    # 4. Portafoglio: Bank Accounts, Assets, Initial Prices, Transactions, PAC Plans
    ws_p = wb["🗄️ Portafoglio"]
    accounts_payload = []
    for idx, r in enumerate([22, 23]):
        name = ws_p.cell(r, 2).value
        bal = ws_p.cell(r, 3).value
        note = ws_p.cell(r, 6).value
        if name:
            accounts_payload.append({
                "user_id": user_id,
                "name": str(name).strip(),
                "current_balance": round(float(bal or 0), 2),
                "note": str(note).strip() if note else None,
                "sort_order": idx,
            })
    rest(
        "POST",
        "bank_accounts?on_conflict=user_id,name",
        accounts_payload,
        token=token,
        prefer="resolution=merge-duplicates,return=minimal",
    )
    print(f"Imported {len(accounts_payload)} bank accounts.")

    asset_payload = []
    excel_prices = {}
    for r in range(7, 16):
        name = str(ws_p.cell(r, 2).value).strip()
        ticker_gf = str(ws_p.cell(r, 3).value or "").strip()
        live_p = ws_p.cell(r, 5).value
        cfg = ASSET_CONFIG[name]
        asset_payload.append({
            "user_id": user_id,
            "name": name,
            "ticker_yahoo": cfg["yahoo"],
            "ticker_gf": ticker_gf,
            "asset_type": cfg["type"],
            "quote_currency": cfg["currency"],
            "status": "active",
        })
        if live_p is not None:
            excel_prices[name] = (float(live_p), cfg["currency"])

    assets_created = rest(
        "POST",
        "assets?on_conflict=user_id,name",
        asset_payload,
        token=token,
        prefer="resolution=merge-duplicates,return=representation",
    )
    asset_map = {a["name"]: a["id"] for a in assets_created}
    print(f"Upserted {len(asset_map)} assets.")

    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    prices_payload = []
    for name, (p_eur, curr) in excel_prices.items():
        prices_payload.append({
            "asset_id": asset_map[name],
            "user_id": user_id,
            "price_native": round(p_eur, 4),
            "currency": "EUR",
            "price_eur": round(p_eur, 4),
            "fx_rate_to_eur": 1.0,
            "updated_at": now_iso,
        })
    rest(
        "POST",
        "asset_prices?on_conflict=asset_id",
        prices_payload,
        token=token,
        prefer="resolution=merge-duplicates,return=minimal",
    )
    print(f"Seeded {len(prices_payload)} initial asset prices.")

    tx_rows = []
    for r in range(37, ws_p.max_row + 1):
        dt = ws_p.cell(r, 2).value
        aname = ws_p.cell(r, 3).value
        qty = ws_p.cell(r, 5).value
        unit_p = ws_p.cell(r, 6).value
        tot_p = ws_p.cell(r, 7).value
        tag = ws_p.cell(r, 8).value
        if dt is None or aname is None:
            continue
        aname_clean = str(aname).strip()
        aid = asset_map.get(aname_clean)
        if not aid:
            print(f"Warning: unknown asset '{aname_clean}' at row {r}")
            continue
        q_val = float(qty or 0)
        if q_val <= 0:
            # Row with 0 qty in Excel (like Apr 23 CBEF 0 qty) -> skip zero-quantity placeholder
            continue
        u_val = float(unit_p or 0)
        t_val = float(tot_p) if tot_p is not None else round(q_val * u_val, 4)
        date_str = dt.strftime("%Y-%m-%d") if isinstance(dt, (datetime.datetime, datetime.date)) else str(dt)[:10]
        tx_rows.append({
            "user_id": user_id,
            "asset_id": aid,
            "tx_date": date_str,
            "tx_type": "BUY",
            "tag": str(tag).strip() if tag else "Single Buy",
            "quantity": q_val,
            "unit_price_eur": round(u_val, 4),
            "total_amount_eur": round(t_val, 4),
            "notes": None,
        })

    for i in range(0, len(tx_rows), 100):
        rest("POST", "asset_transactions", tx_rows[i:i+100], token=token, prefer="return=minimal")
    print(f"Imported {len(tx_rows)} asset transactions.")

    # PAC Plans (rows 28..31)
    pac_name_aliases = {
        "Core MSCI EMI IMI USD": "iShares Core MSCI EMI IMI USD",
    }
    pac_rows = []
    for r in range(28, 32):
        raw_name = str(ws_p.cell(r, 2).value or "").strip()
        mapped_name = pac_name_aliases.get(raw_name, raw_name)
        aid = asset_map.get(mapped_name)
        amt = ws_p.cell(r, 4).value
        note = ws_p.cell(r, 7).value
        if aid and amt:
            pac_rows.append({
                "user_id": user_id,
                "asset_id": aid,
                "monthly_amount_eur": round(float(amt), 2),
                "frequency": "Mensile",
                "execution_day": 23,
                "broker_note": str(note).strip() if note else None,
                "is_active": True,
            })
    rest(
        "POST",
        "pac_plans?on_conflict=user_id,asset_id",
        pac_rows,
        token=token,
        prefer="resolution=merge-duplicates,return=minimal",
    )
    print(f"Imported {len(pac_rows)} PAC plans.")

    # 5. Monthly Snapshots from 📅 NW Mensile (Apr-Oct 2026 -> cols F..L -> 6..12)
    ws_nw = wb["📅 NW Mensile"]
    snapshots_payload = []
    for m_num, col in [(4, 6), (5, 7), (6, 8), (7, 9), (8, 10), (9, 11), (10, 12)]:
        tot_nw = ws_nw.cell(14, col).value
        liq = ws_nw.cell(13, col).value
        if not tot_nw or float(tot_nw) <= 0:
            continue
        asset_vals = {}
        asset_prices = {}
        inv_sum = 0.0
        for r in range(4, 13):
            aname = str(ws_nw.cell(r, 1).value).strip()
            val = ws_nw.cell(r, col).value
            if val is not None:
                asset_vals[aname] = round(float(val), 2)
                inv_sum += float(val)
        for r in range(18, 27):
            aname = str(ws_nw.cell(r, 1).value).strip()
            pval = ws_nw.cell(r, col).value
            if pval is not None:
                asset_prices[aname] = round(float(pval), 4)
        snapshots_payload.append({
            "user_id": user_id,
            "snapshot_month": f"2026-{m_num:02d}-01",
            "total_nw_eur": round(float(tot_nw), 2),
            "total_liquidity_eur": round(float(liq or 0), 2),
            "total_investments_eur": round(inv_sum, 2),
            "total_invested_cost_eur": 0,
            "details_json": {"asset_values": asset_vals, "asset_prices": asset_prices},
        })
    rest(
        "POST",
        "monthly_snapshots?on_conflict=user_id,snapshot_month",
        snapshots_payload,
        token=token,
        prefer="resolution=merge-duplicates,return=minimal",
    )
    print(f"Imported {len(snapshots_payload)} monthly snapshots.")
    print("Migration completed successfully!")


if __name__ == "__main__":
    main()
