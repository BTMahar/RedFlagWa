"""Matching engine for Watch WA Spend Vendor Alerts (Version 1)."""

from datetime import date, datetime
from db import get_conn, list_profiles


def _months_until(end_date_str: str, today: date) -> float | None:
    if not end_date_str:
        return None
    try:
        end_dt = datetime.strptime(end_date_str, "%Y-%m-%d").date()
    except ValueError:
        return None
    return (end_dt - today).days / 30.4375


def _matches_profile(contract: dict, profile: dict) -> bool:
    f = profile["filters"]
    t = profile["thresholds"]

    # Dollar size checks
    val = max(contract["current_value"], contract["paid_to_date"])
    if val < (t.get("minContractValue") or 0):
        return False
    if t.get("maxContractValue") is not None and val > t["maxContractValue"]:
        return False

    # Agency filter
    agencies = [a.lower() for a in f.get("targetAgencies", [])]
    if agencies and "all agencies" not in agencies:
        if contract["agency"].lower() not in agencies:
            return False

    # Category filter
    cats = f.get("spendingCategories", [])
    if cats and contract["category"] not in cats:
        return False

    # Procurement method filter
    procs = f.get("procurementMethods", [])
    if procs and contract["procurement_method"] not in procs:
        return False

    # Keyword match (plain-English OR match across purpose, vendor, agency)
    kws = [k.lower() for k in f.get("keywords", []) if k.strip()]
    if kws:
        haystack = f"{contract['purpose']} {contract['vendor_name']} {contract['agency']} {contract['category']}".lower()
        if not any(kw in haystack for kw in kws):
            return False

    return True


def _detect_triggers(contract: dict, profile: dict, today: date) -> list[tuple[str, str]]:
    tr = profile.get("triggers", {})
    reasons: list[tuple[str, str]] = []

    exp = tr.get("expiringContracts", {})
    if exp.get("enabled"):
        months = _months_until(contract["end_date"], today)
        lead = float(exp.get("leadMonths") or 6)
        if months is not None and 0 <= months <= lead:
            reasons.append(
                (
                    "expiring_contract",
                    f"Contract ends {contract['end_date']} (~{months:.1f} months left)",
                )
            )

    amd = tr.get("contractAmendments", {})
    if amd.get("enabled"):
        min_pct = float(amd.get("minIncreasePercent") or 20)
        if contract["amendment_pct"] >= min_pct:
            reasons.append(
                (
                    "amendment_growth",
                    f"Amended +{contract['amendment_pct']:.1f}% above original value",
                )
            )

    new_aw = tr.get("newAwards", {})
    if new_aw.get("enabled"):
        min_pay = float(new_aw.get("minPaymentAmount") or 100000)
        if contract["paid_to_date"] >= min_pay:
            reasons.append(
                (
                    "major_payout",
                    f"${contract['paid_to_date']:,.0f} paid to date",
                )
            )

    if tr.get("offContractAndMasterSales") and contract["procurement_method"] in (
        "No-Contract Payments",
        "DES Master Contract",
    ):
        reasons.append(
            ("off_or_master", f"Procurement type: {contract['procurement_method']}")
        )

    if tr.get("climateCommitmentActAwards") and contract["is_climate_award"]:
        reasons.append(("climate_award", "Climate Commitment Act (CCA) award"))

    return reasons


def run_matching(today: date | None = None) -> list[dict]:
    """Match all saved vendor profiles against contracts and log new alerts."""
    today = today or date.today()
    profiles = list_profiles()
    if not profiles:
        return []

    new_alerts: list[dict] = []
    with get_conn() as conn:
        contracts = [
            dict(r) for r in conn.execute("SELECT * FROM contracts").fetchall()
        ]

        for profile in profiles:
            for c in contracts:
                if not _matches_profile(c, profile):
                    continue
                triggers = _detect_triggers(c, profile, today)
                for trigger_type, reason in triggers:
                    subject = (
                        f"WA Opportunity Alert: {c['agency']} — {c['vendor_name']} ({c['contract_number']})"
                    )
                    body = (
                        f"Hi {profile['vendor'].get('contactName') or 'there'},\n\n"
                        f"A Washington State record matched your alert profile for {profile['vendor']['company']}:\n\n"
                        f"• Trigger: {reason}\n"
                        f"• Agency: {c['agency']}\n"
                        f"• Incumbent / Payee: {c['vendor_name']}\n"
                        f"• Contract #: {c['contract_number']} ({c['procurement_method']})\n"
                        f"• Purpose: {c['purpose']}\n"
                        f"• Contract Value: ${c['current_value']:,.0f} | Paid to Date: ${c['paid_to_date']:,.0f}\n"
                        f"• End Date: {c['end_date'] or 'N/A'}\n\n"
                        f"Powered by Watch WA Spend • Updated automatically as Washington publishes new data."
                    )
                    cur = conn.execute(
                        """
                        INSERT OR IGNORE INTO sent_alerts (
                            profile_id, contract_number, trigger_type, subject, body
                        ) VALUES (?, ?, ?, ?, ?)
                        """,
                        (profile["id"], c["contract_number"], trigger_type, subject, body),
                    )
                    if cur.rowcount > 0:
                        new_alerts.append(
                            {
                                "profileId": profile["id"],
                                "company": profile["vendor"]["company"],
                                "toEmail": profile["vendor"]["email"],
                                "contractNumber": c["contract_number"],
                                "triggerType": trigger_type,
                                "subject": subject,
                                "body": body,
                            }
                        )
    return new_alerts


def list_sent_alerts() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT a.*, p.company, p.email
            FROM sent_alerts a
            JOIN vendor_profiles p ON p.id = a.profile_id
            ORDER BY a.id DESC
            LIMIT 50
            """
        ).fetchall()
    return [dict(r) for r in rows]
