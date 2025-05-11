const GRID_SIZE = 10;
const PLAYER1_ID = 'player1';
const PLAYER2_ID = 'player2';

const PLAYER_COLORS = {
    [PLAYER1_ID]: 'player1-text', 
    [PLAYER2_ID]: 'player2-text',

};
const MONSTER_EMOJIS = {
    vampire: '🧛',
    werewolf: '🐺',
    ghost: '👻'
};

const PLAYER_EDGES = {
    [PLAYER1_ID]: { type: 'row', index: 0 }, 
    [PLAYER2_ID]: { type: 'row', index: GRID_SIZE - 1 }, 
};

let currentPlayer = PLAYER1_ID; 
let selectedMonsterType = null; 
let selectedMonsterOnBoard = null; 
let boardState = Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null));
let monsters = {}; 
let nextMonsterId = 0; 
let playerStats = {
    [PLAYER1_ID]: { monstersOnBoard: 0, removedCount: 0 },
    [PLAYER2_ID]: { monstersOnBoard: 0, removedCount: 0 },
};
let placementMode = false; 

const gameBoard = document.getElementById('game-board');
const turnInfo = document.getElementById('turn-info');
const p1MonstersEl = document.getElementById('p1-monsters');
const p1RemovedEl = document.getElementById('p1-removed');
const p2MonstersEl = document.getElementById('p2-monsters');
const p2RemovedEl = document.getElementById('p2-removed');
const gameLog = document.getElementById('game-log');
const monsterButtons = [
    document.getElementById('vampire-btn'),
    document.getElementById('werewolf-btn'),
    document.getElementById('ghost-btn')
];
const endTurnBtn = document.getElementById('end-turn-btn');
const messageBox = document.getElementById('message-box');
const messageText = document.getElementById('message-text');
const messageOkBtn = document.getElementById('message-ok-btn');

const socket = {
    emit: (event, data) => {
        console.log(`Socket EMIT: ${event}`, data);
        if (event === 'placeMonsterRequest') {

            if (isPlacementOnEdge(data.playerId, data.x, data.y) && !boardState[data.y][data.x]) {
                const newMonster = {
                    id: `m${nextMonsterId++}`, 
                    type: data.type,
                    x: data.x,
                    y: data.y,
                    owner: data.playerId,
                    hasMovedThisTurn: true 
                };
                boardState[data.y][data.x] = newMonster;
                monsters[newMonster.id] = newMonster;
                playerStats[data.playerId].monstersOnBoard++;
                logMessage(`${getPlayerName(data.playerId)} placed a ${data.type} at (${data.x}, ${data.y}).`);
                clearSelection();
                renderBoard();
                updatePlayerStatsUI();
            } else {
                showMessage("Invalid placement!");
            }
        } else if (event === 'moveMonsterRequest') {
            const monsterToMove = monsters[data.monsterId];
            if (monsterToMove && isValidMove(monsterToMove, data.newX, data.newY)) {
                const oldX = monsterToMove.x;
                const oldY = monsterToMove.y;

                const targetCellContent = boardState[data.newY][data.newX];
                if (targetCellContent && targetCellContent.owner !== monsterToMove.owner) {
                    handleCombatSimulation(monsterToMove, targetCellContent); 
                } else if (!targetCellContent) { 
                    boardState[oldY][oldX] = null;
                    monsterToMove.x = data.newX;
                    monsterToMove.y = data.newY;
                    monsterToMove.hasMovedThisTurn = true;
                    boardState[data.newY][data.newX] = monsterToMove;
                    logMessage(`${getPlayerName(monsterToMove.owner)}'s ${monsterToMove.type} moved to (${data.newX}, ${data.newY}).`);
                } else {
                     logMessage(`Cannot move on top of own monster (unless it's a pass-through, server handles that).`);
                }
                clearSelection();
                renderBoard();
                updatePlayerStatsUI();
            } else {
                showMessage("Invalid move!");
            }
        } else if (event === 'endTurnRequest') {
            switchPlayer(); 
            logMessage(`Turn ended. It's now ${getPlayerName(currentPlayer)}'s turn.`);
            Object.values(monsters).forEach(m => {
                if (m.owner === currentPlayer) m.hasMovedThisTurn = false;
            });
            clearSelection();
            renderBoard();
        }
    },
    on: (event, callback) => {
        console.log(`Socket ON: ${event}`);
        if (event === 'gameStateUpdate') {
        }
        if (event === 'connect') {
            logMessage("Connected to the game server!");
        }
    }
};

