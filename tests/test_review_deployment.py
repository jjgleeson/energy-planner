"""Regression: the upgrade must actually deploy the review, not just package it."""
from pathlib import Path
import tempfile,unittest,sys,shutil
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'ops'))
from install_update import overlay_public,verify_public_scripts
class ReviewDeployment(unittest.TestCase):
    def test_existing_install_without_review_assets(self):
        with tempfile.TemporaryDirectory() as d:
            web=Path(d)/'installed'
            shutil.copytree(ROOT/'public',web,ignore=shutil.ignore_patterns('configuration-review*.js','__pycache__'))
            self.assertFalse((web/'configuration-review.js').exists())
            with self.assertRaisesRegex(RuntimeError,'Missing public script configuration-review-engine.js'):
                verify_public_scripts(web)
            overlay_public(ROOT,web)
            for name in ('configuration-review-engine.js','configuration-review.js'):
                self.assertEqual((web/name).read_bytes(),(ROOT/'public'/name).read_bytes())
            self.assertIn('reviewFallback',(web/'workspace.js').read_text())
            verify_public_scripts(web)
            (web/'configuration-review.js').unlink()
            with self.assertRaisesRegex(RuntimeError,'Missing public script configuration-review.js'):
                verify_public_scripts(web)


    def test_ui_changes_overlay_stale_existing_files(self):
        with tempfile.TemporaryDirectory() as d:
            web=Path(d)/'installed'
            shutil.copytree(ROOT/'public',web,ignore=shutil.ignore_patterns('__pycache__'))
            changed=('dashboard.php','daily-dashboard.html','workspace.css','categories.js','configuration-review.js','documentation.html','version.js','context-help.js','context-help.css','profile.php')
            for n in changed:(web/n).write_text('old release')
            overlay_public(ROOT,web)
            for n in changed:self.assertEqual((web/n).read_bytes(),(ROOT/'public'/n).read_bytes())

    def test_landing_assets_are_deployed(self):
        with tempfile.TemporaryDirectory() as d:
            web=Path(d)/'installed'
            shutil.copytree(ROOT/'public',web,ignore=shutil.ignore_patterns('landing-live-*.png','__pycache__'))
            (web/'landing-house.webp').write_text('old hero')
            with self.assertRaisesRegex(RuntimeError,'Missing landing page image landing-live-en.png'):
                verify_public_scripts(web)
            overlay_public(ROOT,web)
            for n in ('landing-house.webp','landing-live-en.png','landing-live-sv.png','getting-started-en-4.png','getting-started-sv-4.png'):
                self.assertEqual((web/n).read_bytes(),(ROOT/'public'/n).read_bytes())
            verify_public_scripts(web)
