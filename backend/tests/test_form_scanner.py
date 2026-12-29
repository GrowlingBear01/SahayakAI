import unittest

from backend.agents.base import RunResult
from backend.form_scanner import (
    compute_fill_verification,
    fill_form_with_tinyfish,
    parse_form_html,
    sanitize_fill_values,
)
from backend.universal_web import UniversalWebError, validate_public_url


class FakeTinyFishAgent:
    def __init__(self, result: RunResult) -> None:
        self.result = result
        self.calls: list[tuple[str, str]] = []

    async def run(self, url: str, goal: str) -> RunResult:
        self.calls.append((url, goal))
        return self.result


class FormScannerEdgeCaseTests(unittest.IsolatedAsyncioTestCase):
    def test_extracts_labels_types_required_and_options_while_skipping_secrets(self) -> None:
        html = """
        <html>
          <head><title>Scholarship Form</title></head>
          <body>
            <form action="/submit">
              <input type="hidden" name="csrf_token" value="abc" />
              <label for="fname">Full Name *</label>
              <input id="fname" name="full_name" type="text" required />
              <label>City <input name="city" type="text" /></label>
              <label for="age_input">Age</label>
              <input id="age_input" name="age" type="number" />
              <label for="pwd">Password</label>
              <input id="pwd" name="password" type="password" />
              <input name="otp_code" type="text" />
              <input name="card_cvv" type="text" />
              <label for="state_sel">State</label>
              <select id="state_sel" name="state" required>
                <option value="">Select</option>
                <option value="Bihar">Bihar</option>
                <option value="Delhi">Delhi</option>
              </select>
              <button type="submit">Submit</button>
            </form>
          </body>
        </html>
        """
        parsed = parse_form_html(html, "https://example.gov.in/form")
        fields = parsed["fields"]
        keys = [f["key"] for f in fields]
        self.assertEqual(keys, ["full_name", "city", "age", "state"])
        self.assertEqual(fields[0]["label"], "Full Name")
        self.assertEqual(fields[1]["label"], "City")
        self.assertTrue(fields[0]["required"])
        self.assertEqual(fields[2]["type"], "number")
        self.assertEqual(fields[3]["options"], ["Bihar", "Delhi"])

    def test_rejects_private_urls(self) -> None:
        with self.assertRaises(UniversalWebError):
            validate_public_url("http://127.0.0.1:8001/admin")

    def test_sanitize_drops_skipped_empty_and_sensitive_values(self) -> None:
        clean = sanitize_fill_values(
            {
                "full_name": "Ramesh Kumar",
                "city": "__skipped__",
                "notes": "   ",
                "password": "secret",
                "otp": "123456",
            }
        )
        self.assertEqual(clean, {"full_name": "Ramesh Kumar"})

    def test_compute_fill_verification_detects_matched_mismatch_and_missing(self) -> None:
        report = compute_fill_verification(
            {"full_name": "Ramesh", "age": "42", "state": "Bihar"},
            {"full_name": "ramesh", "age": "43"},
        )
        statuses = {item["key"]: item["status"] for item in report}
        self.assertEqual(
            statuses,
            {"full_name": "matched", "age": "mismatch", "state": "missing"},
        )

    async def test_phase3_fill_verified_and_never_submits(self) -> None:
        agent = FakeTinyFishAgent(
            RunResult(
                ok=True,
                run_id="r1",
                reported_fields={"full_name": "Ramesh Kumar", "state": "Bihar"},
                streaming_url="https://stream.tinyfish.ai/r1",
            )
        )
        res = await fill_form_with_tinyfish(
            "https://example.gov.in/form",
            {"full_name": "Ramesh Kumar", "state": "Bihar", "city": "__skipped__"},
            agent=agent,
        )
        self.assertEqual(res["status"], "filled_verified")
        self.assertIn("DO NOT click Submit", agent.calls[0][1])

    async def test_phase3_fill_stops_cleanly_on_captcha(self) -> None:
        agent = FakeTinyFishAgent(
            RunResult(
                ok=False,
                run_id="r2",
                needs_human="captcha",
            )
        )
        res = await fill_form_with_tinyfish(
            "https://example.gov.in/form",
            {"full_name": "Ramesh Kumar"},
            agent=agent,
        )
        self.assertEqual(res["status"], "needs_human")
        self.assertEqual(res["needs_human_kind"], "captcha")


if __name__ == "__main__":
    unittest.main()
