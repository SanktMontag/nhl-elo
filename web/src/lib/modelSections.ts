/** Sections of How the model works, each with its own address (/model/<id>) and link preview (scripts/pages.ts).
 *  `in` is the fold that holds a sub-heading. Older /model#<id> links still open the section. */
export interface ModelSection { id: string; title: string; description: string; in?: string }

export const MODEL_SECTIONS: ModelSection[] = [
  { id: "nightly", title: "What happens every night", description: "Every step of Grey Area's nightly run, from the NHL's play-by-play to season odds." },
  { id: "xg", title: "How expected goals work", description: "How Grey Area gives every NHL shot its chance of becoming a goal, and what the model can't see." },
  { id: "players", title: "How player ratings work", description: "How Grey Area rates NHL players: 5v5 and special-teams Impact, finishing, goaltending and pELO." },
  { id: "pelo", in: "players", title: "How player ELO works", description: "What one NHL player adds to his team, in the same points as team ELO, and how tonight's lineup and goalie change the win chance." },
  { id: "finishing", in: "players", title: "How finishing works", description: "Which NHL skaters score more than their chances say they should, and how much of a hot season is skill. The formula, a worked example and the limits." },
  { id: "goalie-talent", in: "players", title: "How goalie talent works", description: "How Grey Area separates a goalie's skill from a hot or cold season. The formula, a worked example and the limits." },
  { id: "roles", in: "players", title: "How player roles work", description: "How Grey Area groups NHL skaters into roles, from slot scorer to shutdown D, and how steady those labels are." },
  { id: "usual", in: "players", title: "A skater's usual range", description: "How Grey Area tells an unusual night from an ordinary one for each NHL skater." },
  { id: "elo", title: "How team ratings (ELO) work", description: "How Grey Area rates NHL teams: goals, expected goals and lineups, updated game by game." },
  { id: "sim", title: "How the season simulation works", description: "How Grey Area turns today's ratings into playoff and Stanley Cup chances, with 10,000 simulated seasons." },
  { id: "preview", title: "How game previews work", description: "How Grey Area handles injuries, call-ups and projected lineups before an NHL game." },
  { id: "limits", title: "Limits of the model", description: "What Grey Area's NHL numbers don't cover." },
];
