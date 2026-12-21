let amtOfGames = "all";
const gameAmtSelection = document.getElementById("amtOfGamesSelection");
let standingsData = null;

if (gameAmtSelection) {
    gameAmtSelection.addEventListener("change", async function () {
        amtOfGames = this.value;
        if (!standingsData) return;
        await rankTeamsByWinPercentage(standingsData.teamIDs, standingsData.gameLogs, standingsData.seasonTeams);
        updateTierVisibility();
    });
}

function updateTierVisibility() {
    const isSeasonSelected = amtOfGames.startsWith("season:");
    document.getElementById("tierSections").hidden = isSeasonSelected;
    document.getElementById("seasonStandings").hidden = !isSeasonSelected;

    const naSection = document.getElementById("naSection");
    naSection.hidden = amtOfGames !== "all" || isSeasonSelected;
}

async function loadCSV(url) {
    // Fetch a CSV file from the same folder as the webpage.
    const res = await fetch(url);
    const text = await res.text();
    return parseCSV(text);
}

function parseCSV(text) {
    const rows = [];
    let row = [];
    let value = "";
    let inQuotes = false;

    for (let index = 0; index < text.length; index++) {
        const character = text[index];

        if (character === '"' && inQuotes && text[index + 1] === '"') {
            value += '"';
            index++;
        } else if (character === '"') {
            inQuotes = !inQuotes;
        } else if (character === "," && !inQuotes) {
            row.push(value);
            value = "";
        } else if (character === "\n" && !inQuotes) {
            row.push(value.replace(/\r$/, ""));
            rows.push(row);
            row = [];
            value = "";
        } else {
            value += character;
        }
    }

    if (value || row.length) {
        row.push(value.replace(/\r$/, ""));
        rows.push(row);
    }

    return rows;
}

function formatLastUpdated(value) {
    if (!value) return "unknown";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;

    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(date);
}

async function updateLastUpdatedDisplay() {
    const element = document.getElementById("lastUpdated");
    if (!element) return;

    try {
        const response = await fetch("lastUpdated.json");
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = await response.json();
        const timestamp = data.lastUpdated || data.timestamp;
        element.textContent = timestamp
            ? `Last updated: ${formatLastUpdated(timestamp)}`
            : "Last updated: unavailable";
    } catch (error) {
        element.textContent = "Last updated: unavailable";
    }
}

function teamNameFromId(teamIDs, id) {
    const team = teamIDs.find(row => row.slice(2).includes(String(id)));
    if(team) return team[0];
    return `Unknown team (${id})`;
}

function populateTeamSelect(select, teamIDs, excludedIndex, selectedIndex) {
    select.replaceChildren();

    const teams = teamIDs.slice(1)
        .map((team, index) => ({ team, teamIndex: index + 1 }))
        .filter(({ teamIndex }) => teamIndex !== excludedIndex)
        .sort((a, b) => a.team[0].localeCompare(b.team[0]));

    teams.forEach(({ team, teamIndex }) => {
        const option = document.createElement("option");
        option.value = teamIndex;
        option.textContent = team[0];
        select.appendChild(option);
    });

    const selectedOption = [...select.options].find(option => option.value === String(selectedIndex));
    select.value = selectedOption ? String(selectedIndex) : select.options[0]?.value;
}

function mostPlayedOpponentIndex(team, teamIDs, gameLogs, selectedTeamIndex) {
    const teamIndexById = new Map();
    teamIDs.slice(1).forEach((candidate, index) => {
        candidate.slice(2).filter(Boolean).forEach(teamId => {
            teamIndexById.set(teamId, index + 1);
        });
    });

    const opponentCounts = new Map();
    gameLogs.slice(1).forEach(game => {
        let opponentId;
        if (team.includes(game[2])) {
            opponentId = game[3];
        } else if (team.includes(game[3])) {
            opponentId = game[2];
        } else {
            return;
        }

        const opponentIndex = teamIndexById.get(opponentId);
        if (opponentIndex === undefined || opponentIndex === selectedTeamIndex) return;
        opponentCounts.set(opponentIndex, (opponentCounts.get(opponentIndex) || 0) + 1);
    });

    const mostPlayed = [...opponentCounts.entries()].sort((a, b) =>
        b[1] - a[1] ||
        teamIDs[a[0]][0].localeCompare(teamIDs[b[0]][0])
    );
    return mostPlayed.length ? mostPlayed[0][0] : null;
}

