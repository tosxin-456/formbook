// Append only: a released migration is never edited, a new one is added after it.
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE competitions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    country TEXT NOT NULL,
    tier INTEGER NOT NULL,
    double_round INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE teams (
    id INTEGER PRIMARY KEY,
    country TEXT NOT NULL,
    name TEXT NOT NULL,
    display_name TEXT NOT NULL,
    crest_url TEXT,
    UNIQUE (country, name)
  );
  CREATE TABLE team_aliases (
    country TEXT NOT NULL,
    alias TEXT NOT NULL,
    team_id INTEGER NOT NULL REFERENCES teams(id),
    source TEXT NOT NULL,
    PRIMARY KEY (country, alias)
  ) WITHOUT ROWID;

  CREATE TABLE fixtures (
    id INTEGER PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id),
    season TEXT NOT NULL,
    date TEXT NOT NULL,
    kickoff TEXT,
    kickoff_source TEXT,
    home_id INTEGER NOT NULL REFERENCES teams(id),
    away_id INTEGER NOT NULL REFERENCES teams(id),
    status TEXT NOT NULL CHECK (status IN ('scheduled', 'finished')),
    hg INTEGER, ag INTEGER, hthg INTEGER, htag INTEGER,
    result_source TEXT,
    referee TEXT,
    venue TEXT,
    CHECK (home_id <> away_id),
    CHECK (status = 'scheduled' OR (hg IS NOT NULL AND ag IS NOT NULL)),
    UNIQUE (competition_id, date, home_id, away_id)
  );
  CREATE INDEX fixtures_by_date ON fixtures(status, date);
  CREATE INDEX fixtures_by_comp ON fixtures(competition_id, season, date);
  CREATE INDEX fixtures_by_home ON fixtures(home_id, date);
  CREATE INDEX fixtures_by_away ON fixtures(away_id, date);

  -- Which provider said what: the original record behind every fixture.
  CREATE TABLE fixture_sources (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    source TEXT NOT NULL,
    source_ref TEXT,
    hg INTEGER, ag INTEGER,
    fetched_at TEXT NOT NULL,
    PRIMARY KEY (fixture_id, source)
  ) WITHOUT ROWID;
  CREATE INDEX fixture_sources_ref ON fixture_sources(source, source_ref);

  CREATE TABLE conflicts (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    field TEXT NOT NULL,
    source TEXT NOT NULL,
    value TEXT NOT NULL,
    kept_source TEXT NOT NULL,
    kept_value TEXT NOT NULL,
    seen_at TEXT NOT NULL,
    PRIMARY KEY (fixture_id, field, source)
  ) WITHOUT ROWID;

  CREATE TABLE match_stats (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    source TEXT NOT NULL,
    hs INTEGER, "as" INTEGER, hst INTEGER, ast INTEGER,
    hf INTEGER, af INTEGER, hc INTEGER, ac INTEGER,
    hy INTEGER, ay INTEGER, hr INTEGER, ar INTEGER,
    PRIMARY KEY (fixture_id, source)
  ) WITHOUT ROWID;

  -- xG from different providers is a different measurement, so source and method stay in the key.
  CREATE TABLE match_xg (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    source TEXT NOT NULL,
    method TEXT NOT NULL,
    home REAL NOT NULL, away REAL NOT NULL,
    PRIMARY KEY (fixture_id, source, method)
  ) WITHOUT ROWID;

  CREATE TABLE odds (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    source TEXT NOT NULL,
    bookmaker TEXT NOT NULL,
    phase TEXT NOT NULL,
    market TEXT NOT NULL,
    o1 REAL NOT NULL, ox REAL, o2 REAL NOT NULL,
    captured_at TEXT,
    PRIMARY KEY (fixture_id, market, bookmaker, phase, source)
  ) WITHOUT ROWID;

  CREATE TABLE players (
    id INTEGER PRIMARY KEY,
    source TEXT NOT NULL,
    source_ref TEXT NOT NULL,
    name TEXT NOT NULL,
    team_id INTEGER REFERENCES teams(id),
    position TEXT,
    photo_url TEXT,
    UNIQUE (source, source_ref)
  );
  CREATE INDEX players_by_team ON players(team_id);
  CREATE TABLE player_stats (
    player_id INTEGER NOT NULL REFERENCES players(id),
    season TEXT NOT NULL,
    minutes INTEGER, starts INTEGER, goals INTEGER, assists INTEGER,
    xg REAL, xa REAL, clean_sheets INTEGER, saves INTEGER,
    yellow INTEGER, red INTEGER, form REAL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (player_id, season)
  ) WITHOUT ROWID;
  -- One row per change, so "who was out when" can be reconstructed later without hindsight.
  CREATE TABLE availability (
    player_id INTEGER NOT NULL REFERENCES players(id),
    seen_at TEXT NOT NULL,
    status TEXT NOT NULL,
    chance INTEGER,
    reason TEXT,
    PRIMARY KEY (player_id, seen_at)
  ) WITHOUT ROWID;

  CREATE TABLE lineups (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    source TEXT NOT NULL,
    team_id INTEGER NOT NULL REFERENCES teams(id),
    player TEXT NOT NULL,
    shirt INTEGER,
    position TEXT,
    started INTEGER NOT NULL,
    PRIMARY KEY (fixture_id, source, team_id, player)
  ) WITHOUT ROWID;
  CREATE TABLE shots (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    source TEXT NOT NULL,
    idx INTEGER NOT NULL,
    team_id INTEGER NOT NULL REFERENCES teams(id),
    player TEXT NOT NULL,
    minute INTEGER NOT NULL,
    x REAL NOT NULL, y REAL NOT NULL,
    xg REAL NOT NULL,
    outcome TEXT NOT NULL,
    play TEXT NOT NULL,
    body TEXT,
    PRIMARY KEY (fixture_id, source, idx)
  ) WITHOUT ROWID;
  CREATE TABLE event_team_stats (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    source TEXT NOT NULL,
    team_id INTEGER NOT NULL REFERENCES teams(id),
    passes INTEGER, passes_completed INTEGER, final_third_passes INTEGER, box_entries INTEGER,
    possession REAL, sequences INTEGER, pressures INTEGER, high_pressures INTEGER,
    tackles INTEGER, interceptions INTEGER, set_piece_xg REAL, open_play_xg REAL,
    PRIMARY KEY (fixture_id, source, team_id)
  ) WITHOUT ROWID;

  CREATE TABLE sources (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'never',
    last_attempt TEXT, last_success TEXT,
    failed_requests INTEGER NOT NULL DEFAULT 0,
    requests INTEGER NOT NULL DEFAULT 0,
    quota_limit INTEGER, quota_remaining INTEGER,
    note TEXT
  );
  CREATE TABLE source_priority (
    field TEXT NOT NULL, source TEXT NOT NULL, rank INTEGER NOT NULL,
    PRIMARY KEY (field, source)
  ) WITHOUT ROWID;
  CREATE TABLE raw_files (
    url TEXT PRIMARY KEY, source TEXT NOT NULL, sha TEXT NOT NULL, bytes INTEGER NOT NULL,
    records INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, fetched_at TEXT NOT NULL
  );
  CREATE TABLE sync_runs (
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, job TEXT NOT NULL,
    started_at TEXT NOT NULL, finished_at TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    read INTEGER NOT NULL DEFAULT 0, inserted INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL DEFAULT 0,
    duplicates INTEGER NOT NULL DEFAULT 0, rejected INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
    message TEXT
  );
  CREATE TABLE sync_log (
    id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES sync_runs(id),
    at TEXT NOT NULL, level TEXT NOT NULL, message TEXT NOT NULL
  );
  CREATE INDEX sync_log_run ON sync_log(run_id);

  CREATE TABLE model_versions (
    id TEXT PRIMARY KEY, created_at TEXT NOT NULL, trained_through TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 0, report TEXT NOT NULL, artifact TEXT NOT NULL
  );
  CREATE TABLE backtest_predictions (
    model_version TEXT NOT NULL REFERENCES model_versions(id),
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    ph REAL NOT NULL, pd REAL NOT NULL, pa REAL NOT NULL,
    lh REAL NOT NULL, la REAL NOT NULL,
    score_h INTEGER NOT NULL, score_a INTEGER NOT NULL,
    over25 REAL NOT NULL, btts REAL NOT NULL, confidence REAL NOT NULL,
    PRIMARY KEY (model_version, fixture_id)
  ) WITHOUT ROWID;

  CREATE TABLE predictions (
    id INTEGER PRIMARY KEY,
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    model_version TEXT NOT NULL REFERENCES model_versions(id),
    predicted_at TEXT NOT NULL,
    ph REAL NOT NULL, pd REAL NOT NULL, pa REAL NOT NULL,
    lh REAL NOT NULL, la REAL NOT NULL,
    score_h INTEGER NOT NULL, score_a INTEGER NOT NULL,
    over25 REAL NOT NULL, btts REAL NOT NULL, confidence REAL NOT NULL,
    sources TEXT NOT NULL,
    detail TEXT NOT NULL
  );
  CREATE INDEX predictions_by_fixture ON predictions(fixture_id, predicted_at);
  CREATE TRIGGER predictions_are_history_u BEFORE UPDATE ON predictions
    BEGIN SELECT RAISE(ABORT, 'predictions are append-only'); END;
  CREATE TRIGGER predictions_are_history_d BEFORE DELETE ON predictions
    BEGIN SELECT RAISE(ABORT, 'predictions are append-only'); END;
  `,
  `
  -- One player in one match, counted from event data.
  CREATE TABLE player_match (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    player_id INTEGER NOT NULL REFERENCES players(id),
    team_id INTEGER NOT NULL REFERENCES teams(id),
    position TEXT,
    minutes REAL NOT NULL, goals INTEGER NOT NULL, penalties INTEGER NOT NULL, shots INTEGER NOT NULL, xg REAL NOT NULL, np_xg REAL NOT NULL,
    assists INTEGER NOT NULL, xa REAL NOT NULL, key_passes INTEGER NOT NULL, passes INTEGER NOT NULL, passes_completed INTEGER NOT NULL,
    box_entries INTEGER NOT NULL, dribbles INTEGER NOT NULL, tackles INTEGER NOT NULL, interceptions INTEGER NOT NULL, pressures INTEGER NOT NULL,
    PRIMARY KEY (fixture_id, player_id)
  ) WITHOUT ROWID;
  CREATE INDEX player_match_by_player ON player_match(player_id);
  -- Season totals as a provider publishes them. NULL means the provider doesn't say, never zero.
  CREATE TABLE player_totals (
    player_id INTEGER NOT NULL REFERENCES players(id),
    competition_id TEXT NOT NULL REFERENCES competitions(id),
    season TEXT NOT NULL,
    team_id INTEGER REFERENCES teams(id),
    appearances INTEGER, minutes INTEGER, goals INTEGER, penalties INTEGER, assists INTEGER, shots INTEGER, key_passes INTEGER, tackles INTEGER, interceptions INTEGER,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (player_id, competition_id, season)
  ) WITHOUT ROWID;
  `,
  `
  ALTER TABLE fixtures ADD COLUMN round TEXT;
  ALTER TABLE fixtures ADD COLUMN ending TEXT;
  -- A club's current squad. status says why a squad is missing, so an empty page can explain itself.
  CREATE TABLE squads (
    team_id INTEGER PRIMARY KEY REFERENCES teams(id),
    status TEXT NOT NULL, page TEXT, fetched_at TEXT NOT NULL
  );
  CREATE TABLE squad_players (
    team_id INTEGER NOT NULL REFERENCES teams(id),
    idx INTEGER NOT NULL,
    shirt INTEGER, name TEXT NOT NULL, position TEXT, roles TEXT, nation TEXT, page TEXT,
    born TEXT, since INTEGER, apps INTEGER, goals INTEGER, caps INTEGER, cap_goals INTEGER, country TEXT, updated TEXT,
    photo TEXT, photo_page TEXT,
    PRIMARY KEY (team_id, idx)
  ) WITHOUT ROWID;
  -- Attack and defence for every club on one scale, at the end of each season and as of the latest match.
  CREATE TABLE club_ratings (
    team_id INTEGER NOT NULL REFERENCES teams(id),
    date TEXT NOT NULL, attack REAL NOT NULL, defence REAL NOT NULL, matches INTEGER NOT NULL, last_match TEXT NOT NULL,
    PRIMARY KEY (team_id, date)
  ) WITHOUT ROWID;
  CREATE TABLE club_rating_report (id INTEGER PRIMARY KEY CHECK (id = 1), report TEXT NOT NULL);
  `,
  `
  -- League games and goals this season, and which season and source page they are from.
  ALTER TABLE squad_players ADD COLUMN season_apps INTEGER;
  ALTER TABLE squad_players ADD COLUMN season_goals INTEGER;
  ALTER TABLE squads ADD COLUMN season TEXT;
  ALTER TABLE squads ADD COLUMN season_from TEXT;
  `,
  `
  -- Defensive counts the Premier League feed supplies. Goals conceded and expected are those while the player was on.
  ALTER TABLE player_stats ADD COLUMN tackles INTEGER;
  ALTER TABLE player_stats ADD COLUMN cbi INTEGER;
  ALTER TABLE player_stats ADD COLUMN recoveries INTEGER;
  ALTER TABLE player_stats ADD COLUMN conceded INTEGER;
  ALTER TABLE player_stats ADD COLUMN xgc REAL;
  `,
  `
  -- Games and goals in UEFA competitions this season, kept apart from the league. squads.europe names the competitions.
  ALTER TABLE squad_players ADD COLUMN europe_apps INTEGER;
  ALTER TABLE squad_players ADD COLUMN europe_goals INTEGER;
  ALTER TABLE squads ADD COLUMN europe TEXT;
  `,
  `
  -- What each player did in each match, counted from event data. own_share is his team's share of the passes.
  CREATE TABLE player_event (
    fixture_id INTEGER NOT NULL REFERENCES fixtures(id),
    player_id INTEGER NOT NULL REFERENCES players(id),
    team_id INTEGER NOT NULL REFERENCES teams(id),
    source TEXT NOT NULL, role TEXT, started INTEGER NOT NULL, minutes REAL NOT NULL, own_share REAL NOT NULL, imported_at TEXT NOT NULL,
    goals INTEGER NOT NULL, np_goals INTEGER NOT NULL, shots INTEGER NOT NULL, np_shots INTEGER NOT NULL, sot INTEGER NOT NULL, np_xg REAL NOT NULL, box_touches INTEGER NOT NULL, aerial_won INTEGER NOT NULL, aerial_lost INTEGER NOT NULL, offsides INTEGER NOT NULL, passes INTEGER NOT NULL, completed INTEGER NOT NULL, long_passes INTEGER NOT NULL, long_completed INTEGER NOT NULL, prog_passes INTEGER NOT NULL, third_passes INTEGER NOT NULL, box_passes INTEGER NOT NULL, through_balls INTEGER NOT NULL, crosses INTEGER NOT NULL, crosses_completed INTEGER NOT NULL, key_passes INTEGER NOT NULL, xa REAL NOT NULL, assists INTEGER NOT NULL, sca INTEGER NOT NULL, gca INTEGER NOT NULL, prog_carries INTEGER NOT NULL, third_carries INTEGER NOT NULL, box_carries INTEGER NOT NULL, takeons INTEGER NOT NULL, takeons_won INTEGER NOT NULL, dispossessed INTEGER NOT NULL, miscontrols INTEGER NOT NULL, risky_losses INTEGER NOT NULL, tackles INTEGER NOT NULL, tackles_won INTEGER NOT NULL, interceptions INTEGER NOT NULL, clearances INTEGER NOT NULL, blocks INTEGER NOT NULL, shots_blocked INTEGER NOT NULL, recoveries INTEGER NOT NULL, dribbled_past INTEGER NOT NULL, fouls INTEGER NOT NULL, errors INTEGER NOT NULL, errors_goal INTEGER NOT NULL, pressures INTEGER NOT NULL, pressures_won INTEGER NOT NULL, sot_faced INTEGER NOT NULL, saves INTEGER NOT NULL, conceded INTEGER NOT NULL, xg_faced REAL NOT NULL, np_conceded INTEGER NOT NULL, pens_faced INTEGER NOT NULL, pens_saved INTEGER NOT NULL, claims INTEGER NOT NULL, sweeps INTEGER NOT NULL, sweeps_out INTEGER NOT NULL, clean_sheets INTEGER NOT NULL,
    PRIMARY KEY (fixture_id, player_id)
  ) WITHOUT ROWID;
  CREATE INDEX player_event_player ON player_event(player_id);
  ALTER TABLE players ADD COLUMN nation TEXT;
  ALTER TABLE players ADD COLUMN born TEXT;
  -- Season totals from providers that don't publish events. A figure that isn't recorded is absent, never zero.
  CREATE TABLE player_season (
    player_id INTEGER NOT NULL REFERENCES players(id), competition_id TEXT NOT NULL REFERENCES competitions(id), season TEXT NOT NULL,
    team_id INTEGER REFERENCES teams(id), source TEXT NOT NULL, position TEXT, minutes INTEGER, starts INTEGER, stats TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (player_id, competition_id, season)
  ) WITHOUT ROWID;
  -- One record per real person, and which provider records belong to him and why.
  CREATE TABLE people (key TEXT PRIMARY KEY, name TEXT NOT NULL, born TEXT, nation TEXT, updated_at TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE player_links (player_id INTEGER PRIMARY KEY REFERENCES players(id), person TEXT NOT NULL REFERENCES people(key), evidence TEXT NOT NULL, linked_at TEXT NOT NULL);
  CREATE INDEX player_links_person ON player_links(person);
  -- Every version of the scoring weights, and the scores each one gave. Old versions are never changed.
  CREATE TABLE score_models (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, note TEXT NOT NULL, weights TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE player_scores (
    model_id INTEGER NOT NULL REFERENCES score_models(id), scope TEXT NOT NULL, player_id INTEGER NOT NULL REFERENCES players(id), role TEXT NOT NULL,
    score REAL NOT NULL, percentile INTEGER NOT NULL, coverage REAL NOT NULL, minutes REAL NOT NULL, computed_at TEXT NOT NULL,
    PRIMARY KEY (model_id, scope, player_id, role)
  ) WITHOUT ROWID;
  `,
  `CREATE INDEX squad_players_page ON squad_players(page);`,
  // Each training of the season estimate, with its test results. A new one is added; old ones stay.
  `CREATE TABLE season_models (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, score_model INTEGER, report TEXT NOT NULL);`,
];
