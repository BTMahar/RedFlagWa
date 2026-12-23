"""Data ingestion for Watch WA Spend Vendor Alerts (sample WA data + CSV import)."""

import csv
from pathlib import Path
from db import get_conn, init_db

SAMPLE_CONTRACTS = [
    {
        "contract_number": "DES-2022-0418",
        "vendor_name": "Pacific Northwest Fiber Corp",
        "agency": "WaTech",
        "category": "IT & Telecom",
        "procurement_method": "Competitive Bid",
        "purpose": "Statewide core network infrastructure, firewall modernization, and managed SD-WAN",
        "original_value": 1000000,
        "current_value": 1250000,
        "amendment_pct": 25.0,
        "paid_to_date": 980000,
        "start_date": "2022-06-01",
        "end_date": "2027-05-15",
        "is_climate_award": 0,
    },
    {
        "contract_number": "DSHS-2024-1102",
        "vendor_name": "Evergreen Cloud Partners LLC",
        "agency": "DSHS",
        "category": "IT & Telecom",
        "procurement_method": "DES Master Contract",
        "purpose": "Cloud migration, identity management, and legacy AFRS reporting integration",
        "original_value": 600000,
        "current_value": 840000,
        "amendment_pct": 40.0,
        "paid_to_date": 790000,
        "start_date": "2024-03-01",
        "end_date": "2027-04-01",
        "is_climate_award": 0,
    },
    {
        "contract_number": "NOCONTRACT-WSDOT-889",
        "vendor_name": "Cascade Highway Systems",
        "agency": "WSDOT",
        "category": "IT & Telecom",
        "procurement_method": "No-Contract Payments",
        "purpose": "Uncontracted traffic telemetry and network hardware maintenance payments",
        "original_value": 0,
        "current_value": 185000,
        "amendment_pct": 0.0,
        "paid_to_date": 185000,
        "start_date": "2026-09-01",
        "end_date": "2026-12-15",
        "is_climate_award": 0,
    },
    {
        "contract_number": "ECY-CCA-2025-077",
        "vendor_name": "Olympic Clean Grid Co",
        "agency": "Ecology",
        "category": "Environment & Clean Energy",
        "procurement_method": "Non-Competitive / Sole Source",
        "purpose": "Climate Commitment Act zero-emission fleet charging and grid resilience",
        "original_value": 2400000,
        "current_value": 2400000,
        "amendment_pct": 0.0,
        "paid_to_date": 910000,
        "start_date": "2025-08-01",
        "end_date": "2027-06-30",
        "is_climate_award": 1,
    },
    {
        "contract_number": "WSDOT-2023-3390",
        "vendor_name": "Puget Sound Paving & Civil",
        "agency": "WSDOT",
        "category": "Construction & Engineering",
        "procurement_method": "Competitive Bid",
        "purpose": "I-5 corridor asphalt resurfacing and stormwater culvert replacement",
        "original_value": 3200000,
        "current_value": 4100000,
        "amendment_pct": 28.1,
        "paid_to_date": 3750000,
        "start_date": "2023-05-01",
        "end_date": "2027-03-31",
        "is_climate_award": 0,
    },
]


def seed_sample_data() -> int:
    init_db()
    inserted = 0
    with get_conn() as conn:
        for c in SAMPLE_CONTRACTS:
            conn.execute(
                """
                INSERT INTO contracts (
                    contract_number, vendor_name, agency, category,
                    procurement_method, purpose, original_value,
                    current_value, amendment_pct, paid_to_date,
                    start_date, end_date, is_climate_award, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
                ON CONFLICT(contract_number) DO UPDATE SET
                    current_value=excluded.current_value,
                    amendment_pct=excluded.amendment_pct,
                    paid_to_date=excluded.paid_to_date,
                    end_date=excluded.end_date,
                    updated_at=datetime('now')
                """,
                (
                    c["contract_number"],
                    c["vendor_name"],
                    c["agency"],
                    c["category"],
                    c["procurement_method"],
                    c["purpose"],
                    c["original_value"],
                    c["current_value"],
                    c["amendment_pct"],
                    c["paid_to_date"],
                    c["start_date"],
                    c["end_date"],
                    c["is_climate_award"],
                ),
            )
            inserted += 1
    return inserted


def import_csv(csv_path: str) -> int:
    init_db()
    path = Path(csv_path)
    count = 0
    with path.open("r", encoding="utf-8-sig", newline="") as f, get_conn() as conn:
        reader = csv.DictReader(f)
        for row in reader:
            conn.execute(
                """
                INSERT INTO contracts (
                    contract_number, vendor_name, agency, category,
                    procurement_method, purpose, original_value,
                    current_value, amendment_pct, paid_to_date,
                    start_date, end_date, is_climate_award, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
                ON CONFLICT(contract_number) DO UPDATE SET
                    current_value=excluded.current_value,
                    amendment_pct=excluded.amendment_pct,
                    paid_to_date=excluded.paid_to_date,
                    end_date=excluded.end_date,
                    updated_at=datetime('now')
                """,
                (
                    row["contract_number"],
                    row["vendor_name"],
                    row["agency"],
                    row.get("category", "Consulting & Professional Services"),
                    row.get("procurement_method", "Competitive Bid"),
                    row.get("purpose", ""),
                    float(row.get("original_value") or 0),
                    float(row.get("current_value") or 0),
                    float(row.get("amendment_pct") or 0),
                    float(row.get("paid_to_date") or 0),
                    row.get("start_date", ""),
                    row.get("end_date", ""),
                    int(row.get("is_climate_award") or 0),
                ),
            )
            count += 1
    return count


if __name__ == "__main__":
    n = seed_sample_data()
    print(f"Seeded {n} Washington contract/payment records.")
