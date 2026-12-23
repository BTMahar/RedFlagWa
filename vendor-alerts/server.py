"""Lightweight HTTP server + REST API for Watch WA Spend Vendor Alerts (Version 1)."""

import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from db import delete_profile, init_db, list_profiles, save_profile
from ingest import seed_sample_data
from matcher import list_sent_alerts, run_matching

ROOT = Path(__file__).parent


class AlertHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _send_json(self, data: object, status: int = 200) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if not length:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/profiles":
            self._send_json({"profiles": list_profiles()})
            return
        if parsed.path == "/api/alerts":
            self._send_json({"alerts": list_sent_alerts()})
            return
        super().do_GET()

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/profiles":
            profile = save_profile(self._read_json())
            self._send_json({"profile": profile}, status=201)
            return
        if parsed.path == "/api/run-match":
            new_alerts = run_matching()
            self._send_json({"newAlerts": new_alerts, "alerts": list_sent_alerts()})
            return
        if parsed.path == "/api/seed":
            count = seed_sample_data()
            self._send_json({"seeded": count})
            return
        self._send_json({"error": "Not found"}, status=404)

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/profiles/"):
            try:
                pid = int(parsed.path.rsplit("/", 1)[-1])
                delete_profile(pid)
                self._send_json({"deleted": pid})
            except ValueError:
                self._send_json({"error": "Invalid profile ID"}, status=400)
            return
        self._send_json({"error": "Not found"}, status=404)


def main(port: int = 8765) -> None:
    init_db()
    seed_sample_data()
    server = ThreadingHTTPServer(("127.0.0.1", port), AlertHandler)
    print(f"Watch WA Spend Vendor Alerts v1 running at http://127.0.0.1:{port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
