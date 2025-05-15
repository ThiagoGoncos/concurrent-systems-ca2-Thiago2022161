const GRID_SIZE = 10;
const PLAYER_PLACEHOLDER_ID_1 = 'player1';
const PLAYER_PLACEHOLDER_ID_2 = 'player2';


const PLAYER_VISUAL_IDENTITIES = {
    [PLAYER_PLACEHOLDER_ID_1]: { name: "P1", uiTextClass: 'player1-text-style', cellBgClass: 'occupied-by-player1', monsterTextClass: 'monster-text-player1', edgeZoneClass: 'player1-edge-zone' },
    [PLAYER_PLACEHOLDER_ID_2]: { name: "P2", uiTextClass: 'player2-text-style', cellBgClass: 'occupied-by-player2', monsterTextClass: 'monster-text-player2', edgeZoneClass: 'player2-edge-zone' },
};
const MONSTER_EMOJIS = {
    vampire: '🧛',
    werewolf: '🐺',
    ghost: '👻'
};
const MONSTER_MAX_MOVEMENT_RANGE = 3;
const INITIAL_MONSTERS_PER_PLAYER = 10;

const PLAYER_EDGES = {
    [PLAYER_PLACEHOLDER_ID_1]: { type: 'row', index: 0 },
    [PLAYER_PLACEHOLDER_ID_2]: { type: 'row', index: GRID_SIZE - 1 },
};

let currentPlayerId = null; 
let selectedMonsterType = null;
let selectedMonsterOnBoard = null;
let boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null)); 
let monsters = {}; 
let playerStats = {};
let placementMode = false;
let allPlayersSetupComplete = false; 
let localPlayerInfo = { id: null, username: null }; 
let gameId = null; 

const menuView = document.getElementById('menu-view');
const lobbyView = document.getElementById('lobby-view');
const gameView = document.getElementById('game-view');

const usernameInput = document.getElementById('username-input');
const connectBtn = document.getElementById('connect-btn');
const totalGamesDisplay = document.getElementById('total-games-display');
const playerStatsDisplay = document.getElementById('player-stats-display');
const lobbyMessage = document.getElementById('lobby-message');

const gameBoard = document.getElementById('game-board');
const turnInfo = document.getElementById('turn-info');
const p1UsernameDisplay = document.getElementById('p1-username-display');
const p1MonstersEl = document.getElementById('p1-monsters');
const p1RemovedEl = document.getElementById('p1-removed');
const p2UsernameDisplay = document.getElementById('p2-username-display');
const p2MonstersEl = document.getElementById('p2-monsters');
const p2RemovedEl = document.getElementById('p2-removed');

const gameLog = document.getElementById('game-log');
const monsterTypeButtons = [
    document.getElementById('vampire-btn'),
    document.getElementById('werewolf-btn'),
    document.getElementById('ghost-btn')
];
const endTurnBtn = document.getElementById('end-turn-btn');

const messageBox = document.getElementById('message-box');
const messageText = document.getElementById('message-text');
const messageOkBtn = document.getElementById('message-ok-btn');

let socket;

function showMenuView() {
    menuView.classList.remove('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.add('hidden');
    if (connectBtn) { 
        connectBtn.disabled = false;
        connectBtn.textContent = "Join / Start Game";
    }
    console.log("Showing Menu View");
}

function showLobbyView(message = "Looking for an opponent...") {
    menuView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    gameView.classList.add('hidden');
    if (lobbyMessage) lobbyMessage.textContent = message; 
    console.log("Showing Lobby View");
}

function showGameView() {
    menuView.classList.add('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    console.log("Showing Game View");
    initializeBoard(); 
}

function getPlayerName(pId) {
    if (localPlayerInfo && localPlayerInfo.id === pId && localPlayerInfo.username) {
        return localPlayerInfo.username;
    }
    return playerStats[pId]?.username || `Player ${pId}`;
}

function logMessage(message) {
    if (!gameLog) return;
    const p = document.createElement('p');
    p.textContent = message;
    gameLog.appendChild(p);
    gameLog.scrollTop = gameLog.scrollHeight;
}

function showMessage(text) {
    if (!messageBox || !messageText) return;
    messageText.textContent = text;
    messageBox.classList.remove('hidden');
}
if (messageOkBtn) { 
    messageOkBtn.addEventListener('click', () => {
        if (messageBox) messageBox.classList.add('hidden');
    });
}


function clearSelection() {
    selectedMonsterType = null;
    selectedMonsterOnBoard = null;
    placementMode = false;
    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
    if (gameView.classList.contains('hidden') || !gameBoard) return;
    renderBoard();
}

function initializeBoard() {
    if (!gameBoard) return;
    gameBoard.innerHTML = '';
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            const cell = document.createElement('div');
            cell.classList.add('cell');
            cell.dataset.x = x;
            cell.dataset.y = y;
            cell.addEventListener('click', () => onCellClick(x, y));
            gameBoard.appendChild(cell);
        }
    }
    renderBoard();
}

