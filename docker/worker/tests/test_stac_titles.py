"""
test_stac_titles.py: the readable names, file sizes and feature counts the STAC page shows.
"""
import os

import pytest
from conftest import load_worker

stac = load_worker("duckdb-stac-generator.py")


# ── Pure helpers ─────────────────────────────────────────────────────────────

def test_item_title_without_partitions_is_the_layer_title():
    assert stac.item_title("Lighthouses", []) == "Lighthouses"


def test_item_title_adds_the_partition_values():
    assert stac.item_title("Lighthouses", ["Møre og Romsdal"]) == "Lighthouses — Møre og Romsdal"
    assert stac.item_title("Lighthouses", ["Norway", 2024]) == "Lighthouses — Norway / 2024"


def test_partition_label_keeps_the_value_as_it_is():
    assert stac.partition_label("Møre og Romsdal") == "Møre og Romsdal"
    assert stac.partition_label("unknown") == "unknown"


# ── Sub-catalog titles ───────────────────────────────────────────────────────

def _item(layer, region, bbox=(5.0, 58.0, 6.0, 59.0)):
    safe = region.replace(" ", "_").lower()
    return {
        "item": {"id": f"partition-{safe}", "bbox": list(bbox), "links": []},
        "keys": [region],
        "safe_keys": [safe],
        "layer_meta": {},
    }


def test_sub_catalog_is_titled_by_the_value_not_the_folder_name(monkeypatch):
    written = {}
    monkeypatch.setattr(stac, "upload_json", lambda data, rel, out, staging=None: written.__setitem__(rel, data))

    stac.build_stac_hierarchy(
        [_item("parks", "Møre og Romsdal")], ["region"], "s3://bucket/data",
        {"id": "c", "title": "Catalog", "description": "d"},
    )

    sub = written["catalogs/region=møre_og_romsdal/catalog.json"]
    assert sub["title"] == "Møre og Romsdal"
    # The folder and the id keep the safe form, so existing links keep working.
    root = written["catalog.json"]
    child = next(l for l in root["links"] if l["rel"] == "child")
    assert child["href"] == "catalogs/region=møre_og_romsdal/catalog.json"
    assert child["title"] == "Møre og Romsdal"


# ── Sizes and counts, on a real DuckDB ───────────────────────────────────────

duckdb = pytest.importorskip("duckdb")
if not hasattr(duckdb, "connect"):
    pytest.skip("duckdb is stubbed", allow_module_level=True)


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect()
    c.execute("INSTALL spatial; LOAD spatial")
    c.execute("SET geometry_always_xy = true")
    return c


QUERY = ("SELECT 'a' AS name, 'north' AS region, ST_Point(10.7, 59.9) AS geom "
         "UNION ALL SELECT 'b', 'north', ST_Point(10.8, 59.8) "
         "UNION ALL SELECT 'c', 'south', ST_Point(8.0, 58.1)")


def test_count_rows_counts_one_partition(con):
    assert stac.count_rows(con, QUERY, "") == 3
    assert stac.count_rows(con, QUERY, "region = 'north'") == 2
    assert stac.count_rows(con, QUERY, "region = 'nowhere'") == 0


@pytest.mark.parametrize("fmt", ["flatgeobuf", "gpkg"])
def test_export_records_the_size_of_each_partition_file(con, tmp_path, monkeypatch, fmt):
    monkeypatch.setattr(stac, "stage_or_copy", lambda *a, **k: None)
    monkeypatch.setattr(stac, "PARTITION_TMP_DIR", tmp_path.as_posix())
    schema = con.execute(f"DESCRIBE {QUERY}").fetchall()
    sizes = {}

    stac.export_gdal_partition(fmt, con, QUERY, [("north",), ("south",)], ["region"], "places", ["places"],
                               schema, "geom", "EPSG:4326", str(tmp_path), None, sizes=sizes)

    assert set(sizes) == {(fmt, "places", ("north",)), (fmt, "places", ("south",))}
    _, ext, _ = stac._GDAL_FMT[fmt]
    for (_, _, keys), size in sizes.items():
        assert size > 0
        assert size == os.path.getsize(tmp_path / f"partition_{'-'.join(keys)}{ext}")


def test_export_without_sizes_still_works(con, tmp_path, monkeypatch):
    monkeypatch.setattr(stac, "stage_or_copy", lambda *a, **k: None)
    monkeypatch.setattr(stac, "PARTITION_TMP_DIR", tmp_path.as_posix())
    schema = con.execute(f"DESCRIBE {QUERY}").fetchall()
    stac.export_gdal_partition("gpkg", con, QUERY, [()], [], "places", ["places"], schema, "geom",
                               "EPSG:4326", str(tmp_path), None)
