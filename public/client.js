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
    [PLAYER1_ID]: { monstersOnBoard: 0, removedCount: 0, monstersMovedThisTurn: 0, maxMonstersToMove: 5, setupComplete: false },
    [PLAYER2_ID]: { monstersOnBoard: 0, removedCount: 0, monstersMovedThisTurn: 0, maxMonstersToMove: 5, setupComplete: false },
};
let placementMode = false;
let allPlayersSetupComplete = false; 


const gameBoard = document.getElementById('game-board');
const turnInfo = document.getElementById('turn-info');
const p1MonstersEl = document.getElementById('p1-monsters');
const p1RemovedEl = document.getElementById('p1-removed');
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

const socket = {
    emit: (event, data) => {
        console.log(`Socket EMIT: ${event}`, data);
        if (event === 'placeMonsterRequest') {
            if (isPlacementOnEdge(data.playerId, data.x, data.y) && !boardState[data.y][data.x]) {
                if (!playerStats[data.playerId].setupComplete && playerStats[data.playerId].monstersOnBoard >= INITIAL_MONSTERS_PER_PLAYER) {
                    showMessage(`You have already placed your ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. End your turn.`);
                    return;
                }

                const newMonster = {
                    id: `m${nextMonsterIdCounter++}`, type: data.type, x: data.x, y: data.y, owner: data.playerId,
                    hasMovedThisTurn: true, 
                    movementRange: MONSTER_MAX_MOVEMENT_RANGE
                };
                boardState[data.y][data.x] = newMonster;
                monsters[newMonster.id] = newMonster;
                playerStats[data.playerId].monstersOnBoard++;
                logMessage(`${getPlayerName(data.playerId)} placed a ${data.type} at (${data.x}, ${data.y}) (${playerStats[data.playerId].monstersOnBoard}/${INITIAL_MONSTERS_PER_PLAYER} initial).`);

                if (!playerStats[data.playerId].setupComplete && playerStats[data.playerId].monstersOnBoard === INITIAL_MONSTERS_PER_PLAYER) {
                    playerStats[data.playerId].setupComplete = true;
                    logMessage(`${getPlayerName(data.playerId)} has completed initial monster placement. Click 'End Turn'.`);
                    if (Object.values(playerStats).every(p => p.setupComplete)) {
                        allPlayersSetupComplete = true;
                        logMessage("All players have completed setup! The mayhem begins!");
                    }
                }
                clearSelection(); renderBoard(); updatePlayerStatsUI(); updateTurnInfo(); updateEndTurnButtonState();
            } else { showMessage("Invalid placement!"); }
        } else if (event === 'moveMonsterRequest') {
            const monsterToMove = monsters[data.monsterId];
            if (monsterToMove && isValidMove(monsterToMove, data.newX, data.newY) && playerStats[monsterToMove.owner].monstersMovedThisTurn < playerStats[monsterToMove.owner].maxMonstersToMove) {
                const oldX = monsterToMove.x; const oldY = monsterToMove.y;
                const targetCellContent = boardState[data.newY][data.newX];
                if (targetCellContent && targetCellContent.owner !== monsterToMove.owner) {
                    handleCombatSimulation(monsterToMove, targetCellContent);
                } else if (!targetCellContent) {
                    boardState[oldY][oldX] = null;
                    monsterToMove.x = data.newX; monsterToMove.y = data.newY; monsterToMove.hasMovedThisTurn = true;
                    boardState[data.newY][data.newX] = monsterToMove;
                    logMessage(`${getPlayerName(monsterToMove.owner)}'s ${monsterToMove.type} moved to (${data.newX}, ${data.newY}).`);
                } else {
                     logMessage(`Cannot land on own monster.`);
                }
                playerStats[monsterToMove.owner].monstersMovedThisTurn++;
                clearSelection(); renderBoard(); updatePlayerStatsUI(); updateEndTurnButtonState(); updateTurnInfo();
            } else {
                if (monsterToMove && playerStats[monsterToMove.owner].monstersMovedThisTurn >= playerStats[monsterToMove.owner].maxMonstersToMove) {
                    showMessage(`Move limit reached for this turn (${playerStats[monsterToMove.owner].maxMonstersToMove} monsters).`);
                } else {
                    showMessage("Invalid move!");
                }
            }
        } else if (event === 'endTurnRequest') {
            logMessage(`Turn ended for ${getPlayerName(currentPlayerId)}.`);
            const justCompletedSetup = !playerStats[currentPlayerId].setupComplete && playerStats[currentPlayerId].monstersOnBoard === INITIAL_MONSTERS_PER_PLAYER;
            if (justCompletedSetup) { 
                 playerStats[currentPlayerId].setupComplete = true;
            }

            const oldPlayerId = currentPlayerId;
            currentPlayerId = (currentPlayerId === PLAYER1_ID) ? PLAYER2_ID : PLAYER1_ID; 
            allPlayersSetupComplete = Object.values(playerStats).every(p => p.setupComplete);


            playerStats[currentPlayerId].monstersMovedThisTurn = 0; 
            Object.values(monsters).forEach(m => { if (m.owner === currentPlayerId) m.hasMovedThisTurn = false; });

            updateTurnInfo(); clearSelection(); renderBoard(); updateEndTurnButtonState();
            if (allPlayersSetupComplete && playerStats[oldPlayerId].setupComplete) {
                 logMessage(`It's now ${getPlayerName(currentPlayerId)}'s turn to move monsters.`);
            } else if (!playerStats[currentPlayerId].setupComplete) {
                 logMessage(`It's ${getPlayerName(currentPlayerId)}'s turn to place initial monsters.`);
            }
        }
    },
    on: (event, callback) => { console.log(`Socket ON: ${event}`); } 
};

