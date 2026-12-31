import unittest
from unittest import mock
import urllib.request

from meowscan.checks.secrets import redact_secrets
from meowscan.github_download import (
    GithubDownloadError,
    _ValidatedRedirectHandler,
    _is_public_address,
    validate_github_url,
)
import socket


class GithubUrlValidationTests(unittest.TestCase):
    def test_accepts_github_release_asset_urls(self):
        parsed = validate_github_url("https://github.com/owner/repo/releases/download/v1.0/app-release.apk")
        self.assertEqual(parsed.hostname, "github.com")
        parsed = validate_github_url("https://release-assets.githubusercontent.com/github-release-assets/1?X-Amz-Signature=abc")
        self.assertEqual(parsed.hostname, "release-assets.githubusercontent.com")

    def test_rejects_unsafe_urls(self):
        cases = {
            "http://github.com/o/r/releases/download/v1/a.apk": "https",
            "https://evil.example.com/a.apk": "not an allowed",
            "https://github.com.evil.com/a.apk": "not an allowed",
            "https://user:pw@github.com/o/r/releases/download/v1/a.apk": "credentials",
            "https://github.com:8443/o/r/releases/download/v1/a.apk": "port",
            "https://github.com:bad/a.apk": "invalid port",
            "https://github.com": "path",
            "file:///etc/passwd": "https",
            "https://127.0.0.1/a.apk": "not an allowed",
            "https://[::1]/a.apk": "not an allowed",
            "": "https",
            None: "https",
        }
        for url, fragment in cases.items():
            with self.subTest(url=url):
                with self.assertRaises(GithubDownloadError) as context:
                    validate_github_url(url)
                self.assertIn(fragment, str(context.exception).lower())

    def test_non_public_addresses_rejected(self):
        self.assertFalse(_is_public_address("10.0.0.1", socket.AF_INET))
        self.assertFalse(_is_public_address("127.0.0.1", socket.AF_INET))
        self.assertFalse(_is_public_address("169.254.169.254", socket.AF_INET))
        self.assertFalse(_is_public_address("0.0.0.0", socket.AF_INET))
        self.assertFalse(_is_public_address("::1", socket.AF_INET6))
        self.assertFalse(_is_public_address("::ffff:10.0.0.1", socket.AF_INET6))
        self.assertFalse(_is_public_address("fe80::1", socket.AF_INET6))
        self.assertTrue(_is_public_address("140.82.112.3", socket.AF_INET))
        self.assertTrue(_is_public_address("2606:50c0:8000::153", socket.AF_INET6))

    def test_redirect_targets_are_revalidated(self):
        handler = _ValidatedRedirectHandler()
        request = urllib.request.Request("https://github.com/o/r/releases/download/v1/a.apk")
        with mock.patch("meowscan.github_download._resolve_public_host") as resolve:
            redirected = handler.redirect_request(
                request, None, 302, "Found", {},
                "https://release-assets.githubusercontent.com/github-release-assets/1?sig=abc",
            )
            self.assertEqual(redirected.full_url, "https://release-assets.githubusercontent.com/github-release-assets/1?sig=abc")
            resolve.assert_called_once_with("release-assets.githubusercontent.com")

        for unsafe in (
            "http://release-assets.githubusercontent.com/x",
            "https://169.254.169.254/latest/meta-data/",
            "https://github.com@evil.example.com/a.apk",
            "https://evil.example.com/a.apk",
        ):
            with self.subTest(target=unsafe):
                with mock.patch("meowscan.github_download._resolve_public_host") as resolve:
                    with self.assertRaises(GithubDownloadError):
                        handler.redirect_request(request, None, 302, "Found", {}, unsafe)
                    resolve.assert_not_called()

    def test_redirect_to_private_resolution_is_blocked(self):
        handler = _ValidatedRedirectHandler()
        request = urllib.request.Request("https://github.com/o/r/releases/download/v1/a.apk")
        with mock.patch("meowscan.github_download._resolve_public_host", side_effect=GithubDownloadError("private")):
            with self.assertRaises(GithubDownloadError):
                handler.redirect_request(
                    request, None, 302, "Found", {},
                    "https://objects.githubusercontent.com/github-production-release-asset/1",
                )


class OutboundRedactionTests(unittest.TestCase):
    def test_secret_like_substrings_are_scrubbed_before_leaving_the_scanner(self):
        aws_key = "AKIA" + "Q7ZP3X9WLN2R4T6E"
        github_token = "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"
        text = (
            f"connect postgres://app:{github_token}@db.internal:5432/prod?sslmode=require "
            f"key={aws_key} class=Lcom/example/Foo;->loadClass"
        )
        scrubbed = redact_secrets(text)
        self.assertNotIn(aws_key, scrubbed)
        self.assertNotIn(github_token, scrubbed)
        self.assertNotIn("db.internal:5432", scrubbed)
        self.assertIn("[REDACTED]", scrubbed)
        self.assertIn("Lcom/example/Foo;->loadClass", scrubbed)

    def test_ordinary_evidence_is_untouched(self):
        text = "Ldalvik/system/DexClassLoader;->loadClass content://sms/ inbox android.permission.READ_SMS"
        self.assertEqual(redact_secrets(text), text)

    def test_private_key_blocks_are_scrubbed(self):
        text = "signing config: -----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----\nnext=Lcom/Foo;"
        scrubbed = redact_secrets(text)
        self.assertNotIn("MIIEow", scrubbed)
        self.assertNotIn("PRIVATE KEY-----", scrubbed)
        self.assertIn("[REDACTED PRIVATE KEY]", scrubbed)
        self.assertTrue(scrubbed.endswith("next=Lcom/Foo;"))

    def test_truncated_private_key_header_hides_the_rest_of_the_string(self):
        text = "-----BEGIN PRIVATE KEY-----\nMIIEowABCwithoutAnEndMarker"
        self.assertEqual(redact_secrets(text), "[REDACTED PRIVATE KEY]")


if __name__ == "__main__":
    unittest.main()
