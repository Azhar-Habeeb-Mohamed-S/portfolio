"""Regression checks for HTML processing in deployment scripts."""

from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parent.parent


class BuildCheckTests(unittest.TestCase):
    def test_removed_widget_cannot_join_script_tag_fragments(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "index.html").write_text(
                '<html><body><scr<script src="https://unpkg.com/'
                '@elevenlabs/convai-widget-embed" async></script>'
                'ipt>alert(1)</script></body></html>',
                encoding="utf-8",
            )
            for name in (
                "styles.css",
                "fonts.css",
                "script.js",
                "supabase-config.js",
                "elevenlabs-loader.js",
            ):
                (root / name).write_text("", encoding="utf-8")
            for name in ("fonts", "images"):
                (root / name).mkdir()
            subprocess.run(
                ["node", str(ROOT / "scripts/build-vercel.js")],
                cwd=root,
                check=True,
                capture_output=True,
                text=True,
            )
            result = (root / "dist" / "index.html").read_text(encoding="utf-8")
            self.assertNotIn("<script>alert(1)</script>", result)
            self.assertIn('src="elevenlabs-loader.js"', result)

    def test_removed_comment_cannot_complete_config_script_name(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "index.html").write_text(
                '<button class="like-button"><span class="like-count"></span></button>'
                '<script src="supabase-confi<!-- -->g.js"></script>'
                '<script src="script.js"></script>',
                encoding="utf-8",
            )
            for name in ("supabase-config.js", "script.js"):
                (root / name).write_text("", encoding="utf-8")
            result = subprocess.run(
                ["node", str(ROOT / "scripts/check-likes.js"), str(root)],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("index.html does not load supabase-config.js", result.stderr)


if __name__ == "__main__":
    unittest.main()