async function initStandings() {
    updateLastUpdatedDisplay();
    const [teamIDs, gameLogs, seasonTeams] = await Promise.all([
        loadCSV("ids.csv"),
        loadCSV("data.csv"),
        loadCSV("seasonTeams.csv")
    ]);
    standingsData = { teamIDs, gameLogs, seasonTeams };
    populateSeasonOptions(gameLogs);
    await rankTeamsByWinPercentage(teamIDs, gameLogs, seasonTeams);
    updateTierVisibility();
}

function populateSeasonOptions(gameLogs) {
    const select = document.getElementById("amtOfGamesSelection");
    const seasons = [...new Set(gameLogs.slice(1).map(game => game[0]).filter(Boolean))].reverse();

    seasons.forEach(season => {
        const option = document.createElement("option");
        option.value = `season:${season}`;
        option.textContent = season;
        select.appendChild(option);
    });
}

async function initMisc() {
    const teamIDs = await loadCSV("ids.csv");
    const gameLogs = await loadCSV("data.csv");
    updateStreaks(teamIDs, gameLogs);
}

async function initTeamData() {
    updateLastUpdatedDisplay();
    const [teamIDs, gameLogs, seasonTeams] = await Promise.all([
        loadCSV("ids.csv"),
        loadCSV("data.csv"),
        loadCSV("seasonTeams.csv")
    ]);
    const teamSelect = document.getElementById("selectedTeam");
    const opponentSelect = document.getElementById("opponentTeam");
    let selectedTeamIndex = 7;
    let opponentIndex = mostPlayedOpponentIndex(
        teamIDs[selectedTeamIndex],
        teamIDs,
        gameLogs,
        selectedTeamIndex
    );

    populateTeamSelect(teamSelect, teamIDs, null, selectedTeamIndex);
    populateTeamSelect(opponentSelect, teamIDs, selectedTeamIndex, opponentIndex);

    const updateTeamData = () => {
        const selectedTeam = teamIDs[selectedTeamIndex];
        teamResultsHistory(selectedTeam, teamIDs, gameLogs, seasonTeams);
        teamVSteam(gameLogs, selectedTeam, teamIDs[opponentIndex]);
    };

    teamSelect.addEventListener("change", () => {
        selectedTeamIndex = Number(teamSelect.value);
        opponentIndex = mostPlayedOpponentIndex(
            teamIDs[selectedTeamIndex],
            teamIDs,
            gameLogs,
            selectedTeamIndex
        );
        populateTeamSelect(opponentSelect, teamIDs, selectedTeamIndex, opponentIndex);
        opponentIndex = Number(opponentSelect.value);
        updateTeamData();
    });

    opponentSelect.addEventListener("change", () => {
        opponentIndex = Number(opponentSelect.value);
        updateTeamData();
    });

    updateTeamData();
}

