from sync_worker.tables import BY_NAME, enabled_tables


def test_power_tables_use_expected_cursor_strategies():
    assert BY_NAME["power_minute_summary"].cursor_field == "change_seq"
    assert BY_NAME["power_minute_summary"].limit == 500
    assert BY_NAME["power_samples"].cursor_field == "edge_id"
    assert BY_NAME["power_samples"].limit == 1000


def test_power_tables_are_default_off_and_explicitly_enabled():
    disabled = {cfg.name for cfg in enabled_tables(False)}
    enabled = {cfg.name for cfg in enabled_tables(True)}
    assert "power_samples" not in disabled
    assert "power_minute_summary" not in disabled
    assert {"power_samples", "power_minute_summary"} <= enabled
