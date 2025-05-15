const GRID_SIZE = 10;
const PLAYER1_ID = 'player1';
const PLAYER2_ID = 'player2'; 

const PLAYER_VISUAL_IDENTITIES = {
    [PLAYER1_ID]: { name: "One", uiTextClass: 'player1-text-style', cellBgClass: 'occupied-by-player1', monsterTextClass: 'monster-text-player1', edgeZoneClass: 'player1-edge-zone' },
    [PLAYER2_ID]: { name: "Two", uiTextClass: 'player2-text-style', cellBgClass: 'occupied-by-player2', monsterTextClass: 'monster-text-player2', edgeZoneClass: 'player2-edge-zone' },
};
const MONSTER_EMOJIS = {
    vampire: '🧛',
    werewolf: '🐺',
    ghost: '👻'
};
const MONSTER_MAX_MOVEMENT_RANGE = 3;
const INITIAL_MONSTERS_PER_PLAYER = 10;

const PLAYER_EDGES = {
    [PLAYER1_ID]: { type: 'row', index: 0 }, 
    [PLAYER2_ID]: { type: 'row', index: GRID_SIZE - 1 }, 
};

let currentPlayerId = PLAYER1_ID; 
let selectedMonsterType = null;
let selectedMonsterOnBoard = null;
let boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null));
let monsters = {}; 
let nextMonsterIdCounter = 0; 
let playerStats = {
    [PLAYER1_ID]: { monstersOnBoard: 0, removedCount: 0, monstersMovedThisTurn: 0, maxMonstersToMove: 5, setupComplete: false, username: "Player 1" },
    [PLAYER2_ID]: { monstersOnBoard: 0, removedCount: 0, monstersMovedThisTurn: 0, maxMonstersToMove: 5, setupComplete: false, username: "Player 2" },
};
let placementMode = false; 
let allPlayersSetupComplete = false; 
let localPlayerId = null; 
let gameId = null; 

const menuView = document.getElementById('menu-view');
const lobbyView = document.getElementById('lobby-view');
const gameView = document.getElementById('game-view');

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
    console.log("Showing Menu View");
}

function showLobbyView() {
    menuView.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    gameView.classList.add('hidden');
    console.log("Showing Lobby View");
}

function showGameView() {
    menuView.classList.add('hidden');
    lobbyView.classList.add('hidden');
    gameView.classList.remove('hidden');
    console.log("Showing Game View");
}

function getPlayerName(pId) {
    return playerStats[pId]?.username || `Player ${PLAYER_VISUAL_IDENTITIES[pId]?.name || 'Unknown'}`;
}

function logMessage(message) {
    const p = document.createElement('p');
    p.textContent = message;
    gameLog.appendChild(p);
    gameLog.scrollTop = gameLog.scrollHeight; 
}

function showMessage(text) {
    messageText.textContent = text;
    messageBox.classList.remove('hidden');
}
messageOkBtn.addEventListener('click', () => messageBox.classList.add('hidden'));

function clearSelection() {
    selectedMonsterType = null;
    selectedMonsterOnBoard = null;
    placementMode = false;
    monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
    renderBoard();
}

function initializeBoard() {
    gameBoard.innerHTML = ''; 
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            const cell = document.createElement('div');
            cell.classList.add('cell');
            cell.dataset.x = x;
            cell.dataset.y = y;

            for (const pId in PLAYER_EDGES) {
                const edge = PLAYER_EDGES[pId];
                const visualIdentity = PLAYER_VISUAL_IDENTITIES[pId];
                if (visualIdentity) {
                    if (edge.type === 'row' && y === edge.index) cell.classList.add(visualIdentity.edgeZoneClass);
                    if (edge.type === 'column' && x === edge.index) cell.classList.add(visualIdentity.edgeZoneClass);
                }
            }

            cell.addEventListener('click', () => onCellClick(x, y));
            gameBoard.appendChild(cell);
        }
    }
    renderBoard();
    updatePlayerStatsUI();
    updateTurnInfo();
    updateEndTurnButtonState();
}