async function allTimeRecord(games, team){
    let wins = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    // Count a win or loss whenever this team appears in a completed game.
    games = [...games].reverse();
    for (const game of games) {
        if (amtOfGames == "10" && (wins + losses >= 10 || team[1] == "N/A")) {
            break;
        }
        if (amtOfGames == "20" && (wins + losses >= 20 || team[1] == "N/A")) {
            break;
        }
        if(team.includes(game[2])){
            goalsFor += parseInt(game[4]);
            goalsAgainst += parseInt(game[5]);
            if(parseInt(game[4]) > parseInt(game[5])){
                wins++;
            } else if(parseInt(game[4]) < parseInt(game[5])){
                losses++;
            }
        }

        if(team.includes(game[3])){
            goalsFor += parseInt(game[5]);
            goalsAgainst += parseInt(game[4]);
            if(parseInt(game[5]) > parseInt(game[4])){
                wins++;
            } else if(parseInt(game[5]) < parseInt(game[4])){
                losses++;
            }
        }
    }
    if(wins + losses === 0) {
        return [team[0], wins, losses, "N/A", goalsFor - goalsAgainst];
    }
    let winPercentage = Math.round((wins/(wins+losses))*1000)/1000;
    return [team[0], wins, losses, winPercentage, goalsFor - goalsAgainst];
}

function compareTeamRecords(a, b) {
    const aGamesPlayed = Number(a[1]) + Number(a[2]);
    const bGamesPlayed = Number(b[1]) + Number(b[2]);
    const aWinRate = aGamesPlayed ? Number(a[1]) / aGamesPlayed : -1;
    const bWinRate = bGamesPlayed ? Number(b[1]) / bGamesPlayed : -1;
    return (bWinRate - aWinRate) ||
        (b[4] - a[4]) ||
        a[0].localeCompare(b[0]);
}

function formatPlacement(placement) {
    const lastTwoDigits = placement % 100;
    const suffix = lastTwoDigits >= 11 && lastTwoDigits <= 13
        ? "th"
        : ({ 1: "st", 2: "nd", 3: "rd" }[placement % 10] || "th");
    return `${placement}${suffix}`;
}

function formatSeasonDivision(season, division) {
    return season === "Fall 2024" ? division.replace(/\s+League$/i, "") : division;
}

async function getSeasonStandings(gameLogs, seasonTeams, season) {
    const regularSeasonGames = gameLogs.filter(game =>
        game[0] === season && game[6] === "Regular Season"
    );
    const activeTeamIDs = new Set(regularSeasonGames.flatMap(game => [game[2], game[3]]));
    const teams = await Promise.all(seasonTeams
        .filter(team => team[0] === season && activeTeamIDs.has(team[1]))
        .map(async team => ({
            id: team[1],
            name: team[2],
            division: team[3],
            divisionOrder: team[4] === undefined ? 0 : Number(team[4]),
            record: await allTimeRecord(regularSeasonGames, [team[2], team[3], team[1]])
        })));
    const divisions = new Map();

    teams.forEach(team => {
        if (!divisions.has(team.division)) divisions.set(team.division, []);
        divisions.get(team.division).push(team);
    });

    const divisionRank = name => {
        if (/platinum/i.test(name)) return 4;
        if (/gold/i.test(name)) return 3;
        if (/silver/i.test(name)) return 2;
        if (/bronze/i.test(name)) return 1;
        return 0;
    };
    const bronzeDivisionRank = name => {
        if (/upper bronze/i.test(name)) return 2;
        if (/lower bronze/i.test(name)) return 1;
        return 0;
    };
    const divisionNames = [...divisions.keys()].sort((a, b) =>
        divisionRank(b) - divisionRank(a) ||
        bronzeDivisionRank(b) - bronzeDivisionRank(a) ||
        (divisions.get(a)[0].divisionOrder - divisions.get(b)[0].divisionOrder) ||
        a.localeCompare(b)
    );

    return { teams, divisions, divisionNames };
}

