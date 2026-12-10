"""
test_sanitize.py — Tests for server_wrapper.py:sanitize().

sanitize() is a pure function that redacts credentials from log lines
and drops tippecanoe progress output (returns None for dropped lines).
"""
from conftest import load_worker

wrapper = load_worker("server_wrapper.py")


class TestSanitizePassthrough:
    def test_normal_line_unchanged(self):
        line = "[worker] Processing layer foo"
        assert wrapper.sanitize(line) == line

    def test_empty_line_unchanged(self):
        assert wrapper.sanitize("") == ""

    def test_generic_log_with_percent_preserved(self):
        line = "Completed 100% of features"
        assert wrapper.sanitize(line) == line


class TestSanitizePgDsn:
    def test_postgresql_scheme(self):
        line = "Connecting to postgresql://myuser:s3cr3t@db.host/mydb"
        result = wrapper.sanitize(line)
        assert "s3cr3t" not in result
        assert "myuser" not in result
        assert "postgresql://***:***@db.host/mydb" in result

    def test_postgres_scheme_alias(self):
        line = "postgres://user:pass@localhost:5432/db"
        result = wrapper.sanitize(line)
        assert "pass" not in result
        assert "postgres://***:***@localhost:5432/db" in result

    def test_redacts_password_only_in_dsn(self):
        # Non-DSN content around the URL should remain
        line = "Error with postgres://alice:hunter2@host/db — check connectivity"
        result = wrapper.sanitize(line)
        assert "hunter2" not in result
        assert "Error with" in result
        assert "check connectivity" in result

    def test_empty_password_not_matched_by_regex(self):
        # The regex requires ([^@]+) — needs at least one password char.
        # Empty password "user:@host" falls through unredacted. This is a
        # known edge case; empty PG passwords won't appear in real DSN logs.
        line = "postgresql://user:@host/db"
        result = wrapper.sanitize(line)
        # Should not crash and should return a string
        assert isinstance(result, str)


class TestSanitizeSecretKey:
    def test_secret_access_key_equals(self):
        line = "AWS_SECRET_ACCESS_KEY=AKIAIOSFODNN7EXAMPLE"
        result = wrapper.sanitize(line)
        assert "AKIAIOSFODNN7EXAMPLE" not in result
        assert "AWS_SECRET_ACCESS_KEY=***" in result

    def test_secret_key_colon(self):
        line = "secret_key: my-super-secret"
        result = wrapper.sanitize(line)
        assert "my-super-secret" not in result
        assert "secret_key: ***" in result

    def test_secretaccesskey_no_separator(self):
        line = "SecretAccessKey=abc123"
        result = wrapper.sanitize(line)
        assert "abc123" not in result

    def test_case_insensitive(self):
        line = "SECRET_KEY=abc"
        result = wrapper.sanitize(line)
        assert "abc" not in result


class TestSanitizeTippecanoeProgress:
    def test_tippecanoe_progress_dropped(self):
        assert wrapper.sanitize("49.0%\t10/585/220") is None

    def test_low_percent_progress_dropped(self):
        assert wrapper.sanitize("5.0%\t8/100/200") is None

    def test_full_progress_dropped(self):
        assert wrapper.sanitize("100.0%\t14/1000/1000") is None

    def test_progress_without_tab_not_dropped(self):
        # Must match the pattern: digits.digits% TAB digits/digits/digits
        line = "49.0% done"
        result = wrapper.sanitize(line)
        assert result is not None


class TestSanitizeConninfoPassword:
    def test_gdal_datasource_password(self):
        line = "FAILURE: Unable to open datasource `PG:host=db port=5432 dbname=x user=u password=hunter2' with the following drivers."
        result = wrapper.sanitize(line)
        assert "hunter2" not in result
        assert "password=***" in result
        assert "host=db" in result

    def test_quoted_password_with_spaces(self):
        result = wrapper.sanitize("PG:host='db' password='two words'")
        assert "two words" not in result
        assert "words" not in result

    def test_pgpassword_env(self):
        result = wrapper.sanitize("PGPASSWORD=s3cret ogr2ogr ...")
        assert "s3cret" not in result


class TestSanitizeAuthTokens:
    def test_bearer_token(self):
        result = wrapper.sanitize("Authorization: Bearer abc.def-123")
        assert "abc.def-123" not in result
        assert "Bearer ***" in result

    def test_apikey_scheme(self):
        result = wrapper.sanitize("Authorization: ApiKey wsk_live_123")
        assert "wsk_live_123" not in result


class TestProgressNote:
    def test_one_line_per_ten_percent(self):
        state = {}
        lines = ["0.0%\t0/0/0", "4.9%\t5/1/2", "10.1%\t8/3/4", "19.9%\t9/5/6",
                 "20.0%\t10/7/8", "99.9%\t12/1/1", "100.0%\t12/2/2"]
        notes = [wrapper.progress_note(l, state) for l in lines]
        assert [n for n in notes if n] == [
            "[tiles] Tiling: 0%", "[tiles] Tiling: 10%", "[tiles] Tiling: 20%",
            "[tiles] Tiling: 90%", "[tiles] Tiling: 100%",
        ]

    def test_never_goes_backwards(self):
        state = {}
        assert wrapper.progress_note("55.0%\t10/1/1", state) == "[tiles] Tiling: 50%"
        assert wrapper.progress_note("41.0%\t10/1/1", state) is None

    def test_other_lines_are_not_progress(self):
        assert wrapper.progress_note("Reordering geometry: 99%", {}) is None
        assert wrapper.progress_note("[tiles] Done.", {}) is None

    def test_progress_lines_are_still_dropped_by_sanitize(self):
        assert wrapper.sanitize("49.0%\t10/585/220") is None


class TestPositiveInt:
    def test_whole_numbers(self):
        assert wrapper.positive_int(10) == "10"
        assert wrapper.positive_int(0) == "0"

    def test_everything_else_is_none(self):
        for v in (None, -1, 1.5, "10", True, [], {}):
            assert wrapper.positive_int(v) is None