function getPlayerName(playerId) {
    if (playerId === PLAYER1_ID) return "Player 1";
    if (playerId === PLAYER2_ID) return "Player 2";
    return "Unknown";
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

messageOkBtn.addEventListener('click', () => {
    messageBox.classList.add('hidden');
});

function clearSelection() {
    selectedMonsterType = null;
    selectedMonsterOnBoard = null;
    placementMode = false;
    monsterButtons.forEach(btn => btn.classList.remove('selected-type'));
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

            if (PLAYER_EDGES[PLAYER1_ID].type === 'row' && y === PLAYER_EDGES[PLAYER1_ID].index) cell.classList.add('player1-edge');
            if (PLAYER_EDGES[PLAYER2_ID].type === 'row' && y === PLAYER_EDGES[PLAYER2_ID].index) cell.classList.add('player2-edge');

            cell.addEventListener('click', () => onCellClick(x, y));
            gameBoard.appendChild(cell);
        }
    }
    renderBoard();
    updatePlayerStatsUI();
    updateTurnInfo();
}

function renderBoard() {
    const cells = gameBoard.querySelectorAll('.cell');
    cells.forEach(cell => {
        const x = parseInt(cell.dataset.x);
        const y = parseInt(cell.dataset.y);
        const monster = boardState[y][x];

        cell.innerHTML = '';
        cell.classList.remove('selected', 'valid-move', 'monster-player1', 'monster-player2');


        if (monster) {
            cell.innerHTML = MONSTER_EMOJIS[monster.type] || '?';
            if (monster.owner === PLAYER1_ID) cell.classList.add('monster-player1');
            else if (monster.owner === PLAYER2_ID) cell.classList.add('monster-player2');
        }

        if (selectedMonsterOnBoard && selectedMonsterOnBoard.x === x && selectedMonsterOnBoard.y === y) {
            cell.classList.add('selected');
        } else if (selectedMonsterOnBoard && isValidMove(selectedMonsterOnBoard, x, y)) {
            cell.classList.add('valid-move');
        }
    });
}

function updatePlayerStatsUI() {
    p1MonstersEl.textContent = playerStats[PLAYER1_ID].monstersOnBoard;
    p1RemovedEl.textContent = playerStats[PLAYER1_ID].removedCount;
    p2MonstersEl.textContent = playerStats[PLAYER2_ID].monstersOnBoard;
    p2RemovedEl.textContent = playerStats[PLAYER2_ID].removedCount;
}

function updateTurnInfo() {
    turnInfo.textContent = `${getPlayerName(currentPlayer)}'s Turn`;
    turnInfo.className = `text-center mb-4 text-xl ${PLAYER_COLORS[currentPlayer] || ''}`;
}

function isPlacementOnEdge(playerId, x, y) {
    const edge = PLAYER_EDGES[playerId];
    if (!edge) return false;
    if (edge.type === 'row' && y === edge.index) return true;
    if (edge.type === 'column' && x === edge.index) return true;
    return false;
}

