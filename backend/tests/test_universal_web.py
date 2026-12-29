import unittest

from backend.universal_web import (
    UniversalWebError,
    _DuckDuckGoParser,
    _ReadablePageParser,
    _filter_relevant_results,
    _select_relevant_excerpt,
    validate_public_url,
)


class UniversalWebTests(unittest.TestCase):
    def test_blocks_local_and_private_urls(self) -> None:
        for bad in [
            "http://localhost:8000",
            "http://127.0.0.1/secret",
            "http://192.168.1.10",
            "http://10.0.0.1",
            "file:///etc/passwd",
        ]:
            with self.assertRaises(UniversalWebError):
                validate_public_url(bad)

    def test_normalizes_public_domain(self) -> None:
        self.assertEqual(
            validate_public_url("example.org/info"),
            "https://example.org/info",
        )

    def test_parses_duckduckgo_html_results(self) -> None:
        html = """
        <div class="result">
          <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.gov.in%2Fscheme">Example Scheme</a>
          <a class="result__snippet">Public scholarship portal details.</a>
        </div>
        """
        parser = _DuckDuckGoParser()
        parser.feed(html)
        parser.close()
        self.assertEqual(len(parser.results), 1)
        self.assertEqual(parser.results[0]["url"], "https://example.gov.in/scheme")
        self.assertEqual(parser.results[0]["title"], "Example Scheme")

    def test_extracts_relevant_excerpt_and_links(self) -> None:
        html = """
        <html><head><title>Scholarship Hub</title></head>
        <body>
          <script>alert("ignore me")</script>
          <p>Welcome to the portal. Applications for the national scholarship close on October 31.</p>
          <a href="/apply">How to apply</a>
        </body></html>
        """
        parser = _ReadablePageParser("https://example.gov.in/")
        parser.feed(html)
        parser.close()
        self.assertEqual(parser.title, "Scholarship Hub")
        excerpt = _select_relevant_excerpt(parser.text, "scholarship deadline")
        self.assertIn("national scholarship", excerpt.lower())
        self.assertEqual(parser.links[0]["url"], "https://example.gov.in/apply")

    def test_filters_out_irrelevant_wikipedia_hits(self) -> None:
        results = [
            {
                "title": "Graduate Aptitude Test in Engineering",
                "url": "https://en.wikipedia.org/wiki/GATE",
                "snippet": "National level exam conducted by IISc and IITs.",
            },
            {
                "title": "Union Public Service Commission (UPSC)",
                "url": "https://en.wikipedia.org/wiki/UPSC",
                "snippet": "UPSC conducts the Civil Services Examination annually.",
            },
        ]
        filtered = _filter_relevant_results("UPsc ka form kab bhar sakte ahi", results)
        self.assertEqual(len(filtered), 1)
        self.assertIn("UPSC", filtered[0]["title"])


if __name__ == "__main__":
    unittest.main()
