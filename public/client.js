const GRID_SIZE = 10;
const PLAYER_PLACEHOLDER_ID_1 = 'player1_placeholder';
const PLAYER_PLACEHOLDER_ID_2 = 'player2_placeholder';

const PLAYER_VISUAL_IDENTITIES = {
    [PLAYER_PLACEHOLDER_ID_1]: { name: "P1", uiTextClass: 'player1-text-style', cellBgClass: 'occupied-by-player1', monsterTextClass: 'monster-text-player1', edgeZoneClass: 'player1-edge-zone' },
    [PLAYER_PLACEHOLDER_ID_2]: { name: "P2", uiTextClass: 'player2-text-style', cellBgClass: 'occupied-by-player2', monsterTextClass: 'monster-text-player2', edgeZoneClass: 'player2-edge-zone' },
};
const MONSTER_EMOJIS = { vampire: '🧛', werewolf: '🐺', ghost: '👻' };
const MONSTER_MAX_MOVEMENT_RANGE = 3;
const INITIAL_MONSTERS_PER_PLAYER = 10;

let currentPlayerId = null;
let selectedMonsterType = null;
let selectedMonsterOnBoard = null;
let boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null));
let playerStats = {}; 
let menuPlayerStats = {}; 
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
].filter(btn => btn != null); 
const endTurnBtn = document.getElementById('end-turn-btn');
const messageBox = document.getElementById('message-box');
const messageText = document.getElementById('message-text');
const messageOkBtn = document.getElementById('message-ok-btn');

let socket;

function showMenuView() {
    menuView.classList.remove('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.add('hidden');
    if (connectBtn) { connectBtn.disabled = false; connectBtn.textContent = "Join / Start Game"; }
    updateMenuStatsUI(); 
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
    return playerStats[pId]?.username || localPlayerInfo?.username || `Player ${pId}`;
}
function logMessage(message) {
    if (!gameLog) return;
    const p = document.createElement('p'); p.textContent = message;
    gameLog.appendChild(p); gameLog.scrollTop = gameLog.scrollHeight;
}
function showMessage(text) {
    if (!messageBox || !messageText) return;
    messageText.textContent = text; messageBox.classList.remove('hidden');
}
if (messageOkBtn) messageOkBtn.addEventListener('click', () => { if (messageBox) messageBox.classList.add('hidden'); });

function clearSelection() {
    selectedMonsterType = null; selectedMonsterOnBoard = null; placementMode = false;
    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
    if (!gameView.classList.contains('hidden')) renderBoard();
}

function initializeBoard() {
    if (!gameBoard) return;
    gameBoard.innerHTML = '';
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            const cell = document.createElement('div');
            cell.classList.add('cell'); cell.dataset.x = x; cell.dataset.y = y;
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
        const x = parseInt(cell.dataset.x); const y = parseInt(cell.dataset.y);
        const monster = boardState[y] ? boardState[y][x] : null;
        cell.innerHTML = ''; cell.className = 'cell'; 

        if (monster && monster.type && monster.owner) {
            const monsterEmojiSpan = document.createElement('span');
            monsterEmojiSpan.textContent = MONSTER_EMOJIS[monster.type] || '?';
            const ownerVisuals = playerStats[monster.owner]?.visualIdentity || PLAYER_VISUAL_IDENTITIES[monster.owner] || PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1];
            if (ownerVisuals) {
                cell.classList.add(ownerVisuals.cellBgClass);
                monsterEmojiSpan.classList.add(ownerVisuals.monsterTextClass);
            } else { cell.classList.add('occupied-by-default'); }
            cell.appendChild(monsterEmojiSpan);
        }
        if (selectedMonsterOnBoard && selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) cell.classList.add('selected');
        else if (selectedMonsterOnBoard && isValidMove(selectedMonsterOnBoard, x, y)) cell.classList.add('valid-move');
    });
}

function updateMenuStatsUI() {
    if (totalGamesDisplay) totalGamesDisplay.textContent = menuPlayerStats.totalGamesPlayedGlobally || 0;
    if (playerStatsDisplay) {
        const stats = menuPlayerStats[localPlayerInfo.username];
        if (stats) {
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: ${stats.wins || 0} / Losses: ${stats.losses || 0})`;
        } else if (localPlayerInfo.username) {
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">${localPlayerInfo.username}</span> (Wins: 0 / Losses: 0)`;
        } else {
            playerStatsDisplay.innerHTML = `<span class="font-bold text-teal-400">N/A</span> (Wins: 0 / Losses: 0)`;
        }
    }
}