async function renderSeasonStandings(gameLogs, seasonTeams, season) {
    const container = document.getElementById("seasonStandings");
    container.replaceChildren();

    const standings = await getSeasonStandings(gameLogs, seasonTeams, season);

    standings.divisionNames.forEach(division => {
        const section = document.createElement("div");
        section.className = "tier-section";
        const heading = document.createElement("h2");
        heading.className = "tier-header";
        heading.textContent = formatSeasonDivision(season, division);

        if (/platinum/i.test(division)) {
            heading.style.backgroundColor = "#e5b4f4";
            heading.style.color = "#333";
        } else if (/gold/i.test(division)) {
            heading.style.backgroundColor = "#ffd700";
            heading.style.color = "#333";
        } else if (/silver/i.test(division)) {
            heading.style.backgroundColor = "#c0c0c0";
            heading.style.color = "#333";
        } else if (/bronze/i.test(division)) {
            heading.style.backgroundColor = "#cd7f32";
            heading.style.color = "white";
        }

        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const headerRow = document.createElement("tr");
        ["Team Name", "Wins", "Losses", "Win Rate"].forEach(value => {
            const cell = document.createElement("th");
            cell.textContent = value;
            headerRow.appendChild(cell);
        });
        thead.appendChild(headerRow);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        standings.divisions.get(division)
            .map(team => team.record)
            .sort(compareTeamRecords)
            .forEach(team => {
                const row = document.createElement("tr");
                team.slice(0, 4).forEach(value => {
                    const cell = document.createElement("td");
                    cell.textContent = value;
                    row.appendChild(cell);
                });
                tbody.appendChild(row);
            });
        table.appendChild(tbody);
        section.appendChild(heading);
        section.appendChild(table);
        container.appendChild(section);
    });

    if (!standings.teams.length) {
        container.textContent = `No active teams found for ${season}.`;
    }
}

async function rankTeamsByWinPercentage(teamIDs, gameLogs, seasonTeams = []){
    if (amtOfGames.startsWith("season:")) {
        await renderSeasonStandings(gameLogs.slice(1), seasonTeams.slice(1), amtOfGames.slice("season:".length));
        return;
    }

    document.getElementById("seasonStandings").replaceChildren();
    let bronzeStats = [];
    let silverStats = [];
    let goldStats = [];
    let platinumStats = [];
    let naStats = [];
    const regularSeasonGames = gameLogs.filter(game => game[6] === "Regular Season");
    // Calculate each team once and place it in the matching division.
    for (const team of teamIDs) {
        if(team[1] == "Bronze"){
            bronzeStats.push(await allTimeRecord(regularSeasonGames, team));
        }
        else if(team[1] == "Silver"){
            silverStats.push(await allTimeRecord(regularSeasonGames, team));
        }
        else if(team[1] == "Gold"){
            goldStats.push(await allTimeRecord(regularSeasonGames, team));
        }
        else if(team[1] == "Platinum"){
            platinumStats.push(await allTimeRecord(regularSeasonGames, team));
        }
        else if(team[1] == "N/A"){
            naStats.push(await allTimeRecord(regularSeasonGames, team));
        }
    }

    // Sort every division from highest to lowest win percentage.
    [bronzeStats, silverStats, goldStats, platinumStats, naStats]
        .forEach(teams => teams.sort(compareTeamRecords));

    // Match each stats array to the tbody ID in index.html.
    const statsByTier = {
        naRecords: naStats,
        platinumRecords: platinumStats,
        goldRecords: goldStats,
        silverRecords: silverStats,
        bronzeRecords: bronzeStats
    };

    // Create the table rows in the browser; index.html only needs empty tbodies.
    Object.entries(statsByTier).forEach(([tableId, teams]) => {
        const tableBody = document.getElementById(tableId);
        tableBody.replaceChildren();

        teams.forEach(team => {
            // Use textContent instead of HTML strings so team names are treated as text.
            const row = document.createElement("tr");
            [team[0], team[1], team[2], team[3]].forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });
            tableBody.appendChild(row);
        });
    });
}

