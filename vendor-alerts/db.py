"""SQLite database layer for Watch WA Spend Vendor Alerts (Version 1)."""

import json
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).parent / "wws_alerts.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS vendor_profiles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                company TEXT NOT NULL,
                contact_name TEXT,
                email TEXT NOT NULL,
                delivery_frequency TEXT NOT NULL DEFAULT 'immediate',
                keywords_json TEXT NOT NULL DEFAULT '[]',
                categories_json TEXT NOT NULL DEFAULT '[]',
                agencies_json TEXT NOT NULL DEFAULT '["All agencies"]',
                procurement_methods_json TEXT NOT NULL DEFAULT '[]',
                min_contract_value REAL NOT NULL DEFAULT 0,
                max_contract_value REAL,
                min_annual_spend REAL NOT NULL DEFAULT 0,
                triggers_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS contracts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                contract_number TEXT UNIQUE NOT NULL,
                vendor_name TEXT NOT NULL,
                agency TEXT NOT NULL,
                category TEXT NOT NULL,
                procurement_method TEXT NOT NULL,
                purpose TEXT NOT NULL,
                original_value REAL NOT NULL DEFAULT 0,
                current_value REAL NOT NULL DEFAULT 0,
                amendment_pct REAL NOT NULL DEFAULT 0,
                paid_to_date REAL NOT NULL DEFAULT 0,
                start_date TEXT,
                end_date TEXT,
                is_climate_award INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS sent_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL,
                contract_number TEXT NOT NULL,
                trigger_type TEXT NOT NULL,
                subject TEXT NOT NULL,
                body TEXT NOT NULL,
                sent_at TEXT NOT NULL DEFAULT (datetime('now')),
                UNIQUE(profile_id, contract_number, trigger_type),
                FOREIGN KEY(profile_id) REFERENCES vendor_profiles(id) ON DELETE CASCADE
            );
            """
        )


def list_profiles() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM vendor_profiles ORDER BY id DESC"
        ).fetchall()
    return [_row_to_profile(r) for r in rows]


def save_profile(payload: dict) -> dict:
    v = payload.get("vendor", {})
    f = payload.get("filters", {})
    t = payload.get("thresholds", {})
    tr = payload.get("triggers", {})

    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO vendor_profiles (
                company, contact_name, email, delivery_frequency,
                keywords_json, categories_json, agencies_json,
                procurement_methods_json, min_contract_value,
                max_contract_value, min_annual_spend, triggers_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                v.get("company", "(Unnamed Vendor)"),
                v.get("contactName", ""),
                v.get("email", ""),
                v.get("deliveryFrequency", "immediate"),
                json.dumps(f.get("keywords", [])),
                json.dumps(f.get("spendingCategories", [])),
                json.dumps(f.get("targetAgencies", ["All agencies"])),
                json.dumps(f.get("procurementMethods", [])),
                float(t.get("minContractValue") or 0),
                float(t["maxContractValue"]) if t.get("maxContractValue") is not None else None,
                float(t.get("minAnnualAgencySpend") or 0),
                json.dumps(tr),
            ),
        )
        row = conn.execute(
            "SELECT * FROM vendor_profiles WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
    return _row_to_profile(row)


def delete_profile(profile_id: int) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM vendor_profiles WHERE id = ?", (profile_id,))


def _row_to_profile(r: sqlite3.Row) -> dict:
    return {
        "id": r["id"],
        "createdAt": r["created_at"],
        "vendor": {
            "company": r["company"],
            "contactName": r["contact_name"],
            "email": r["email"],
            "deliveryFrequency": r["delivery_frequency"],
        },
        "filters": {
            "keywords": json.loads(r["keywords_json"]),
            "spendingCategories": json.loads(r["categories_json"]),
            "targetAgencies": json.loads(r["agencies_json"]),
            "procurementMethods": json.loads(r["procurement_methods_json"]),
        },
        "thresholds": {
            "minContractValue": r["min_contract_value"],
            "maxContractValue": r["max_contract_value"],
            "minAnnualAgencySpend": r["min_annual_spend"],
        },
        "triggers": json.loads(r["triggers_json"]),
    }