function getPlayerName(pId) {
    return `Player ${PLAYER_VISUAL_IDENTITIES[pId]?.name || 'Unknown'}`;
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
        p1MonstersEl.textContent = playerStats[PLAYER1_ID].monstersOnBoard;
        p1RemovedEl.textContent = playerStats[PLAYER1_ID].removedCount;
    }
    if (playerStats[PLAYER2_ID] && PLAYER_VISUAL_IDENTITIES[PLAYER2_ID]) {
        p2MonstersEl.textContent = playerStats[PLAYER2_ID].monstersOnBoard;
        p2RemovedEl.textContent = playerStats[PLAYER2_ID].removedCount;
    }
}

function updateTurnInfo() {
    const playerVisuals = PLAYER_VISUAL_IDENTITIES[currentPlayerId];
    const playerName = playerVisuals ? `Player ${playerVisuals.name}` : "Unknown Player";
    let turnMessage = `${playerName}'s Turn`;

    if (!playerStats[currentPlayerId].setupComplete) {
        turnMessage += ` (Setup: ${playerStats[currentPlayerId].monstersOnBoard}/${INITIAL_MONSTERS_PER_PLAYER} monsters placed)`;
    } else if (allPlayersSetupComplete) { 
        turnMessage += ` (${playerStats[currentPlayerId].monstersMovedThisTurn}/${playerStats[currentPlayerId].maxMonstersToMove} monsters moved)`;
    } else { 
        turnMessage += ` (Initial placement complete. Click 'End Turn'.)`; 
    }
    turnInfo.textContent = turnMessage;
    turnInfo.className = `text-center mb-4 text-xl ${playerVisuals?.uiTextClass || ''}`;
}