function renderBoard() {
    if (gameView.classList.contains('hidden') || !gameBoard) return;

    const cells = gameBoard.querySelectorAll('.cell');
    cells.forEach(cell => {
        const x = parseInt(cell.dataset.x);
        const y = parseInt(cell.dataset.y);
        const monster = boardState[y] ? boardState[y][x] : null;

        let cellClassesToKeep = ['cell'];

        cell.innerHTML = '';
        cell.className = cellClassesToKeep.join(' ');

        if (monster && monster.type && monster.owner) {
            const monsterEmojiSpan = document.createElement('span');
            monsterEmojiSpan.textContent = MONSTER_EMOJIS[monster.type] || '?';
            const ownerVisuals = PLAYER_VISUAL_IDENTITIES[monster.owner] || playerStats[monster.owner]?.visuals;
            if (ownerVisuals) {
                cell.classList.add(ownerVisuals.cellBgClass);
                monsterEmojiSpan.classList.add(ownerVisuals.monsterTextClass);
            } else { 
                 cell.classList.add('occupied-by-default'); 
            }
            cell.appendChild(monsterEmojiSpan);
        }

        if (selectedMonsterOnBoard && selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) {
            cell.classList.add('selected');
        } else if (selectedMonsterOnBoard && isValidMove(selectedMonsterOnBoard, x, y)) {
            cell.classList.add('valid-move');
        }
    });
}

function updatePlayerStatsUI() {
    if (totalGamesDisplay && localPlayerInfo.username && playerStatsDisplay) {
        const localUserStats = playerStats[localPlayerInfo.username]; 
        if (localUserStats) {
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: ${localUserStats.wins || 0} / Losses: ${localUserStats.losses || 0})`;
        } else {
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username || "N/A"}</span> (Wins: 0 / Losses: 0)`;
        }
    }

    const gamePlayerIds = Object.keys(playerStats).filter(id => playerStats[id].hasOwnProperty('monstersOnBoard')); 

    if (p1UsernameDisplay && p1MonstersEl && p1RemovedEl) {
        const p1Data = playerStats[gamePlayerIds[0]];
        if (p1Data) {
            p1UsernameDisplay.textContent = p1Data.username || "Player 1";
            p1MonstersEl.textContent = p1Data.monstersOnBoard || 0;
            p1RemovedEl.textContent = p1Data.removedCount || 0;
            const p1Visuals = PLAYER_VISUAL_IDENTITIES[gamePlayerIds[0]] || PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1];
            if(p1Visuals) p1UsernameDisplay.parentElement.querySelector('h2').className = `text-xl ${p1Visuals.uiTextClass}`;

        } else {
            p1UsernameDisplay.textContent = "Player 1";
            p1MonstersEl.textContent = 0;
            p1RemovedEl.textContent = 0;
        }
    }

    if (p2UsernameDisplay && p2MonstersEl && p2RemovedEl) {
        const p2Data = playerStats[gamePlayerIds[1]]; 
        if (p2Data) {
            p2UsernameDisplay.textContent = p2Data.username || "Player 2";
            p2MonstersEl.textContent = p2Data.monstersOnBoard || 0;
            p2RemovedEl.textContent = p2Data.removedCount || 0;
            const p2Visuals = PLAYER_VISUAL_IDENTITIES[gamePlayerIds[1]] || PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_2];
            if(p2Visuals) p2UsernameDisplay.parentElement.querySelector('h2').className = `text-xl ${p2Visuals.uiTextClass}`;
        } else {
            p2UsernameDisplay.textContent = "Player 2";
            p2MonstersEl.textContent = 0;
            p2RemovedEl.textContent = 0;
        }
    }
}

