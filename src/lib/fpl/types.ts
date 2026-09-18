// Minimal shapes for the fields Formbook actually reads from the official
// Fantasy Premier League API. The real payloads carry many more fields.

export interface FplTeam {
  id: number;
  name: string;
  short_name: string;
  strength_overall_home: number;
  strength_overall_away: number;
}

export interface FplElementType {
  id: number;
  singular_name_short: string; // GKP, DEF, MID, FWD
}

export interface FplEvent {
  id: number;
  name: string;
  deadline_time: string;
  finished: boolean;
  is_current: boolean;
  is_next: boolean;
}

export interface FplElement {
  id: number;
  code: number;
  first_name: string;
  second_name: string;
  web_name: string;
  team: number;
  element_type: number;
  now_cost: number; // tenths of a million
  selected_by_percent: string;
  form: string;
  points_per_game: string;
  total_points: number;
  minutes: number;
  starts: number;
  goals_scored: number;
  assists: number;
  clean_sheets: number;
  bonus: number;
  bps: number;
  ict_index: string;
  yellow_cards: number;
  red_cards: number;
  status: string; // a = available, i = injured, s = suspended, d = doubtful, u = unavailable
  chance_of_playing_next_round: number | null;
  expected_goals: string;
  expected_assists: string;
  expected_goals_per_90: number;
  expected_assists_per_90: number;
  expected_goal_involvements_per_90: number;
  defensive_contribution_per_90: number;
  news: string;
  photo: string;
}

export interface FplBootstrap {
  teams: FplTeam[];
  element_types: FplElementType[];
  elements: FplElement[];
  events: FplEvent[];
}

export interface FplFixture {
  id: number;
  event: number | null;
  kickoff_time: string | null;
  finished: boolean;
  team_h: number;
  team_a: number;
  team_h_score: number | null;
  team_a_score: number | null;
  team_h_difficulty: number;
  team_a_difficulty: number;
}

export interface FplElementSummary {
  history: Array<{
    round: number;
    minutes: number;
    total_points: number;
    was_home: boolean;
    opponent_team: number;
    goals_scored: number;
    assists: number;
    expected_goals: string;
    expected_assists: string;
  }>;
}
