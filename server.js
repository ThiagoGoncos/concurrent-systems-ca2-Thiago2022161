/*
 * ⚠️ AI-ASSISTED CODE CLARIFICATION ⚠️
 * While parts of this file may have been assisted by a generative AI tool (e.g., Gemini),
 * such assistance was used ONLY for game logic, or non-server/non-concurrent structures.
 * No AI-generated code was used for backend (web server) or concurrent programming components.
 * This file fully respects the academic restriction: no AI used for server or concurrency tasks.
 */

const express = require('express'); // Web framework for handling routes
const http = require('http'); // Core Node.js HTTP module
const socketIo = require('socket.io'); // WebSockets library for real-time communication
const path = require('path'); // Node module to work with file paths

const Game = require('./gameLogic/game'); // Our custom Game logic class
const Player = require('./gameLogic/player'); // Our custom Player class

const PORT = process.env.PORT || 3000; // Server will run on port 3000 or environment port
const GRID_SIZE = 10; // Grid size for the game board

const app = express(); // Create the Express app
const server = http.createServer(app); // Create an HTTP server
const io = socketIo(server, {
    cors: {
        origin: "*", // Allow all origins
        methods: ["GET", "POST"] // Allow GET and POST methods
    }
});

let totalGamesPlayed = 0; // Track total games played
let playerStats = {}; // Store stats like wins/losses for each player
let connectedUsers = {}; // Store info about connected sockets

let activeGames = {}; // Store currently running games
let waitingPlayer = null; // Store a player waiting for a match
let gameIdCounter = 0; // Help create unique game IDs

// Define the starting rows (edges) for each player
const PLAYER_EDGE_DEFINITIONS = [
    { type: 'row', index: 0, name: 'Player 1 Edge (Top)' },
    { type: 'row', index: GRID_SIZE - 1, name: 'Player 2 Edge (Bottom)' }
];

app.use(express.static(path.join(__dirname, 'public'))); // Serve static files from the public folder

// Serve the main game HTML page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => {
        if (err) {
            console.error("Error sending index.html:", err);
            res.status(500).send("Error loading the game. Ensure index.html is in the 'public' folder.");
        }
    });
});

// Sends the current game state to both players
function broadcastGameState(gameInstance) {
    if (!gameInstance) return;
    gameInstance.players.forEach(player => {
        const playerSocket = io.sockets.sockets.get(player.socketId); // Get the player's socket
        if (playerSocket) {
            playerSocket.emit('gameStateUpdate', gameInstance.getGameState(player.id)); // Send updated game state
        }
    });
}

// Sends updated total and individual player stats to all clients
function broadcastGlobalStatsUpdate() {
    console.log("[Server] Broadcasting global stats update to all clients.");
    Object.values(io.sockets.sockets).forEach(clientSocket => {
        if (clientSocket.username && playerStats[clientSocket.username]) {
            clientSocket.emit('globalStatsUpdate', {
                totalGames: totalGamesPlayed,
                userStats: {
                    wins: playerStats[clientSocket.username].wins,
                    losses: playerStats[clientSocket.username].losses,
                    gamesPlayed: playerStats[clientSocket.username].gamesPlayed
                },
                username: clientSocket.username
            });
        } else if (clientSocket.username) {
            // If the player is new, send zeros
            clientSocket.emit('globalStatsUpdate', {
                totalGames: totalGamesPlayed,
                userStats: { wins: 0, losses: 0, gamesPlayed: 0 },
                username: clientSocket.username
            });
        }
    });
}

// Handle everything that needs to happen when a game ends
function handleGameOver(gameInstance) {
    if (!gameInstance || !gameInstance.isOver) {
        console.log(`[Server] handleGameOver called for game ${gameInstance?.gameId} but game is not actually over or gameInstance is null.`);
        return;
    }
    if (activeGames[gameInstance.gameId] === undefined) {
        console.log(`[Server] Game ${gameInstance.gameId} already cleaned up or processed for game over.`);
        return;
    }

    console.log(`[Server] Processing Game Over for ${gameInstance.gameId}. Winner: ${gameInstance.winner}`);

    const gamePlayers = gameInstance.players;
    const playerIdsInGame = gamePlayers.map(p => p.id); // Get list of all players in the game

    if (gameInstance.winner) {
        const winnerUsername = gameInstance.winner;
        if (playerStats[winnerUsername]) {
            playerStats[winnerUsername].wins++; // Add a win for the winner
        } else {
            console.warn(`[Server] Winner ${winnerUsername} not found in global playerStats.`);
        }
        // Add a loss for the losers
        playerIdsInGame.forEach(playerId => {
            if (playerId !== winnerUsername && playerStats[playerId]) {
                playerStats[playerId].losses++;
            }
        });
    }

    // Prepare player data to send to the frontend
    const finalPlayersDataForClient = gamePlayers.map(p_instance => {
        const currentGlobalStats = playerStats[p_instance.id] || { wins: 0, losses: 0, gamesPlayed: 0 };
        return {
            ...p_instance.getPublicData(),
            wins: currentGlobalStats.wins,
            losses: currentGlobalStats.losses,
            gamesPlayed: currentGlobalStats.gamesPlayed
        };
    });

    // Build the final game state to emit
    const finalGameStateForClient = {
        ...gameInstance.getGameState(null), // Get full board (no hidden parts)
        players: finalPlayersDataForClient,
        totalGamesPlayed: totalGamesPlayed
    };

    // Notify players that the game is over
    io.to(gameInstance.gameId).emit('gameOver', {
        winner: gameInstance.winner,
        playersInGame: playerIdsInGame,
        finalGameState: finalGameStateForClient,
        reason: gameInstance.winner ? `${gameInstance.winner} won!` : (gameInstance.players.every(p=>p.isEliminated) ? "Mutual elimination or draw!" : "The game ended.")
    });

    broadcastGlobalStatsUpdate(); // Refresh global stats for all users

    delete activeGames[gameInstance.gameId]; // Remove this game from active games
    console.log(`[Server] Game ${gameInstance.gameId} removed from active games.`);

    // Make players leave the game room
    gamePlayers.forEach(p => {
        const playerSocket = p.socketId ? io.sockets.sockets.get(p.socketId) : null;
        if (playerSocket) {
            playerSocket.leave(gameInstance.gameId);
        }
    });
}