async function teamVSteam(games, team1, team2){
    let gameLogs = [];
    let team1Wins = 0;
    let team1Losses = 0;
    let team1Score = 0;
    let team2Score = 0;
    let season = "";
    let seasonResults = [];
    const teamVsTeamBlock = document.getElementById("teamVsTeam");
    const overallRecord = teamVsTeamBlock.getElementsByClassName("overallRecord")[0];
    const headings = overallRecord.getElementsByTagName("h2");
    const paragraphs = overallRecord.getElementsByTagName("p");
    const resultsHeading = teamVsTeamBlock.getElementsByTagName("h2")[2];
    const resultsTable = teamVsTeamBlock.getElementsByTagName("table")[0];
    const tableBody = teamVsTeamBlock.getElementsByClassName("historicalResults")[0];
    tableBody.replaceChildren();

    headings[1].textContent = "Overall Goals For vs Goals Against";
    resultsHeading.textContent = "All Time Results";
    resultsHeading.hidden = false;
    resultsTable.hidden = false;

    // Check both home/away arrangements so the matchup is order-independent.
    games.forEach(game => {
        if(game[0] !== season){
            if(season !== "" && seasonResults.length > 0){
                gameLogs.push({ type: "season", season });
                gameLogs.push(...seasonResults);
            }
            season = game[0];
            seasonResults = [];
        }

        if(team1.includes(game[2]) && team2.includes(game[3])){
            if(parseInt(game[4]) > parseInt(game[5])){
                team1Wins++;
                seasonResults.push({ type: "result", winner: team1[0], score: `${game[4]}-${game[5]}` });
            } else if(parseInt(game[4]) < parseInt(game[5])){
                team1Losses++;
                seasonResults.push({ type: "result", winner: team2[0], score: `${game[5]}-${game[4]}` });
            }
            team1Score+=parseInt(game[4]);
            team2Score+=parseInt(game[5]);
        }

        if(team1.includes(game[3]) && team2.includes(game[2])){
            if(parseInt(game[5]) > parseInt(game[4])){
                team1Wins++;
                seasonResults.push({ type: "result", winner: team1[0], score: `${game[5]}-${game[4]}` });
            } else if(parseInt(game[5]) < parseInt(game[4])){
                team1Losses++;
                seasonResults.push({ type: "result", winner: team2[0], score: `${game[4]}-${game[5]}` });
            }
            team1Score+=parseInt(game[5]);
            team2Score+=parseInt(game[4]);
        }
    });

    if(season !== "" && seasonResults.length > 0){
        gameLogs.push({ type: "season", season });
        gameLogs.push(...seasonResults);
    }

    if(gameLogs.length == 0){
        headings[1].textContent = `${team1[0]} has never played against ${team2[0]}`;
        paragraphs[0].textContent = "";
        paragraphs[1].textContent = "";
        resultsHeading.hidden = true;
        resultsTable.hidden = true;
        return;
    }
    paragraphs[0].textContent = team1[0] + " " + team1Wins + " - " + team1Losses + " " + team2[0];
    paragraphs[1].textContent = team1[0] + " " + team1Score + " - " + team2Score + " " + team2[0];
    gameLogs.forEach(game => {
        const row = document.createElement("tr");

        if(game.type === "season"){
            const curSeason = document.createElement("td");
            curSeason.colSpan = 2;
            curSeason.textContent = game.season;
            curSeason.classList.add("season-header");
            row.appendChild(curSeason);
        }
        else{
            const winningTeam = document.createElement("td");
            winningTeam.textContent = game.winner;
            const scoreLine = document.createElement("td");
            scoreLine.textContent = game.score;
            row.appendChild(winningTeam);
            row.appendChild(scoreLine);
        }

        tableBody.appendChild(row);
    });
}