function updateInGamePlayerDisplays() {
    if (gameView.classList.contains('hidden')) return;

    const gamePlayerIds = Object.keys(playerStats).filter(id => playerStats[id] && playerStats[id].hasOwnProperty('monstersOnBoardCount'));
    let p1Data, p2Data;
    if (gamePlayerIds.length > 0) {
        if (gamePlayerIds[0] === localPlayerInfo.id && gamePlayerIds.length > 1) {
            p1Data = playerStats[gamePlayerIds[0]];
            p2Data = playerStats[gamePlayerIds[1]];
        } else if (gamePlayerIds.length > 1 && gamePlayerIds[1] === localPlayerInfo.id) {
            p1Data = playerStats[gamePlayerIds[1]]; 
            p2Data = playerStats[gamePlayerIds[0]]; 
        } else { 
            p1Data = playerStats[gamePlayerIds[0]];
            if (gamePlayerIds.length > 1) p2Data = playerStats[gamePlayerIds[1]];
        }
    }

    p1Data = p1Data || { username: "Player 1", monstersOnBoardCount: 0, removedCount: 0 };
    p2Data = p2Data || { username: "Player 2", monstersOnBoardCount: 0, removedCount: 0 };

    if (p1UsernameDisplay && p1MonstersEl && p1RemovedEl) {
        p1UsernameDisplay.textContent = p1Data.username;
        p1MonstersEl.textContent = p1Data.monstersOnBoardCount;
        p1RemovedEl.textContent = p1Data.removedCount;
        const p1Visuals = PLAYER_VISUAL_IDENTITIES[p1Data.id] || PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1];
        if(p1Visuals && p1UsernameDisplay.parentElement) p1UsernameDisplay.parentElement.querySelector('h2').className = `text-xl ${p1Visuals.uiTextClass}`;
    }
    if (p2UsernameDisplay && p2MonstersEl && p2RemovedEl) {
        p2UsernameDisplay.textContent = p2Data.username;
        p2MonstersEl.textContent = p2Data.monstersOnBoardCount;
        p2RemovedEl.textContent = p2Data.removedCount;
        const p2Visuals = PLAYER_VISUAL_IDENTITIES[p2Data.id] || PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_2];
        if(p2Visuals && p2UsernameDisplay.parentElement) p2UsernameDisplay.parentElement.querySelector('h2').className = `text-xl ${p2Visuals.uiTextClass}`;
    }
}

function updateTurnInfo() {
    if (gameView.classList.contains('hidden') || !turnInfo) return;
    if (!currentPlayerId || !playerStats[currentPlayerId]) {
        turnInfo.textContent = "Waiting for game details..."; return;
    }
    const playerVisuals = playerStats[currentPlayerId]?.visualIdentity || PLAYER_VISUAL_IDENTITIES[currentPlayerId] || PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1];
    const playerNameDisplay = getPlayerName(currentPlayerId);
    let turnMessage = `${playerNameDisplay}'s Turn`;
    const stats = playerStats[currentPlayerId];
    if (stats) {
        if (!allPlayersSetupComplete && !stats.setupComplete) turnMessage += ` (Setup: ${stats.monstersOnBoardCount || 0}/${INITIAL_MONSTERS_PER_PLAYER} monsters)`;
        else if (allPlayersSetupComplete) turnMessage += ` (${stats.monstersMovedThisTurn || 0}/${stats.maxMonstersToMove || 5} monsters moved)`;
        else if (stats.setupComplete && !allPlayersSetupComplete) turnMessage += ` (Placement complete. Waiting...)`;
    }
    turnInfo.textContent = turnMessage;
    turnInfo.className = `text-center mb-4 text-xl ${playerVisuals?.uiTextClass || ''}`;
}

function updateEndTurnButtonState() {
    if (gameView.classList.contains('hidden') || !endTurnBtn) return;
    const isMyTurn = currentPlayerId === localPlayerInfo.id;
    endTurnBtn.disabled = !isMyTurn;
    monsterTypeButtons.forEach(btn => {
        const localStats = playerStats[localPlayerInfo.id];
        if (!isMyTurn || (localStats?.setupComplete && allPlayersSetupComplete)) btn.disabled = true;
        else if (localStats && !localStats.setupComplete) btn.disabled = (localStats.monstersOnBoardCount || 0) >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
        else btn.disabled = true;
    });
}