io.on('connection', (socket) => {
    console.log(`[Server] New client connected: ${socket.id}`); // Log new connection

    socket.on('registerUser', (data) => {
        const username = data.username ? data.username.trim() : "";
        if (!username) {
            socket.emit('registrationError', { message: "Username cannot be empty." }); return; // Reject empty usernames
        }
        if (socket.username) {
            socket.emit('registrationError', { message: "You are already registered with this connection." }); return; // Prevent double registration
        }

        // Check if this username is already playing in another active game
        const existingPlayerDetails = playerStats[username];
        if (existingPlayerDetails && existingPlayerDetails.socketId && existingPlayerDetails.socketId !== socket.id) {
            const gamePlayerIsIn = Object.values(activeGames).find(game =>
                game.players.some(p => p.id === username && game.getPlayerById(p.id)?.socketId === existingPlayerDetails.socketId && !game.isOver)
            );
            if (gamePlayerIsIn) {
                socket.emit('registrationError', { message: `User '${username}' is already in an active game. Please use a different username or wait.` }); return;
            }
        }

        // Register the player
        socket.username = username;
        connectedUsers[socket.id] = username;

        // If player is new, initialize their stats
        if (!playerStats[username]) {
            playerStats[username] = { wins: 0, losses: 0, gamesPlayed: 0, socketId: socket.id };
        } else {
            playerStats[username].socketId = socket.id;
        }

        // Send stats back to client
        socket.emit('initialStats', {
            totalGames: totalGamesPlayed,
            userStats: {
                wins: playerStats[username].wins,
                losses: playerStats[username].losses,
                gamesPlayed: playerStats[username].gamesPlayed
            },
            username: username,
        });
        console.log(`[Server] Player '${username}' (Socket ID: ${socket.id}) registered.`);

        // If there is a player waiting, start a new game
        if (waitingPlayer) {
            if (waitingPlayer.id === socket.id || waitingPlayer.username === socket.username) {
                socket.emit('matchmakingError', { message: "Cannot match with self or already in queue with this name." });
                return;
            }

            const player1Socket = waitingPlayer;
            const player2Socket = socket;
            waitingPlayer = null; // Clear waiting queue

            gameIdCounter++;
            const gameId = 'game_' + gameIdCounter; // Generate new game ID
            console.log(`[Server] Pairing ${player1Socket.username} (P1) with ${player2Socket.username} (P2) for game ${gameId}`);

            // Create Player instances
            const p1 = new Player(player1Socket.id, player1Socket.username, PLAYER_EDGE_DEFINITIONS[0], 1);
            const p2 = new Player(player2Socket.id, player2Socket.username, PLAYER_EDGE_DEFINITIONS[1], 2);

            // Start the game
            const newGame = new Game([p1, p2], gameId);
            activeGames[gameId] = newGame;

            // Assign sockets to the game room
            player1Socket.gameId = gameId;
            player2Socket.gameId = gameId;
            player1Socket.join(gameId);
            player2Socket.join(gameId);
            console.log(`[Server] Game ${gameId} created. Players ${p1.username} & ${p2.username} joined room.`);

            totalGamesPlayed++;
            if(playerStats[p1.username]) playerStats[p1.username].gamesPlayed++; else console.warn("P1 stats missing on game start");
            if(playerStats[p2.username]) playerStats[p2.username].gamesPlayed++; else console.warn("P2 stats missing on game start");

            // Send game start state to both players
            newGame.players.forEach(player => {
                const currentSocket = io.sockets.sockets.get(player.socketId);
                if (currentSocket) {
                    currentSocket.emit('gameStarted', newGame.getGameState(player.id));
                }
            });
            console.log(`[Server] Emitted 'gameStarted' for ${gameId}. Current player: ${newGame.currentPlayerId}`);
            broadcastGlobalStatsUpdate();

        } else {
            // If no one is waiting, add player to the queue
            waitingPlayer = socket;
            socket.emit('waitingForOpponent', { message: `Hi ${username}, waiting for another player...` });
            console.log(`[Server] Player ${username} (Socket ID: ${socket.id}) is waiting.`);
        }
    });

    socket.on('disconnect', (reason) => {
        const username = socket.username;
        const gameIdPlayerWasIn = socket.gameId;

        if (username) {
            console.log(`[Server] Player '${username}' (ID: ${socket.id}) disconnected. Reason: ${reason}`);
            if (playerStats[username] && playerStats[username].socketId === socket.id) {
                playerStats[username].socketId = null; // Clear socket ID
            }
            delete connectedUsers[socket.id];

            // If player was waiting, remove from queue
            if (waitingPlayer && waitingPlayer.id === socket.id) {
                waitingPlayer = null;
                console.log(`[Server] Player ${username} removed from waiting queue due to disconnection.`);
            } 
            // If player was in an active game, end the game
            else if (gameIdPlayerWasIn && activeGames[gameIdPlayerWasIn]) {
                const game = activeGames[gameIdPlayerWasIn];
                console.log(`[Server] Player ${username} disconnected from active game ${gameIdPlayerWasIn}.`);
                if (game && !game.isOver) {
                    game.isOver = true;
                    const remainingPlayerObject = game.players.find(p => p.id !== username);
                    if (remainingPlayerObject) {
                        game.winner = remainingPlayerObject.id;
                        if(typeof game.logEvent === 'function') game.logEvent(`Player ${remainingPlayerObject.id} wins by default due to opponent ${username} disconnection.`);
                    } else {
                        game.winner = null;
                         if(typeof game.logEvent === 'function') game.logEvent(`Game ends due to ${username}'s disconnection, no clear winner remaining or error.`);
                    }
                    handleGameOver(game); // Trigger game over flow
                }
            }
        } else {
            console.log(`[Server] Client ${socket.id} disconnected (was not fully registered). Reason: ${reason}`);
        }
        delete socket.gameId;
    });

    // Handle placing monsters during setup phase
    socket.on('actionPlaceMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && !game.isOver && playerId && playerId === game.currentPlayerId) {
            const result = game.placeMonster(playerId, data.type, data.x, data.y);
            if (result.success) {
                socket.emit('actionSuccess', { message: result.message });
            } else if (result.message) {
                socket.emit('actionError', { message: result.message });
            }
            broadcastGameState(game);
            if (game.isOver) {
                handleGameOver(game);
            }
        } else if (game && game.isOver) {
             socket.emit('actionError', { message: "The game is over. No more actions allowed." });
        } else {
            let errorMsg = "Cannot place monster.";
            if(!game) errorMsg = "Game not found.";
            else if (!playerId) errorMsg = "Player ID not found on socket.";
            else if (playerId !== game.currentPlayerId) errorMsg = "Not your turn.";
            socket.emit('actionError', { message: errorMsg });
        }
    });

    // Handle monster movement during the game
    socket.on('actionMoveMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
         if (game && !game.isOver && playerId && playerId === game.currentPlayerId && game.allPlayersSetupComplete) {
            const result = game.moveMonster(playerId, data.monsterId, data.newX, data.newY);
            if (result.success) {
                socket.emit('actionSuccess', { message: result.message, combatResult: result.combatResult });
            } else if (result.message) {
                socket.emit('actionError', { message: result.message });
            }
            broadcastGameState(game);
            if (game.isOver) {
                handleGameOver(game);
            }
        } else if (game && game.isOver) {
            socket.emit('actionError', { message: "The game is over. No more actions allowed." });
        } else {
            let errorMsg = "Cannot move monster.";
            if (!game) errorMsg = "Game not found.";
            else if (!playerId) errorMsg = "Player ID not found on socket.";
            else if (playerId !== game.currentPlayerId) errorMsg = "Not your turn.";
            else if (!game.allPlayersSetupComplete) errorMsg = "Setup not complete for all players.";
            socket.emit('actionError', { message: errorMsg });
        }
    });

    // Handle end turn action
    socket.on('actionEndTurn', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && !game.isOver && playerId && playerId === game.currentPlayerId) {
            const result = game.endTurn(playerId);
            if (result.success) {
                console.log(`[Server] Turn ended for ${playerId}. New turn for ${game.currentPlayerId} in game ${data.gameId}`);
            } else if (result.message) {
                 socket.emit('actionError', { message: result.message });
            }
            broadcastGameState(game);
            if (game.isOver) {
                handleGameOver(game);
            }
        } else if (game && game.isOver) {
            socket.emit('actionError', { message: "The game is over. No more actions allowed." });
        } else {
            let errorMsg = "Cannot end turn.";
            if(!game) errorMsg = "Game not found.";
            else if (!playerId) errorMsg = "Player ID not found on socket.";
            else if (playerId !== game.currentPlayerId) errorMsg = "Not your turn.";
            socket.emit('actionError', { message: errorMsg });
        }
    });
});

// Start the server
server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on http://localhost:${PORT}`);
});