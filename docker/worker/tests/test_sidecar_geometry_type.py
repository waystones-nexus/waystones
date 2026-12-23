"""
test_sidecar_geometry_type.py: runs compute_sidecar on a real DuckDB, so that the
sidecar's geometry_type matches the data (it once called a function DuckDB doesn't
have and reported every layer as "polygon").
"""
import os

import pytest
from conftest import load_worker

duckdb = pytest.importorskip("duckdb")
if not hasattr(duckdb, "connect"):
    pytest.skip("duckdb is stubbed", allow_module_level=True)

conv = load_worker("gpkg-converter.py")


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect()
    c.execute("INSTALL spatial; LOAD spatial")
    return c


@pytest.fixture
def ext_dir(con, monkeypatch):
    """Point compute_sidecar at the extension directory the spatial extension is installed in."""
    if not os.environ.get("DUCKDB_EXTENSION_DIRECTORY"):
        path = con.execute(
            "SELECT install_path FROM duckdb_extensions() WHERE extension_name = 'spatial'"
        ).fetchone()[0]
        # <ext dir>/<version>/<platform>/spatial.duckdb_extension
        root = os.path.dirname(os.path.dirname(os.path.dirname(path)))
        monkeypatch.setenv("DUCKDB_EXTENSION_DIRECTORY", root.replace("\\", "/"))


@pytest.mark.parametrize("wkt,expected", [
    ("POINT (10.74 59.91)", "point"),
    ("MULTIPOINT ((10.74 59.91), (5.32 60.39))", "point"),
    ("LINESTRING (10.74 59.91, 5.32 60.39)", "line"),
    ("MULTILINESTRING ((10.74 59.91, 5.32 60.39))", "line"),
    ("POLYGON ((10 59, 11 59, 11 60, 10 59))", "polygon"),
])
def test_sidecar_geometry_type(con, ext_dir, tmp_path, wkt, expected):
    path = (tmp_path / "layer.parquet").as_posix()
    con.execute(f"""
        COPY (SELECT 1 AS fid, 'a' AS name, ST_GeomFromText('{wkt}') AS geom)
        TO '{path}' (FORMAT PARQUET)
    """)
    side = conv.compute_sidecar(path)
    assert side is not None
    assert side["geometry_type"] == expected