function updateEndTurnButtonState() {
    monsterTypeButtons.forEach(btn => {
        if (!playerStats[currentPlayerId].setupComplete) {
            btn.disabled = playerStats[currentPlayerId].monstersOnBoard >= INITIAL_MONSTERS_PER_PLAYER || !!selectedMonsterOnBoard;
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
    const clickedCellContent = boardState[y][x];

    if (!playerStats[currentPlayerId].setupComplete) {
        if (placementMode && selectedMonsterType) {
            if (!isPlacementOnEdge(currentPlayerId, x, y)) {
                showMessage("You can only place monsters on your starting edge during setup."); return;
            }
            if (clickedCellContent) {
                showMessage("This square is already occupied!"); return;
            }
            if (playerStats[currentPlayerId].monstersOnBoard >= INITIAL_MONSTERS_PER_PLAYER) {
                showMessage(`You have already placed your ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Click 'End Turn'.`); return;
            }
            socket.emit('placeMonsterRequest', { type: selectedMonsterType, x, y, playerId: currentPlayerId });
        } else if (!selectedMonsterType) {
            showMessage("Select a monster type to place.");
        }
    } else if (allPlayersSetupComplete) { 
        if (clickedCellContent && clickedCellContent.owner === currentPlayerId) { 
            if (clickedCellContent.hasMovedThisTurn) {
                showMessage("This monster has already moved or was just placed this turn."); return;
            }
            if (playerStats[currentPlayerId].monstersMovedThisTurn >= playerStats[currentPlayerId].maxMonstersToMove) {
                showMessage(`Move limit reached for this turn (${playerStats[currentPlayerId].maxMonstersToMove} monsters). Select 'End Turn'.`); return;
            }
            selectedMonsterOnBoard = clickedCellContent;
            placementMode = false;
            monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
            logMessage(`Selected ${selectedMonsterOnBoard.type} at (${x},${y}). Highlighting valid moves.`);
            renderBoard();
        } else if (selectedMonsterOnBoard) {
            if (playerStats[currentPlayerId].monstersMovedThisTurn >= playerStats[currentPlayerId].maxMonstersToMove) {
                showMessage(`Move limit reached for this turn. Click 'End Turn'.`);
                clearSelection(); return;
            }
            if (isValidMove(selectedMonsterOnBoard, x, y)) {
                socket.emit('moveMonsterRequest', { monsterId: selectedMonsterOnBoard.id, newX: x, newY: y });
            } else {
                showMessage("Invalid move for the selected monster.");
            }
        } else {
            clearSelection();
            monsterTypeButtons.forEach(btn => btn.disabled = true);
        }
    } else { 
        showMessage(`Your initial placement is complete. Please click 'End Turn' to allow the next player to set up.`);
        clearSelection();
    }
    updateEndTurnButtonState();
    updateTurnInfo();
}

function isValidMove(monster, targetX, targetY) {
    if (!monster || monster.hasMovedThisTurn) return false;
    if (!allPlayersSetupComplete) return false;


    const dx = Math.abs(targetX - monster.x);
    const dy = Math.abs(targetY - monster.y);
    const distance = Math.max(dx, dy);

    if (dx === 0 && dy === 0) return false;

    const targetCellContent = boardState[targetY][targetX];
    if (targetCellContent && targetCellContent.owner === monster.owner) {
        return false;
    }

    if ((dx > 0 && dy === 0) || (dx === 0 && dy > 0)) {
        if (distance > MONSTER_MAX_MOVEMENT_RANGE) return false;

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
    if (!allPlayersSetupComplete) {
        logMessage("Combat attempted before all players completed setup. This should not happen.");
        return;
    }

    logMessage(`Combat! ${attacker.type} (${getPlayerName(attacker.owner)}) vs ${defender.type} (${getPlayerName(defender.owner)}) at (${defender.x}, ${defender.y})`);
    let attackerRemoved = false;
    let defenderRemoved = false;

    if (attacker.type === defender.type) {
        attackerRemoved = true; defenderRemoved = true;
        logMessage("Same types! Both removed.");
    } else if (attacker.type === 'vampire' && defender.type === 'werewolf') {
        defenderRemoved = true; logMessage("Vampire defeats Werewolf. Werewolf removed.");
    } else if (attacker.type === 'werewolf' && defender.type === 'ghost') {
        defenderRemoved = true; logMessage("Werewolf defeats Ghost. Ghost removed.");
    } else if (attacker.type === 'ghost' && defender.type === 'vampire') {
        defenderRemoved = true; logMessage("Ghost defeats Vampire. Vampire removed.");
    } else if (defender.type === 'vampire' && attacker.type === 'werewolf') {
        attackerRemoved = true; logMessage("Vampire defeats Werewolf. Attacking Werewolf removed.");
    } else if (defender.type === 'werewolf' && attacker.type === 'ghost') {
        attackerRemoved = true; logMessage("Werewolf defeats Ghost. Attacking Ghost removed.");
    } else if (defender.type === 'ghost' && attacker.type === 'vampire') {
        attackerRemoved = true; logMessage("Ghost defeats Vampire. Attacking Vampire removed.");
    }

    const attackerOldX = attacker.x; const attackerOldY = attacker.y;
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
        attacker.x = defender.x; attacker.y = defender.y; attacker.hasMovedThisTurn = true;
        boardState[defender.y][defender.x] = attacker;
        logMessage(`${getPlayerName(attacker.owner)}'s ${attacker.type} takes the square.`);
    }
    checkWinCondition();
}

function checkWinCondition() {
    if (!allPlayersSetupComplete) return;

    const activePlayers = Object.keys(playerStats).filter(pId => playerStats[pId] && playerStats[pId].removedCount < 10);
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
    monsterTypeButtons.forEach(btn => btn.disabled = true);
    gameBoard.style.pointerEvents = 'none';
}

monsterTypeButtons.forEach(button => {
    button.addEventListener('click', () => {
        if (selectedMonsterOnBoard) clearSelection();
        
        if (!playerStats[currentPlayerId].setupComplete && playerStats[currentPlayerId].monstersOnBoard < INITIAL_MONSTERS_PER_PLAYER) {
            const type = button.dataset.type;
            if (selectedMonsterType === type) {
                selectedMonsterType = null; placementMode = false; button.classList.remove('selected-type');
            } else {
                selectedMonsterType = type; placementMode = true;
                monsterTypeButtons.forEach(btn => btn.classList.remove('selected-type'));
                button.classList.add('selected-type');
                logMessage(`Selected ${type} for placement. Click on your edge to place.`);
            }
        } else if (playerStats[currentPlayerId].setupComplete && !allPlayersSetupComplete) {
             showMessage("Your initial placement is complete. Click 'End Turn' to allow the next player to set up.");
        } else if (playerStats[currentPlayerId].setupComplete && allPlayersSetupComplete) {
            showMessage("Initial monster placement is complete for all players. You can now only move monsters.");
        } else {
             showMessage(`You have placed your ${INITIAL_MONSTERS_PER_PLAYER} initial monsters. Click 'End Turn'.`);
        }
        updateEndTurnButtonState();
    });
});

endTurnBtn.addEventListener('click', () => {
    if (!playerStats[currentPlayerId].setupComplete && playerStats[currentPlayerId].monstersOnBoard < INITIAL_MONSTERS_PER_PLAYER) {
        showMessage(`You must place ${INITIAL_MONSTERS_PER_PLAYER} monsters. You have placed ${playerStats[currentPlayerId].monstersOnBoard}.`);
        return;
    }
    socket.emit('endTurnRequest', { playerId: currentPlayerId });
});

document.addEventListener('DOMContentLoaded', () => {
    initializeBoard();
    logMessage(`Welcome to Monster Mayhem! ${getPlayerName(PLAYER1_ID)}, place your ${INITIAL_MONSTERS_PER_PLAYER} initial monsters.`);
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