function onCellClick(x, y) {
    if (!socket || !socket.connected) { showMessage("Not connected."); return; }
    if (currentPlayerId !== localPlayerInfo.id) { showMessage("It's not your turn!"); return; }
    if (!gameId) { showMessage("Not in a game."); return; }
    const currentLocalPlayerGameStats = playerStats[localPlayerInfo.id];
    if (!allPlayersSetupComplete && currentLocalPlayerGameStats && !currentLocalPlayerGameStats.setupComplete) {
        if (placementMode && selectedMonsterType) {
            socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });
            selectedMonsterType = null; placementMode = false;
            monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
        } else { showMessage("Select a monster type to place."); }
    } else if (allPlayersSetupComplete) {
        const clickedCellMonster = boardState[y] ? boardState[y][x] : null;
        if (clickedCellMonster && clickedCellMonster.owner === localPlayerInfo.id && !clickedCellMonster.hasMovedThisTurn) {
            if (currentLocalPlayerGameStats && (currentLocalPlayerGameStats.monstersMovedThisTurn || 0) < (currentLocalPlayerGameStats.maxMonstersToMove || 5)) {
                selectedMonsterOnBoard = clickedCellMonster; placementMode = false;
                logMessage(`Selected ${selectedMonsterOnBoard.type} at (${x},${y}).`); renderBoard();
            } else { showMessage("Move limit or monster cannot move.");}
        } else if (selectedMonsterOnBoard) {
            socket.emit('actionMoveMonster', { gameId: gameId, monsterId: selectedMonsterOnBoard.id, newX: x, newY: y });
            selectedMonsterOnBoard = null; renderBoard();
        }
    }
}

function isValidMove(monster, targetX, targetY) {
    if (!monster || monster.hasMovedThisTurn || monster.owner !== localPlayerInfo.id) return false;
    const dx = Math.abs(targetX - monster.x); const dy = Math.abs(targetY - monster.y);
    if (dx === 0 && dy === 0) return false;
    const targetCellContent = boardState[targetY] ? boardState[targetY][targetX] : null;
    if (targetCellContent && targetCellContent.owner === monster.owner) return false;
    if ((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) return Math.max(dx, dy) <= MONSTER_MAX_MOVEMENT_RANGE;
    if (dx === dy && dx >= 1 && dx <= 2) return true;
    return false;
}

monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        const localStats = playerStats[localPlayerInfo.id];
        if (currentPlayerId !== localPlayerInfo.id || !localStats || (localStats.setupComplete && allPlayersSetupComplete)) return;
        if (selectedMonsterOnBoard) clearSelection();
        if (!localStats.setupComplete && (localStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
            const type = button.dataset.type;
            selectedMonsterType = (selectedMonsterType === type) ? null : type;
            placementMode = !!selectedMonsterType;
            monsterTypeButtons.forEach(btn => btn.classList.toggle('selected-type', btn === button && placementMode));
            if(placementMode) logMessage(`Selected ${type} for placement.`);
        } else { showMessage("Cannot select monster type now."); }
        updateEndTurnButtonState();
    });
});

if (endTurnBtn) endTurnBtn.addEventListener('click', () => {
    if (!socket || !socket.connected) { showMessage("Not connected."); return; }
    if (currentPlayerId !== localPlayerInfo.id) { showMessage("Not your turn."); return; }
    if (!gameId) { showMessage("Not in a game."); return; }
    const localStats = playerStats[localPlayerInfo.id];
    if (localStats && !localStats.setupComplete && (localStats.monstersOnBoardCount || 0) < INITIAL_MONSTERS_PER_PLAYER) {
        showMessage(`Place all ${INITIAL_MONSTERS_PER_PLAYER} monsters.`); return;
    }
    socket.emit('actionEndTurn', { gameId: gameId });
});

