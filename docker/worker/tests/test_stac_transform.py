"""
test_stac_transform.py: runs the generator's transform SQL on a real DuckDB, so that a
DuckDB upgrade that changes CRS types or axis order fails here and not in production.
"""
import pytest
from conftest import load_worker

duckdb = pytest.importorskip("duckdb")
if not hasattr(duckdb, "connect"):
    pytest.skip("duckdb is stubbed", allow_module_level=True)

stac = load_worker("duckdb-stac-generator.py")


@pytest.mark.parametrize("col_type,expected", [
    ("GEOMETRY('EPSG:25833')", 25833),
    ("GEOMETRY('EPSG:4326')", 4326),
    ("GEOMETRY(EPSG:4326)", 4326),
    ("POINT(4326)", 4326),
    ("GEOMETRY", 0),
    ("unknown", 0),
])
def test_detect_source_srid(col_type, expected):
    assert stac.detect_source_srid(col_type) == expected


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect()
    c.execute("INSTALL spatial; LOAD spatial")
    c.execute("SET geometry_always_xy = true")
    return c


# Oslo, as lon/lat and as UTM 33N metres
@pytest.mark.parametrize("srs,x,y", [
    ("EPSG:4326", 10.7427, 59.9096),
    ("EPSG:25833", 262000, 6649000),
])
@pytest.mark.parametrize("fmt", ["flatgeobuf", "gpkg"])
def test_export_is_lon_lat(con, tmp_path, srs, x, y, fmt):
    src = (tmp_path / "src.gpkg").as_posix()
    con.execute(f"COPY (SELECT 'a' AS name, ST_Point({x}, {y}) AS geom) "
                f"TO '{src}' WITH (FORMAT GDAL, DRIVER 'GPKG', SRS '{srs}')")
    query = f"SELECT * FROM st_read('{src}')"
    schema = con.execute(f"DESCRIBE {query}").fetchall()
    col_type = next(c[1] for c in schema if c[0] == "geom")
    srid = stac.detect_source_srid(col_type)
    assert srid == int(srs.split(":")[1])

    driver, ext, _ = stac._GDAL_FMT[fmt]
    _, select_expr = stac.build_gdal_select(schema, "geom", "EPSG:4326", [], source_srid=srid)
    out = (tmp_path / f"out{ext}").as_posix()
    con.execute(f"COPY (SELECT {select_expr} FROM ({query}) AS _src) "
                f"TO '{out}' WITH (FORMAT GDAL, DRIVER '{driver}')")
    lon, lat = con.execute(f"SELECT ST_X(geom), ST_Y(geom) FROM st_read('{out}')").fetchone()
    assert lon == pytest.approx(10.7427, abs=1e-3)
    assert lat == pytest.approx(59.9096, abs=1e-3)


@pytest.mark.parametrize("fmt,rows", [("flatgeobuf", 1), ("gpkg", 2)])
def test_export_survives_null_geometry(con, tmp_path, monkeypatch, fmt, rows):
    """A row without geometry once failed the whole job (FlatGeobuf's spatial index)."""
    monkeypatch.setattr(stac, "stage_or_copy", lambda *a, **k: None)
    monkeypatch.setattr(stac, "PARTITION_TMP_DIR", tmp_path.as_posix())
    query = ("SELECT 'a' AS name, ST_Point(10.7427, 59.9096) AS geom "
             "UNION ALL SELECT 'b', NULL::GEOMETRY")
    schema = con.execute(f"DESCRIBE {query}").fetchall()
    driver, ext, _ = stac._GDAL_FMT[fmt]
    stac.export_gdal_partition(fmt, con, query, [()], [], "layer", ["layer"], schema, "geom",
                               "EPSG:4326", str(tmp_path), None, source_srid=0)
    out = f"{tmp_path.as_posix()}/partition_{ext}"
    assert con.execute(f"SELECT count(*) FROM st_read('{out}')").fetchone()[0] == rows