function onCellClick(x, y) {
    console.log(`Clicked cell: (${x}, ${y})`);
    const cellContent = boardState[y][x];

    if (placementMode && selectedMonsterType) {
        if (!isPlacementOnEdge(currentPlayer, x, y)) {
            showMessage(`You can only place monsters on your starting edge.`);
            return;
        }
        if (cellContent) {
            showMessage("This square is already occupied!");
            return;
        }
        socket.emit('placeMonsterRequest', {
            type: selectedMonsterType,
            x, y,
            playerId: currentPlayer 
        });

    } else if (cellContent && cellContent.owner === currentPlayer) { 
         if (cellContent.hasMovedThisTurn) { 
            showMessage("This monster has already moved or was just placed this turn.");

            return;
        }
        selectedMonsterOnBoard = cellContent;
        placementMode = false; 
        monsterButtons.forEach(btn => btn.classList.remove('selected-type')); 
        logMessage(`Selected ${cellContent.type} at (${x},${y}).`);
        renderBoard(); 

    } else if (selectedMonsterOnBoard) { 
        if (isValidMove(selectedMonsterOnBoard, x, y)) {
            socket.emit('moveMonsterRequest', {
                monsterId: selectedMonsterOnBoard.id,
                newX: x,
                newY: y
            });

        } else {
            showMessage("Invalid move."); 
        }
    } else {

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

function handleCombatSimulation(attacker, defender) {
    logMessage(`Combat! ${attacker.type} (P${attacker.owner.slice(-1)}) vs ${defender.type} (P${defender.owner.slice(-1)})`);
    let attackerRemoved = false;
    let defenderRemoved = false;

    if (attacker.type === defender.type) {
        attackerRemoved = true;
        defenderRemoved = true;
        logMessage("Same types! Both removed.");
    } else if (attacker.type === 'vampire' && defender.type === 'werewolf') {
        defenderRemoved = true; logMessage("Vampire defeats Werewolf. Werewolf removed.");
    } else if (attacker.type === 'werewolf' && defender.type === 'ghost') {
        defenderRemoved = true; logMessage("Werewolf defeats Ghost. Ghost removed.");
    } else if (attacker.type === 'ghost' && defender.type === 'vampire') {
        defenderRemoved = true; logMessage("Ghost defeats Vampire. Vampire removed.");
    }
    else if (defender.type === 'vampire' && attacker.type === 'werewolf') { 
        attackerRemoved = true; logMessage("Vampire defeats Werewolf. Attacking Werewolf removed.");
    } else if (defender.type === 'werewolf' && attacker.type === 'ghost') { 
        attackerRemoved = true; logMessage("Werewolf defeats Ghost. Attacking Ghost removed.");
    } else if (defender.type === 'ghost' && attacker.type === 'vampire') { 
        attackerRemoved = true; logMessage("Ghost defeats Vampire. Attacking Vampire removed.");
    }


    const attackerOldX = attacker.x;
    const attackerOldY = attacker.y;
    boardState[attackerOldY][attackerOldX] = null; 

    if (defenderRemoved) {
        logMessage(`${getPlayerName(defender.owner)}'s ${defender.type} removed.`);
        playerStats[defender.owner].monstersOnBoard--;
        playerStats[defender.owner].removedCount++;
        delete monsters[defender.id];
        boardState[defender.y][defender.x] = null; 
         if (playerStats[defender.owner].removedCount >= 10) {
            logMessage(`${getPlayerName(defender.owner)} has been ELIMINATED!`);
        }
    }

    if (attackerRemoved) {
        logMessage(`${getPlayerName(attacker.owner)}'s ${attacker.type} removed.`);
        playerStats[attacker.owner].removedCount++;
        delete monsters[attacker.id];
         if (playerStats[attacker.owner].removedCount >= 10) {
            logMessage(`${getPlayerName(attacker.owner)} has been ELIMINATED!`);
        }
    } else { 
        attacker.x = defender.x; 
        attacker.y = defender.y;
        attacker.hasMovedThisTurn = true;
        boardState[defender.y][defender.x] = attacker; 
        logMessage(`${getPlayerName(attacker.owner)}'s ${attacker.type} takes the square.`);
    }
    checkWinCondition(); 
}

function checkWinCondition() {
    const activePlayers = [PLAYER1_ID, PLAYER2_ID].filter(pId => playerStats[pId] && playerStats[pId].removedCount < 10);
    if (activePlayers.length === 1) {
        showMessage(`${getPlayerName(activePlayers[0])} WINS! All other players eliminated.`);
        disableGameControls();
    } else if (activePlayers.length === 0) { 
        showMessage("It's a DRAW! All players eliminated.");
        disableGameControls();
    }
}

function disableGameControls() {
    endTurnBtn.disabled = true;
    monsterButtons.forEach(btn => btn.disabled = true);
    gameBoard.style.pointerEvents = 'none';
}


monsterButtons.forEach(button => {
    button.addEventListener('click', () => {
        if (selectedMonsterOnBoard) { 
            clearSelection(); 
        }
        const type = button.dataset.type;
        if (selectedMonsterType === type) {
            selectedMonsterType = null;
            placementMode = false;
            button.classList.remove('selected-type');
        } else {
            selectedMonsterType = type;
            placementMode = true;
            monsterButtons.forEach(btn => btn.classList.remove('selected-type'));
            button.classList.add('selected-type');
            logMessage(`Selected ${type} for placement. Click on your edge to place.`);
        }
    });
});

endTurnBtn.addEventListener('click', () => {
    socket.emit('endTurnRequest', { playerId: currentPlayer });
});

function switchPlayer() {
    currentPlayer = (currentPlayer === PLAYER1_ID) ? PLAYER2_ID : PLAYER1_ID;
    updateTurnInfo();
}

document.addEventListener('DOMContentLoaded', () => {
    initializeBoard();
    logMessage("Welcome to Monster Mayhem! Player 1, place your monsters.");
});

// AI-Assisted Development Notice:
// The initial core game logic and fundamental functionalities within this file
// were developed with the assistance of generative AI (Gemini).
//
// Subsequent modifications or extensions, particularly those related to
// web server implementation, concurrency management,
// or other non-core game features, may have been developed independently
// and are not covered by this initial notice unless specified otherwise
// for those particular changes.