document.addEventListener('DOMContentLoaded', () => {
    showMenuView();
    if (connectBtn) connectBtn.addEventListener('click', () => {
        const enteredUsername = usernameInput.value.trim();
        if (enteredUsername === "") { showMessage("Please enter a username."); return; }
        connectBtn.disabled = true; connectBtn.textContent = "Connecting...";
        logMessage(`Attempting to connect as ${enteredUsername}...`);
        socket = io({ reconnectionAttempts: 3, timeout: 5000 });

        socket.on('connect', () => {
            console.log('Connected to server:', socket.id);
            logMessage(`Connected! Registering as ${enteredUsername}.`);
            localPlayerInfo.username = enteredUsername;
            localPlayerInfo.id = socket.id;
            socket.emit('registerUser', { username: enteredUsername });
        });

        socket.on('initialStats', (data) => {
            console.log('Received initialStats:', data);
            menuPlayerStats.totalGamesPlayedGlobally = data.totalGames || 0;
            localPlayerInfo.username = data.username;

            menuPlayerStats[data.username] = { 
                wins: data.userStats.wins,
                losses: data.userStats.losses,
                gamesPlayed: data.userStats.gamesPlayed
            };
            updateMenuStatsUI();
        });

        socket.on('waitingForOpponent', (data) => {
            console.log('Waiting for opponent:', data.message);
            showLobbyView(data.message);
        });

        socket.on('gameStarted', (data) => {
            console.log('Game started! Data:', data);
            gameId = data.gameId;
            boardState = data.board || Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null)); 
            playerStats = {}; 

            const p1ServerId = data.players[0]?.id;
            const p2ServerId = data.players[1]?.id;

            data.players.forEach(p_server => {
                playerStats[p_server.id] = {
                    ...p_server, 
                    id: p_server.id, 
                    username: p_server.username || p_server.id,
                    monstersOnBoardCount: p_server.monstersOnBoardCount || 0,
                    visualIdentity: p_server.id === p1ServerId ? PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_1] : PLAYER_VISUAL_IDENTITIES[PLAYER_PLACEHOLDER_ID_2]
                };
            });

            currentPlayerId = data.currentPlayerId;
            allPlayersSetupComplete = data.allPlayersSetupComplete || data.players.every(p => p.setupComplete);

            logMessage(`Game ${gameId} started! Opponent: ${Object.values(playerStats).find(p => p.id !== localPlayerInfo.id)?.username || 'Unknown'}. Your turn: ${currentPlayerId === localPlayerInfo.id}`);
            
            showGameView();
            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();
        });

        socket.on('gameStateUpdate', (data) => {
            console.log('GameState Update Received:', data);
            if(data.gameId !== gameId) return; 

            boardState = data.board || boardState;
            data.players.forEach(p_server => {
                if (playerStats[p_server.id]) {
                    Object.assign(playerStats[p_server.id], p_server); 
                } else {
                    playerStats[p_server.id] = p_server; 
                }
            });
            currentPlayerId = data.currentPlayerId;
            allPlayersSetupComplete = data.allPlayersSetupComplete || data.players.every(p => p.setupComplete);

            renderBoard();
            updateInGamePlayerDisplays();
            updateTurnInfo();
            updateEndTurnButtonState();
            if (data.gameLog && data.gameLog.length > 0) {
                logMessage(data.gameLog[data.gameLog.length -1]);
            }
        });

        socket.on('globalStatsUpdate', (data) => {
            console.log('Global stats update:', data);
            menuPlayerStats.totalGamesPlayedGlobally = data.totalGames || 0;
            if (localPlayerInfo.username && data.username === localPlayerInfo.username) {
                 menuPlayerStats[localPlayerInfo.username] = {
                    ...(menuPlayerStats[localPlayerInfo.username] || {}),
                    wins: data.userStats.wins,
                    losses: data.userStats.losses,
                    gamesPlayed: data.userStats.gamesPlayed
                };
                if(menuView.classList.contains('hidden') === false) updateMenuStatsUI();
            }
        });

        socket.on('gameOver', (data) => {
            console.log('Game Over:', data);
            const winnerName = playerStats[data.winner]?.username || data.winner;
            const message = `Game Over! ${data.winner === localPlayerInfo.id ? "You Win!" : winnerName + " Wins!"}. ${data.reason || ''}`;
            logMessage(message); showMessage(message);
            if (endTurnBtn) endTurnBtn.disabled = true;
            monsterTypeButtons.forEach(btn => btn.disabled = true);
        });

        socket.on('matchmakingError', (data) => { console.error('Matchmaking Error:', data.message); showMessage(`Error: ${data.message}`); showMenuView(); });
        socket.on('registrationError', (data) => { console.error('Registration Error:', data.message); showMessage(`Error: ${data.message}`); showMenuView(); });
        socket.on('disconnect', (reason) => { console.log('Disconnected:', reason); logMessage(`Disconnected: ${reason}.`); showMessage(`Disconnected. Please rejoin.`); showMenuView(); gameId = null; currentPlayerId = null; });
        socket.on('connect_error', (err) => { console.error('Connection error:', err); logMessage(`Connection Error: ${err.message}.`); showMessage(`Connection Error.`); showMenuView(); if(socket) socket.disconnect(); });
    });
    initializeBoard(); updateMenuStatsUI(); updateTurnInfo(); updateEndTurnButtonState();
    logMessage("Welcome! Enter username to join.");
});