async function teamResultsHistory(team, teamIDs, games, seasonTeams){
    let gameLogs = [];
    let wins = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    let season = "";
    let seasonResults = [];

    // Count a win or loss whenever this team appears in a completed game.
    games.forEach(game => {
        if(game[0] !== season){
            if(season !== "" && seasonResults.length > 0){
                gameLogs.push({ type: "season", season });
                gameLogs.push(...seasonResults);
            }
            season = game[0];
            seasonResults = [];
        }

        if(team.includes(game[2])){
            if(parseInt(game[4]) > parseInt(game[5])){
                wins++;
                seasonResults.push({ type: "result", winner: "W vs " + teamNameFromId(teamIDs, game[3]), score: `${game[4]}-${game[5]}`});
            } else if(parseInt(game[4]) < parseInt(game[5])){
                losses++;
                seasonResults.push({ type: "result", winner: "L vs " + teamNameFromId(teamIDs, game[3]), score: `${game[5]}-${game[4]}`});
            }
            goalsFor+=parseInt(game[4]);
            goalsAgainst+=parseInt(game[5]);
        }

        if(team.includes(game[3])){
            if(parseInt(game[5]) > parseInt(game[4])){
                wins++;
                seasonResults.push({ type: "result", winner: "W vs " + teamNameFromId(teamIDs, game[2]), score: `${game[5]}-${game[4]}`});
            } else if(parseInt(game[5]) < parseInt(game[4])){
                losses++;
                seasonResults.push({ type: "result", winner: "L vs " + teamNameFromId(teamIDs, game[2]), score: `${game[4]}-${game[5]}`});
            }
            goalsFor+=parseInt(game[5]);
            goalsAgainst+=parseInt(game[4]);
        }
    });

    if(season !== "" && seasonResults.length > 0){
        gameLogs.push({ type: "season", season });
        gameLogs.push(...seasonResults);
    }

    document.getElementById("teamResults").getElementsByClassName("overallRecord")[0].getElementsByTagName("p")[0].innerHTML = wins + " - " + losses;
    document.getElementById("teamResults").getElementsByClassName("overallRecord")[0].getElementsByTagName("p")[1].innerHTML = "GF " + goalsFor + " - " + goalsAgainst + " GA";
    let tableBody = document.getElementById("teamResults").getElementsByClassName("historicalResults")[0];
    tableBody.replaceChildren();

    gameLogs.forEach(game => {
        const row = document.createElement("tr");

        if(game.type === "season"){
            const curSeason = document.createElement("td");
            curSeason.colSpan = 2;
            curSeason.textContent = game.season;
            curSeason.classList.add("season-header");
            row.appendChild(curSeason);
        }
        else{
            const winningTeam = document.createElement("td");
            winningTeam.textContent = game.winner;
            const scoreLine = document.createElement("td");
            scoreLine.textContent = game.score;
            row.appendChild(winningTeam);
            row.appendChild(scoreLine);
        }

        tableBody.appendChild(row);
    });


    tableBody = document.getElementById("seasonResults").getElementsByClassName("historicalResults")[0];
    tableBody.replaceChildren();

    const historicalTeams = seasonTeams.slice(1);
    const teamSeasonIDs = new Set(team.slice(2).filter(Boolean));
    const selectedTeamSeasons = historicalTeams.filter(seasonTeam => teamSeasonIDs.has(seasonTeam[1]));
    const seasons = [...new Set(selectedTeamSeasons.map(seasonTeam => seasonTeam[0]))];
    const seasonRecords = await Promise.all(seasons.map(async currentSeason => {
        const selectedSeasonTeam = selectedTeamSeasons.find(seasonTeam => seasonTeam[0] === currentSeason);
        const standings = await getSeasonStandings(games.slice(1), historicalTeams, currentSeason);
        const divisionStandings = standings.teams
            .filter(seasonTeam => seasonTeam.division === selectedSeasonTeam[3])
            .sort((a, b) => compareTeamRecords(a.record, b.record));
        const placement = divisionStandings.findIndex(seasonTeam => seasonTeam.id === selectedSeasonTeam[1]) + 1;
        const record = divisionStandings.find(seasonTeam => seasonTeam.id === selectedSeasonTeam[1]);

        if (!record || placement === 0) return null;
        return [
            currentSeason,
            selectedSeasonTeam[2],
            formatSeasonDivision(currentSeason, selectedSeasonTeam[3]),
            formatPlacement(placement),
            `${record.record[1]}-${record.record[2]}`
        ];
    }));

    seasonRecords.filter(Boolean).forEach(record => {
        const row = document.createElement("tr");
        record.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });
        tableBody.appendChild(row);
    });
}

