const fs = require("fs");
const path = require("path");

const LAST_UPDATED_FILE = "lastUpdated.json";
let seasonIDs = [6847, 7626, 8167, 8597, 9030, 9449, 9915, 10397, 10680, 11103];
let seasonNames = ["Summer 2024", "Fall 2024", "Winter 2025", "Spring 2025", "Summer 2025", "Fall 2025", "Winter 2026", "Spring 2026", "Summer 2026", "Fall 2026"];
let ticket = "gFUtzQ1sX3CVNPnQ82o28uKDKh3jv0_Z9TKS6urkcqq5hvtjVU_EhaeOMpbZDkrNLeqPS9YZ6TezLo3Z1iQ6-n_L";

function escapeCSVValue(value) {
    const stringValue = String(value ?? "");
    return /[",\n]/.test(stringValue)
        ? `"${stringValue.replace(/"/g, '""')}"`
        : stringValue;
}

async function loadGames(){
    const headers = ["season", "date", "home_team_id", "away_team_id", "home_score", "away_score", "game_type"];
    const rows = [];

    for(const id of seasonIDs){
        try {
            const response = await fetch(`https://stats.api.digitalshift.ca/season/${id}/games?fieldset=admin_schedule`, {
                headers: {
                    "authorization": `ticket="${ticket}"`
                }
            });

            if (!response.ok) {
                console.warn(`Season ${id} request failed with status ${response.status}`);
                continue;
            }

            const data = await response.json();
            const games = Array.isArray(data?.games) ? data.games : [];
            games.reverse();
            games.forEach(game => {
                if (game.status === "Not Started") return;

                const gameData = [
                    seasonNames[seasonIDs.indexOf(id)],
                    game.date,
                    game.home_team_id,
                    game.away_team_id,
                    game.stats.home_score,
                    game.stats.away_score,
                    game.type
                ];
                rows.push(gameData);
            });
        } catch (error) {
            console.warn(`Could not load season ${id}:`, error.message || error);
        }
    }

    const csvString = [
        headers.join(","),
        ...rows.map(row => row.map(escapeCSVValue).join(","))
    ].join("\n");

    const timestamp = new Date().toISOString();

    fs.mkdirSync(path.dirname("data.csv"), { recursive: true });
    fs.writeFileSync("data.csv", csvString, "utf8");
    fs.writeFileSync(LAST_UPDATED_FILE, JSON.stringify({ lastUpdated: timestamp }, null, 2), "utf8");
    console.log(`CSV file successfully written to data.csv with ${rows.length} games`);
    console.log(`Last updated timestamp saved to ${LAST_UPDATED_FILE}: ${timestamp}`);
}

loadGames();