import unittest

from scripts.collect_rss import digest_entry, parse_feed, validate_public_feed_url


class CollectRssTests(unittest.TestCase):
    def test_rss_keeps_raw_fields_and_marks_missing_values(self):
        xml = b"""<?xml version="1.0"?>
        <rss version="2.0"><channel><item>
          <title>Information brute</title><description>Extrait fourni</description>
          <link>https://example.org/article</link><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
        </item></channel></rss>"""

        self.assertEqual(parse_feed(xml), [{
            "title": "Information brute",
            "excerpt": "Extrait fourni",
            "author": "Non communiqué",
            "source_date": "Tue, 01 Dec 2026 10:00:00 GMT",
            "origin_url": "https://example.org/article",
        }])

    def test_atom_supports_namespaces_and_truncates_long_excerpts(self):
        excerpt = "x" * 500
        xml = f"""<feed xmlns="http://www.w3.org/2005/Atom"><entry>
          <title>Entrée Atom</title><summary>{excerpt}</summary>
          <author><name>Auteur indiqué</name></author><updated>2026-12-01</updated>
          <link href="https://example.org/atom" rel="alternate"/>
        </entry></feed>""".encode()

        item = parse_feed(xml)[0]
        self.assertEqual(item["title"], "Entrée Atom")
        self.assertEqual(item["author"], "Auteur indiqué")
        self.assertEqual(item["source_date"], "2026-12-01")
        self.assertEqual(len(item["excerpt"]), 400)
        self.assertEqual(item["origin_url"], "https://example.org/atom")

    def test_deduplication_is_stable_and_keeps_source_concordance(self):
        first = digest_entry("source-a", "https://example.org/a#part", "Titre", "date", "Auteur")
        self.assertEqual(first, digest_entry("source-a", "https://example.org/a#other", "Autre titre", "autre date", "Autre auteur"))
        self.assertNotEqual(first, digest_entry("source-b", "https://example.org/a#part", "Titre", "date", "Auteur"))
        self.assertEqual(
            digest_entry("source-a", "Non communiqué", "Titre", "date", "Auteur"),
            digest_entry("source-a", "Non communiqué", "Titre", "date", "Auteur"),
        )

    def test_local_feed_addresses_are_rejected(self):
        for url in ("http://127.0.0.1/feed.xml", "http://localhost/feed.xml"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                validate_public_feed_url(url)


if __name__ == "__main__":
    unittest.main()