function isCurTeam(teams, teamId) {
    const team = teams.find(candidate => candidate.includes(String(teamId)));
    return Boolean(team && team[1] !== "N/A");
}

async function updateStreaks(teams, games){
    let winStreaks = [];
    let lossStreaks = [];
    let curWinStreaks = [];
    let curLossStreaks = [];
    let biggestBlowouts = [];
    // Count a win or loss whenever this team appears in a completed game.
    teams.forEach(team => {
        let winStreak = 0;
        let startDate = "";
        let lossStreak = 0;
        games.forEach(game => {
            if(team.includes(game[2])){
                if(parseInt(game[4]) > parseInt(game[5])){
                    if(lossStreaks.length < 10 || lossStreak > lossStreaks[lossStreaks.length-1][1]){
                        lossStreaks = adjustStreakRanking(lossStreaks, [team[0], lossStreak,  startDate + " - " + game[1]]);
                    }
                    lossStreak = 0;
                    winStreak++;
                    if(winStreak == 1){
                        startDate = game[1];
                    }
                    if(team[1] != "N/A" && isCurTeam(teams, game[3]) && (biggestBlowouts.length < 10 || parseInt(game[4])-parseInt(game[5]) > Math.abs(parseInt(biggestBlowouts[biggestBlowouts.length-1][4])-parseInt(biggestBlowouts[biggestBlowouts.length-1][5])))){
                        biggestBlowouts = adjustBlowoutRanking(biggestBlowouts, game);
                    }
                } else if(parseInt(game[4]) < parseInt(game[5])){
                    if(winStreaks.length < 10 || winStreak > winStreaks[winStreaks.length-1][1]){
                        winStreaks = adjustStreakRanking(winStreaks, [team[0], winStreak,  startDate + " - " + game[1]]);
                    }
                    winStreak = 0;
                    lossStreak++;
                    if(lossStreak == 1){
                        startDate = game[1];
                    }
                }
            }
            if(team.includes(game[3])){
                if(parseInt(game[5]) > parseInt(game[4])){
                    if(lossStreaks.length < 10 || lossStreak > lossStreaks[lossStreaks.length-1][1]){
                        lossStreaks = adjustStreakRanking(lossStreaks, [team[0], lossStreak,  startDate + " - " + game[1]]);
                    }
                    lossStreak = 0;
                    winStreak++;
                    if(winStreak == 1){
                        startDate = game[1];
                    }
                    if(team[1] != "N/A" && isCurTeam(teams, game[2]) && (biggestBlowouts.length < 10 || parseInt(game[5])-parseInt(game[4]) > Math.abs(parseInt(biggestBlowouts[biggestBlowouts.length-1][4])-parseInt(biggestBlowouts[biggestBlowouts.length-1][5])))){
                        biggestBlowouts = adjustBlowoutRanking(biggestBlowouts, [game[0], game[1], game[3], game[2], game[5], game[4]]);
                    }
                } else if(parseInt(game[5]) < parseInt(game[4])) {
                    if(winStreaks.length < 10 || winStreak > winStreaks[winStreaks.length-1][1]){
                        winStreaks = adjustStreakRanking(winStreaks, [team[0], winStreak, startDate + " - " + game[1]]);
                    }
                    winStreak = 0;
                    lossStreak++;
                    if(lossStreak == 1){
                        startDate = game[1];
                    }
                }
            }
        });
        if(winStreaks.length < 10 || winStreak > winStreaks[winStreaks.length-1][1]){
            if(team[1] == "N/A"){
                winStreaks = adjustStreakRanking(winStreaks, [team[0], winStreak, startDate + " - " + games[games.length-1][1]]);
            }
            else{
                winStreaks = adjustStreakRanking(winStreaks, [team[0], winStreak, startDate + " - Current"]);
            }
        }
        if(lossStreaks.length < 10 || lossStreak > lossStreaks[lossStreaks.length-1][1]){
            if(team[1] == "N/A"){
                lossStreaks = adjustStreakRanking(lossStreaks, [team[0], lossStreak, startDate + " - " + games[games.length-1][1]]);
            }
            else{
                lossStreaks = adjustStreakRanking(lossStreaks, [team[0], lossStreak, startDate + " - Current"]);
            }
        }
        if(team[1] != "N/A" && winStreak > 1 && (curWinStreaks.length < 10 || winStreak > curWinStreaks[curWinStreaks.length-1][1])){
            curWinStreaks = adjustStreakRanking(curWinStreaks, [team[0], winStreak, startDate + " - Current"]);
        }
        if(team[1] != "N/A" && lossStreak > 1 && (curLossStreaks.length < 10 || lossStreak > curLossStreaks[curLossStreaks.length-1][1])){
            curLossStreaks = adjustStreakRanking(curLossStreaks, [team[0], lossStreak, startDate + " - Current"]);
        }
    });
    let tableBody = document.getElementById("winStreaks");
    tableBody.replaceChildren();

    winStreaks.forEach(streak => {
        // Use textContent instead of HTML strings so team names are treated as text.
        const row = document.createElement("tr");
        [streak[0], streak[1], streak[2]].forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });
        tableBody.appendChild(row);
    });

    tableBody = document.getElementById("lossStreaks");
    tableBody.replaceChildren();

    lossStreaks.forEach(streak => {
        // Use textContent instead of HTML strings so team names are treated as text.
        const row = document.createElement("tr");
        [streak[0], streak[1], streak[2]].forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });
        tableBody.appendChild(row);
    });

    tableBody = document.getElementById("curWinStreaks");
    tableBody.replaceChildren();

    curWinStreaks.forEach(streak => {
        // Use textContent instead of HTML strings so team names are treated as text.
        const row = document.createElement("tr");
        [streak[0], streak[1], streak[2]].forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });
        tableBody.appendChild(row);
    });

    tableBody = document.getElementById("curLossStreaks");
    tableBody.replaceChildren();

    curLossStreaks.forEach(streak => {
        // Use textContent instead of HTML strings so team names are treated as text.
        const row = document.createElement("tr");
        [streak[0], streak[1], streak[2]].forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });
        tableBody.appendChild(row);
    });

    tableBody = document.getElementById("biggestBlowouts");
    tableBody.replaceChildren();

    biggestBlowouts.forEach(blowout => {
        // Use textContent instead of HTML strings so team names are treated as text.
        const row = document.createElement("tr");
        [teamNameFromId(teams, blowout[2]) + " vs " + teamNameFromId(teams, blowout[3]), blowout[4] + "-" + blowout[5], blowout[1]].forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });
        tableBody.appendChild(row);
    });
}

function adjustStreakRanking(array, entry){
    if(array.length >= 10 && entry[1] > array[9][1]){
        array.pop();
        array.push(entry);
    }
    else if(array.length < 10){
        array.push(entry);
    }
    array.sort((a, b) => {
        return b[1] - a[1];
    });
    return array;
}
function adjustBlowoutRanking(array, entry){
    if(array.length >= 10 && Math.abs(parseInt(entry[4])-parseInt(entry[5])) > Math.abs(parseInt(array[9][4])-parseInt(array[9][5]))){
        array.pop();
        array.push(entry);
    }
    else if(array.length < 10){
        array.push(entry);
    }
    array.sort((a, b) => {
        return Math.abs(parseInt(b[4])-parseInt(b[5]))-Math.abs(parseInt(a[4])-parseInt(a[5]));
    });
    return array;
}

updateLastUpdatedDisplay();