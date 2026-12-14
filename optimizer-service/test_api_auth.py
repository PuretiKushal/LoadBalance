"""Unit tests for the optimizer's server-to-server authentication guard."""

import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from main import require_optimizer_key


class OptimizerAuthTests(unittest.TestCase):
    def test_missing_server_key_fails_closed(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(HTTPException) as raised:
                require_optimizer_key("anything")
        self.assertEqual(raised.exception.status_code, 503)

    def test_missing_or_invalid_client_key_is_rejected(self):
        with patch.dict(os.environ, {"OPTIMIZER_API_KEY": "expected-secret"}):
            for supplied in (None, "", "wrong-secret"):
                with self.subTest(supplied=supplied):
                    with self.assertRaises(HTTPException) as raised:
                        require_optimizer_key(supplied)
                    self.assertEqual(raised.exception.status_code, 401)

    def test_correct_key_is_accepted(self):
        with patch.dict(os.environ, {"OPTIMIZER_API_KEY": "expected-secret"}):
            self.assertIsNone(require_optimizer_key("expected-secret"))


if __name__ == "__main__":
    unittest.main()