function renderBoard() {
    const cells = gameBoard.querySelectorAll('.cell');
    cells.forEach(cell => {
        const x = parseInt(cell.dataset.x);
        const y = parseInt(cell.dataset.y);
        const monster = boardState[y][x];

        let cellClassesToKeep = ['cell'];
        for (const pId in PLAYER_EDGES) {
            const edge = PLAYER_EDGES[pId];
            const visualIdentity = PLAYER_VISUAL_IDENTITIES[pId];
            if (visualIdentity) {
                if ((edge.type === 'row' && y === edge.index) || (edge.type === 'column' && x === edge.index)) {
                    if (cell.classList.contains(visualIdentity.edgeZoneClass)) {
                        cellClassesToKeep.push(visualIdentity.edgeZoneClass);
                    }
                }
            }
        }
        cell.innerHTML = ''; 
        cell.className = cellClassesToKeep.join(' '); 

        if (monster) {
            const monsterEmojiSpan = document.createElement('span');
            monsterEmojiSpan.textContent = MONSTER_EMOJIS[monster.type] || '?';
            const visualIdentity = PLAYER_VISUAL_IDENTITIES[monster.owner];
            if (visualIdentity) {
                cell.classList.add(visualIdentity.cellBgClass);
                monsterEmojiSpan.classList.add(visualIdentity.monsterTextClass);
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
    if (playerStats[PLAYER1_ID] && PLAYER_VISUAL_IDENTITIES[PLAYER1_ID]) {
        p1UsernameDisplay.textContent = playerStats[PLAYER1_ID].username || PLAYER_VISUAL_IDENTITIES[PLAYER1_ID].name;
        p1MonstersEl.textContent = playerStats[PLAYER1_ID].monstersOnBoard;
        p1RemovedEl.textContent = playerStats[PLAYER1_ID].removedCount;
    }
    if (playerStats[PLAYER2_ID] && PLAYER_VISUAL_IDENTITIES[PLAYER2_ID]) {
        p2UsernameDisplay.textContent = playerStats[PLAYER2_ID].username || PLAYER_VISUAL_IDENTITIES[PLAYER2_ID].name;
        p2MonstersEl.textContent = playerStats[PLAYER2_ID].monstersOnBoard;
        p2RemovedEl.textContent = playerStats[PLAYER2_ID].removedCount;
    }
}

function updateTurnInfo() {
    if (!currentPlayerId || !playerStats[currentPlayerId]) { 
        turnInfo.textContent = "Waiting for game to start...";
        return;
    }

    const playerVisuals = PLAYER_VISUAL_IDENTITIES[currentPlayerId];
    const playerNameDisplay = getPlayerName(currentPlayerId); 
    let turnMessage = `${playerNameDisplay}'s Turn`;

    if (!allPlayersSetupComplete && !playerStats[currentPlayerId].setupComplete) {
        turnMessage += ` (Setup: ${playerStats[currentPlayerId].monstersOnBoard}/${INITIAL_MONSTERS_PER_PLAYER} monsters placed)`;
    } else if (allPlayersSetupComplete) {
        turnMessage += ` (${playerStats[currentPlayerId].monstersMovedThisTurn}/${playerStats[currentPlayerId].maxMonstersToMove} monsters moved)`;
    } else if (playerStats[currentPlayerId].setupComplete && !allPlayersSetupComplete) {
        turnMessage += ` (Initial placement complete. Waiting for opponent.)`;
    }
    turnInfo.textContent = turnMessage;
    turnInfo.className = `text-center mb-4 text-xl ${playerVisuals?.uiTextClass || ''}`;
}


function updateEndTurnButtonState() {
    const isMyTurn = currentPlayerId === localPlayerId; 
    endTurnBtn.disabled = !isMyTurn;

    monsterTypeButtons.forEach(btn => {
        if (!isMyTurn || (playerStats[localPlayerId] && playerStats[localPlayerId].setupComplete && allPlayersSetupComplete)) {
            btn.disabled = true;
        } else if (playerStats[localPlayerId] && !playerStats[localPlayerId].setupComplete) {
            btn.disabled = playerStats[localPlayerId].monstersOnBoard >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
        } else {
            btn.disabled = true; 
        }
    });
}

function isPlacementOnEdge(pId, x, y) {
    const edge = PLAYER_EDGES[pId];
    if (!edge) return false;
    if (edge.type === 'row' && y === edge.index) return true;
    if (edge.type === 'column' && x === edge.index) return true;
    return false;
}

function onCellClick(x, y) {
    if (!socket) {
        showMessage("Not connected to the server.");
        return;
    }
    if (currentPlayerId !== localPlayerId) {
        showMessage("It's not your turn!");
        return;
    }

    if (!allPlayersSetupComplete && playerStats[localPlayerId] && !playerStats[localPlayerId].setupComplete) { 
        if (placementMode && selectedMonsterType) {
            socket.emit('actionPlaceMonster', { gameId: gameId, type: selectedMonsterType, x, y });
        } else {
            showMessage("Select a monster type to place first.");
        }
    } else if (allPlayersSetupComplete) { 
        const clickedCellContent = boardState[y][x]; 

        if (clickedCellContent && clickedCellContent.owner === localPlayerId && !clickedCellContent.hasMovedThisTurn) {
            if (playerStats[localPlayerId].monstersMovedThisTurn < playerStats[localPlayerId].maxMonstersToMove) {
                selectedMonsterOnBoard = clickedCellContent; 
                placementMode = false;
                logMessage(`Selected ${selectedMonsterOnBoard.type} at (${x},${y}). Click target square.`);
                renderBoard(); 
            } else {
                showMessage("Move limit reached for this turn.");
            }
        } else if (selectedMonsterOnBoard) { 
            socket.emit('actionMoveMonster', { gameId: gameId, monsterId: selectedMonsterOnBoard.id, newX: x, newY: y });
        }
    }
}


function isValidMove(monster, targetX, targetY) {
    if (!monster || monster.hasMovedThisTurn) return false;

    const dx = Math.abs(targetX - monster.x);
    const dy = Math.abs(targetY - monster.y);

    if (dx === 0 && dy === 0) return false; 

    const targetCellContent = boardState[targetY][targetX];
    if (targetCellContent && targetCellContent.owner === monster.owner) {
        return false; 
    }

    if ((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) {
        if (Math.max(dx, dy) > MONSTER_MAX_MOVEMENT_RANGE) return false;
        const stepX = dx > 0 ? Math.sign(targetX - monster.x) : 0;
        const stepY = dy > 0 ? Math.sign(targetY - monster.y) : 0;
        let currentX = monster.x + stepX;
        let currentY = monster.y + stepY;
        while (currentX !== targetX || currentY !== targetY) {
            if (boardState[currentY][currentX] && boardState[currentY][currentX].owner !== monster.owner) {
                return false;
            }
            currentX += stepX;
            currentY += stepY;
        }
        return true;
    }
    if (dx === dy && dx >= 1 && dx <= 2) { 
         if (dx === 2) { 
            const midX = monster.x + Math.sign(targetX - monster.x);
            const midY = monster.y + Math.sign(targetY - monster.y);
            if (boardState[midY][midX] && boardState[midY][midX].owner !== monster.owner) {
                return false; 
            }
        }
        return true;
    }
    return false;
}

monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        if (currentPlayerId !== localPlayerId || (playerStats[localPlayerId] && playerStats[localPlayerId].setupComplete && allPlayersSetupComplete)) {
            showMessage("Cannot select monster type now.");
            return;
        }
        if (selectedMonsterOnBoard) clearSelection(); 
        if (playerStats[localPlayerId] && !playerStats[localPlayerId].setupComplete && playerStats[localPlayerId].monstersOnBoard < INITIAL_MONSTERS_PER_PLAYER) {
            const type = button.dataset.type;
            if (selectedMonsterType === type) { 
                selectedMonsterType = null; placementMode = false; button.classList.remove('selected-type');
            } else { 
                selectedMonsterType = type; placementMode = true;
                monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                button.classList.add('selected-type');
                logMessage(`Selected ${type} for placement. Click on your edge to place.`);
            }
        } else if (playerStats[localPlayerId] && playerStats[localPlayerId].setupComplete && !allPlayersSetupComplete) {
             showMessage("Your initial placement is complete. Click 'End Turn'.");
        } else {
             showMessage(`You have placed your ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Click 'End Turn'.`);
        }
        updateEndTurnButtonState(); 
    });
});

endTurnBtn.addEventListener('click', () => {
    if (!socket) { showMessage("Not connected."); return; }
    if (currentPlayerId !== localPlayerId) { showMessage("Not your turn."); return; }

    if (playerStats[localPlayerId] && !playerStats[localPlayerId].setupComplete && playerStats[localPlayerId].monstersOnBoard < INITIAL_MONSTERS_PER_PLAYER) {
        showMessage(`You must place ${INITIAL_MONSTERS_PER_PLAYER} monsters. You have placed ${playerStats[localPlayerId].monstersOnBoard}.`);
        return;
    }
    socket.emit('actionEndTurn', { gameId: gameId });
});


document.addEventListener('DOMContentLoaded', () => {
    showMenuView(); 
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
