"""Regression checks for the semantic lists in the info section."""

from html.parser import HTMLParser
from pathlib import Path
import unittest


class InfoGroups(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.groups = []
        self.group = None
        self.heading = None
        self.item = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "section" and "info__group" in attrs.get("class", "").split():
            self.group = {"heading": None, "lists": 0, "list_roles": [], "items": []}
            self.groups.append(self.group)
        elif self.group is not None:
            if tag == "h2":
                self.heading = []
            elif tag == "ul":
                self.group["lists"] += 1
                self.group["list_roles"].append(attrs.get("role"))
            elif tag == "li":
                self.item = []

    def handle_data(self, data):
        if self.heading is not None:
            self.heading.append(data)
        if self.item is not None:
            self.item.append(data)

    def handle_endtag(self, tag):
        if self.group is None:
            return
        if tag == "h2" and self.heading is not None:
            self.group["heading"] = " ".join("".join(self.heading).split())
            self.heading = None
        elif tag == "li" and self.item is not None:
            self.group["items"].append(" ".join("".join(self.item).split()))
            self.item = None
        elif tag == "section":
            self.group = None


class InfoListTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.parser = InfoGroups()
        cls.parser.feed(
            (Path(__file__).resolve().parent.parent / "index.html").read_text(encoding="utf-8")
        )

    def test_groups_have_headings_and_lists(self):
        self.assertEqual(
            [(group["heading"], group["lists"], len(group["items"])) for group in self.parser.groups],
            [
                ("Socials", 1, 6),
                ("Experiences", 1, 5),
                ("Recognitions", 1, 2),
                ("Credentials", 1, 7),
                ("Skills", 1, 7),
                ("Explorations", 1, 2),
                ("Communities", 1, 3),
                ("Podcasts", 1, 3),
            ],
        )

    def test_experience_dates_and_organizations_remain_grouped(self):
        items = self.parser.groups[1]["items"]
        for item, date, organization in zip(
            items,
            ("2023-Now", "2021-2023", "2019-2021", "2018-2019", "2016-2017"),
            ("Futur Labs", "Bureau Veritas", "Freelance", "Qima", "Grana"),
        ):
            self.assertTrue(item.startswith(date), item)
            self.assertTrue(item.endswith(organization), item)

    def test_markerless_lists_keep_explicit_safari_list_roles(self):
        for group in self.parser.groups:
            with self.subTest(group=group["heading"]):
                self.assertEqual(group["list_roles"], ["list"])


if __name__ == "__main__":
    unittest.main()