function updateTurnInfo() {
    if (gameView.classList.contains('hidden') || !turnInfo) return;
    if (!currentPlayerId || !playerStats[currentPlayerId]) {
        turnInfo.textContent = "Waiting for game details...";
        return;
    }

    const playerVisuals = PLAYER_VISUAL_IDENTITIES[currentPlayerId] || playerStats[currentPlayerId]?.visuals;
    const playerNameDisplay = getPlayerName(currentPlayerId);
    let turnMessage = `${playerNameDisplay}'s Turn`;

    const stats = playerStats[currentPlayerId];
    if (stats) {
        if (!allPlayersSetupComplete && !stats.setupComplete) {
            turnMessage += ` (Setup: ${stats.monstersOnBoard || 0}/${INITIAL_MONSTERS_PER_PLAYER} monsters placed)`;
        } else if (allPlayersSetupComplete) {
            turnMessage += ` (${stats.monstersMovedThisTurn || 0}/${stats.maxMonstersToMove || 5} monsters moved)`;
        } else if (stats.setupComplete && !allPlayersSetupComplete) {
            turnMessage += ` (Initial placement complete. Waiting for opponent.)`;
        }
    }
    turnInfo.textContent = turnMessage;
    if (playerVisuals) {
        turnInfo.className = `text-center mb-4 text-xl ${playerVisuals.uiTextClass}`;
    } else {
        turnInfo.className = `text-center mb-4 text-xl`; 
    }
}


function updateEndTurnButtonState() {
    if (gameView.classList.contains('hidden') || !endTurnBtn) return;

    const isMyTurn = currentPlayerId === localPlayerInfo.id;
    endTurnBtn.disabled = !isMyTurn;

    monsterTypeButtons.forEach(btn => {
        const localStats = playerStats[localPlayerInfo.id];
        if (!isMyTurn || (localStats?.setupComplete && allPlayersSetupComplete)) {
            btn.disabled = true;
        } else if (localStats && !localStats.setupComplete) {
            btn.disabled = (localStats.monstersOnBoard || 0) >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
        } else {
            btn.disabled = true;
        }
    });
}

function onCellClick(x, y) {
    if (!socket || !socket.connected) {
        showMessage("Not connected to the server.");
        return;
    }
    if (currentPlayerId !== localPlayerInfo.id) { 
        showMessage("It's not your turn!");
        return;
    }
    if (!gameId) {
        showMessage("Not currently in a game.");
        return;
    }

    const currentLocalPlayerStats = playerStats[localPlayerInfo.id];

    if (!allPlayersSetupComplete && currentLocalPlayerStats && !currentLocalPlayerStats.setupComplete) {
        if (placementMode && selectedMonsterType) {
            socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });
            selectedMonsterType = null;
            placementMode = false;
            monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
        } else {
            showMessage("Select a monster type to place first.");
        }
    } else if (allPlayersSetupComplete) {
        const clickedCellMonster = boardState[y] ? boardState[y][x] : null;

        if (clickedCellMonster && clickedCellMonster.owner === localPlayerInfo.id && !clickedCellMonster.hasMovedThisTurn) {
            if (currentLocalPlayerStats && (currentLocalPlayerStats.monstersMovedThisTurn || 0) < (currentLocalPlayerStats.maxMonstersToMove || 5)) {
                selectedMonsterOnBoard = clickedCellMonster;
                placementMode = false;
                logMessage(`Selected your ${selectedMonsterOnBoard.type} at (${x},${y}). Click target square to move.`);
                renderBoard();
            } else {
                showMessage("Move limit reached for this turn, or monster cannot move.");
            }
        } else if (selectedMonsterOnBoard) {
            socket.emit('actionMoveMonster', { gameId: gameId, monsterId: selectedMonsterOnBoard.id, newX: x, newY: y });
            selectedMonsterOnBoard = null;
            renderBoard();
        } else {
        }
    }
}

function isValidMove(monster, targetX, targetY) {
    if (!monster || monster.hasMovedThisTurn) return false;
    if (monster.owner !== localPlayerInfo.id) return false;

    const dx = Math.abs(targetX - monster.x);
    const dy = Math.abs(targetY - monster.y);

    if (dx === 0 && dy === 0) return false;

    const targetCellContent = boardState[targetY] ? boardState[targetY][targetX] : null;
    if (targetCellContent && targetCellContent.owner === monster.owner) {
        return false;
    }
    if ((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) {
        return Math.max(dx, dy) <= MONSTER_MAX_MOVEMENT_RANGE;
    }
    if (dx === dy && dx >= 1 && dx <= 2) {
        return true;
    }
    return false;
}

monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        if (currentPlayerId !== localPlayerInfo.id || !playerStats[localPlayerInfo.id] || (playerStats[localPlayerInfo.id].setupComplete && allPlayersSetupComplete)) {
            return;
        }
        if (selectedMonsterOnBoard) clearSelection();

        const localStats = playerStats[localPlayerInfo.id];
        if (localStats && !localStats.setupComplete && (localStats.monstersOnBoard || 0) < INITIAL_MONSTERS_PER_PLAYER) {
            const type = button.dataset.type;
            if (selectedMonsterType === type) {
                selectedMonsterType = null; placementMode = false; button.classList.remove('selected-type');
            } else {
                selectedMonsterType = type; placementMode = true;
                monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                button.classList.add('selected-type');
                logMessage(`Selected ${type} for placement. Click on your edge to place.`);
            }
        } else if (localStats && localStats.setupComplete && !allPlayersSetupComplete) {
             showMessage("Your initial placement is complete. Click 'End Turn'.");
        } else if (localStats && (localStats.monstersOnBoard || 0) >= INITIAL_MONSTERS_PER_PLAYER) {
             showMessage(`You have placed your ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Click 'End Turn'.`);
        }
        updateEndTurnButtonState();
    });
});

if (endTurnBtn) { 
    endTurnBtn.addEventListener('click', () => {
        if (!socket || !socket.connected) { showMessage("Not connected."); return; }
        if (currentPlayerId !== localPlayerInfo.id) { showMessage("Not your turn."); return; }
        if (!gameId) { showMessage("Not in a game."); return; }

        const localStats = playerStats[localPlayerInfo.id];
        if (localStats && !localStats.setupComplete && (localStats.monstersOnBoard || 0) < INITIAL_MONSTERS_PER_PLAYER) {
            showMessage(`You must place ${INITIAL_MONSTERS_PER_PLAYER} monsters. You have placed ${localStats.monstersOnBoard || 0}.`);
            return;
        }
        socket.emit('actionEndTurn', { gameId: gameId });
    });
}

document.addEventListener('DOMContentLoaded', () => {
    showMenuView();

    if (connectBtn) {
        connectBtn.addEventListener('click', () => {
            const enteredUsername = usernameInput.value.trim();
            if (enteredUsername === "") {
                showMessage("Please enter a username.");
                return;
            }

            connectBtn.disabled = true;
            connectBtn.textContent = "Connecting...";
            logMessage(`Attempting to connect as ${enteredUsername}...`);

            socket = io({
                reconnectionAttempts: 3,
                timeout: 5000,
            });

            socket.on('connect', () => {
                console.log('Successfully connected to server with ID:', socket.id);
                logMessage(`Connected! Registering username: ${enteredUsername}.`);
                localPlayerInfo.username = enteredUsername;
                localPlayerInfo.id = socket.id; 

                socket.emit('registerUser', { username: enteredUsername });
            });

            socket.on('initialStats', (data) => {
                console.log('Received initial stats:', data);
                if (totalGamesDisplay) totalGamesDisplay.textContent = data.totalGames || 0;

                localPlayerInfo.username = data.username;

                playerStats[data.username] = data.userStats;

                updatePlayerStatsUI(); 

                showLobbyView("Registered! Waiting for server instructions...");
            });


            socket.on('disconnect', (reason) => {
                console.log('Disconnected from server:', reason);
                logMessage(`Disconnected: ${reason}. Please try to reconnect.`);
                showMessage(`Disconnected from server: ${reason}.`);
                showMenuView();
                gameId = null;
                currentPlayerId = null;
                boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null));
                monsters = {};
                allPlayersSetupComplete = false;
            });

            socket.on('connect_error', (err) => {
                console.error('Connection failed:', err);
                logMessage(`Connection Error: ${err.message}. Ensure server is running.`);
                showMessage(`Could not connect to server: ${err.message}.`);
                showMenuView();
                if(socket) socket.disconnect();
            });

            socket.on('registrationError', (data) => {
                console.error('Registration Error:', data.message);
                showMessage(`Registration Error: ${data.message}`);
                showMenuView();
            });

        });
    } else {
        console.error("Connect button not found!");
    }

    updatePlayerStatsUI();
    updateTurnInfo();
    updateEndTurnButtonState();
    initializeBoard();

    logMessage("Welcome to Monster Mayhem! Please enter your username to join.");
});

// AI-Assisted Development Notice:
// The initial core game logic and fundamental functionalities within this file
// were developed with the assistance of generative AI.
//
// Subsequent modifications or extensions, particularly those related to
// web server implementation, concurrency management, database integration,
// or other non-core game features, may have been developed independently
// and are not covered by this initial notice unless specified otherwise
// for those particular changes.
