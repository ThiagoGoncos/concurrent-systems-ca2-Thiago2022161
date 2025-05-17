const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const Game = require('./gameLogic/game');
const Player = require('./gameLogic/player');

const PORT = process.env.PORT || 3000;
const GRID_SIZE = 10; // Used for PLAYER_EDGE_DEFINITIONS

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*", // Allow all origins for simplicity, restrict in production
        methods: ["GET", "POST"]
    }
});

// Global server state
let totalGamesPlayed = 0;
let playerStats = {}; // { username: { wins, losses, gamesPlayed, socketId (current) } }
let connectedUsers = {}; // { socket.id: username } - maps current socket ID to username

let activeGames = {}; // { gameId: gameInstance }
let waitingPlayer = null; // Holds the socket of a player waiting for an opponent
let gameIdCounter = 0;

const PLAYER_EDGE_DEFINITIONS = [
    { type: 'row', index: 0, name: 'Player 1 Edge (Top)' }, // For Player with playerOrder 1
    { type: 'row', index: GRID_SIZE - 1, name: 'Player 2 Edge (Bottom)' } // For Player with playerOrder 2
];

// Serve static files from 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Serve the main HTML file
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => {
        if (err) {
            console.error("Error sending index.html:", err);
            res.status(500).send("Error loading the game. Ensure index.html is in the 'public' folder.");
        }
    });
});

function broadcastGlobalStatsUpdate() {
    console.log("[Server] Broadcasting global stats update to all clients.");
    // Iterate over all currently connected sockets
    Object.values(io.sockets.sockets).forEach(clientSocket => {
        if (clientSocket.username && playerStats[clientSocket.username]) {
            clientSocket.emit('globalStatsUpdate', {
                totalGames: totalGamesPlayed,
                userStats: { // Send a copy of the user's stats
                    wins: playerStats[clientSocket.username].wins,
                    losses: playerStats[clientSocket.username].losses,
                    gamesPlayed: playerStats[clientSocket.username].gamesPlayed
                },
                username: clientSocket.username // Identify whose stats these are
            });
        } else if (clientSocket.username) { // Fallback for a user known by username but missing full stats (rare)
             clientSocket.emit('globalStatsUpdate', {
                totalGames: totalGamesPlayed,
                userStats: { wins: 0, losses: 0, gamesPlayed: 0 }, // Default stats
                username: clientSocket.username
            });
        }
        // Sockets not yet registered with a username won't receive user-specific stats here.
    });
}

function handleGameOver(gameInstance) {
    if (!gameInstance || !gameInstance.isOver) {
        console.log(`[Server] handleGameOver called for game ${gameInstance?.gameId} but game is not actually over or gameInstance is null.`);
        return; // Critical check
    }
    // Prevent double processing if already handled (e.g., by disconnect and then normal game end)
    if (activeGames[gameInstance.gameId] === undefined) {
        console.log(`[Server] Game ${gameInstance.gameId} already cleaned up or processed for game over.`);
        return;
    }

    console.log(`[Server] Processing Game Over for ${gameInstance.gameId}. Winner: ${gameInstance.winner}`);

    const gamePlayers = gameInstance.players; // These are Player instances from the game
    const playerIdsInGame = gamePlayers.map(p => p.id); // Get usernames/IDs

    // Update global stats in server's playerStats object
    if (gameInstance.winner) {
        const winnerUsername = gameInstance.winner; // This is the username/ID
        if (playerStats[winnerUsername]) {
            playerStats[winnerUsername].wins++;
        } else {
            // This case should ideally not happen if players are registered correctly
            console.warn(`[Server] Winner ${winnerUsername} not found in global playerStats.`);
        }
        playerIdsInGame.forEach(playerId => {
            if (playerId !== winnerUsername && playerStats[playerId]) {
                playerStats[playerId].losses++;
            }
        });
    } else { // Draw or no winner
        playerIdsInGame.forEach(playerId => {
            if (playerStats[playerId]) {
                // No win or loss incremented for a draw, gamesPlayed was already handled at game start
            }
        });
    }
    // gamesPlayed for each player was incremented when the game started.

    // Prepare final player data for the 'gameOver' event, ensuring it includes the LATEST global stats
    const finalPlayersDataForClient = gamePlayers.map(p_instance => {
        const currentGlobalStats = playerStats[p_instance.id] || { wins: 0, losses: 0, gamesPlayed: 0 }; // Fallback
        return {
            ...p_instance.getPublicData(), // Base data from Player instance (like monster counts, playerOrder)
            wins: currentGlobalStats.wins,     // Override with latest global wins
            losses: currentGlobalStats.losses,   // Override with latest global losses
            gamesPlayed: currentGlobalStats.gamesPlayed // Override with latest global gamesPlayed
        };
    });

    const finalGameStateForClient = {
        ...gameInstance.getGameState(),    // Board state, current player (who might be winner), etc.
        players: finalPlayersDataForClient, // Replace players array with the one containing updated global stats
        totalGamesPlayed: totalGamesPlayed  // Include the server's total games count
    };

    io.to(gameInstance.gameId).emit('gameOver', {
        winner: gameInstance.winner,
        playersInGame: playerIdsInGame,     // Useful for client to know who was in this game
        finalGameState: finalGameStateForClient, // Send the comprehensive final state
        reason: gameInstance.winner ? `${gameInstance.winner} won!` : (gameInstance.players.every(p=>p.isEliminated) ? "Mutual elimination or draw!" : "The game ended.")
    });

    broadcastGlobalStatsUpdate(); // Notify all clients of potentially changed stats

    delete activeGames[gameInstance.gameId]; // Clean up the game from active list
    console.log(`[Server] Game ${gameInstance.gameId} removed from active games.`);

    // Make players leave the Socket.IO room for this game
    gamePlayers.forEach(p => {
        const playerSocket = p.socketId ? io.sockets.sockets.get(p.socketId) : null;
        if (playerSocket) {
            playerSocket.leave(gameInstance.gameId);
            // playerSocket.gameId = null; // Clear gameId from socket object if you stored it there
        }
    });
}


io.on('connection', (socket) => {
    console.log(`[Server] New client connected: ${socket.id}`);

    socket.on('registerUser', (data) => {
        const username = data.username ? data.username.trim() : "";
        if (!username) {
            socket.emit('registrationError', { message: "Username cannot be empty." }); return;
        }
        if (socket.username) { // Already registered this socket
            socket.emit('registrationError', { message: "You are already registered with this connection." }); return;
        }

        // Check if this username is already in an active game with a DIFFERENT socket
        const existingPlayerDetails = playerStats[username];
        if (existingPlayerDetails && existingPlayerDetails.socketId && existingPlayerDetails.socketId !== socket.id) {
            const gamePlayerIsIn = Object.values(activeGames).find(game =>
                game.players.some(p => p.id === username && game.getPlayerById(p.id)?.socketId === existingPlayerDetails.socketId && !game.isOver)
            );
            if (gamePlayerIsIn) {
                socket.emit('registrationError', { message: `User '${username}' is already in an active game. Please use a different username or wait.` }); return;
            }
        }

        socket.username = username; // Store username on the socket object
        connectedUsers[socket.id] = username; // Map socket.id to username

        if (!playerStats[username]) {
            playerStats[username] = { wins: 0, losses: 0, gamesPlayed: 0, socketId: socket.id };
        } else {
            playerStats[username].socketId = socket.id; // Update socketId for existing user
        }

        socket.emit('initialStats', {
            totalGames: totalGamesPlayed,
            userStats: { // Send a fresh copy
                wins: playerStats[username].wins,
                losses: playerStats[username].losses,
                gamesPlayed: playerStats[username].gamesPlayed
            },
            username: username, // Confirm the username registered
        });
        console.log(`[Server] Player '${username}' (Socket ID: ${socket.id}) registered.`);

        // Matchmaking logic
        if (waitingPlayer) {
            if (waitingPlayer.id === socket.id || waitingPlayer.username === socket.username) {
                // Should not happen if UI prevents double connect, but good to check
                socket.emit('matchmakingError', { message: "Cannot match with self or already in queue with this name." });
                return;
            }

            const player1Socket = waitingPlayer;
            const player2Socket = socket;
            waitingPlayer = null; // Clear the waiting spot

            gameIdCounter++;
            const gameId = 'game_' + gameIdCounter;
            console.log(`[Server] Pairing ${player1Socket.username} (P1) with ${player2Socket.username} (P2) for game ${gameId}`);

            // Create Player instances for the game
            // Player order 1 is typically defined as PLAYER_EDGE_DEFINITIONS[0]
            const p1 = new Player(player1Socket.id, player1Socket.username, PLAYER_EDGE_DEFINITIONS[0], 1);
            const p2 = new Player(player2Socket.id, player2Socket.username, PLAYER_EDGE_DEFINITIONS[1], 2);

            const newGame = new Game([p1, p2], gameId); // Game constructor initializes the game
            activeGames[gameId] = newGame;

            // Store gameId on sockets for easy lookup on disconnect
            player1Socket.gameId = gameId;
            player2Socket.gameId = gameId;

            player1Socket.join(gameId); // Join Socket.IO room
            player2Socket.join(gameId);
            console.log(`[Server] Game ${gameId} created. Players ${p1.username} & ${p2.username} joined room.`);

            totalGamesPlayed++;
            if(playerStats[p1.username]) playerStats[p1.username].gamesPlayed++; else console.warn("P1 stats missing on game start");
            if(playerStats[p2.username]) playerStats[p2.username].gamesPlayed++; else console.warn("P2 stats missing on game start");


            const initialGameState = newGame.getGameState();
            io.to(gameId).emit('gameStarted', initialGameState);
            console.log(`[Server] Emitted 'gameStarted' for ${gameId}. Current player: ${initialGameState.currentPlayerId}`);
            broadcastGlobalStatsUpdate(); // Update all clients with new total games and player game counts

        } else {
            waitingPlayer = socket; // This player is now waiting
            socket.emit('waitingForOpponent', { message: `Hi ${username}, waiting for another player...` });
            console.log(`[Server] Player ${username} (Socket ID: ${socket.id}) is waiting.`);
        }
    });

    socket.on('disconnect', (reason) => {
        const username = socket.username; // Username stored on socket
        const gameIdPlayerWasIn = socket.gameId; // GameId stored on socket

        if (username) {
            console.log(`[Server] Player '${username}' (ID: ${socket.id}) disconnected. Reason: ${reason}`);
            // If this socket was the one associated with the username, clear it
            if (playerStats[username] && playerStats[username].socketId === socket.id) {
                playerStats[username].socketId = null;
            }
            delete connectedUsers[socket.id]; // Remove from active connections map

            if (waitingPlayer && waitingPlayer.id === socket.id) {
                waitingPlayer = null; // Remove from waiting queue
                console.log(`[Server] Player ${username} removed from waiting queue due to disconnection.`);
            } else if (gameIdPlayerWasIn && activeGames[gameIdPlayerWasIn]) {
                const game = activeGames[gameIdPlayerWasIn];
                console.log(`[Server] Player ${username} disconnected from active game ${gameIdPlayerWasIn}.`);
                if (game && !game.isOver) {
                    game.isOver = true; // Mark game as over
                    // Assign winner to the other player
                    const remainingPlayerObject = game.players.find(p => p.id !== username);
                    if (remainingPlayerObject) {
                        game.winner = remainingPlayerObject.id;
                        if(typeof game.logEvent === 'function') game.logEvent(`Player ${remainingPlayerObject.id} wins by default due to opponent ${username} disconnection.`);
                    } else {
                        game.winner = null; // Or handle as draw/no winner if logic allows
                         if(typeof game.logEvent === 'function') game.logEvent(`Game ends due to ${username}'s disconnection, no clear winner remaining or error.`);
                    }
                    handleGameOver(game); // Process game over normally
                } else if (game && game.isOver) {
                    // Game was already over, player disconnected after. Just log.
                    console.log(`[Server] Player ${username} disconnected from already concluded game ${gameIdPlayerWasIn}. No further action needed on game state.`);
                    // The game might have already been cleaned up by handleGameOver if it finished before disconnect
                    if(activeGames[gameIdPlayerWasIn]) {
                         // If it wasn't cleaned up, it implies handleGameOver wasn't called or completed for this game yet.
                         // This path should be rare if disconnect triggers handleGameOver for non-concluded games.
                    }
                } else if (!game) {
                     // This case is if socket.gameId existed but the game is not in activeGames.
                     // Could happen if game ended and was cleaned up right before disconnect processing.
                    console.log(`[Server] Player ${username} disconnected, game ${gameIdPlayerWasIn} was not found in activeGames (likely already cleaned up).`);
                }
            }
        } else {
            console.log(`[Server] Client ${socket.id} disconnected (was not fully registered). Reason: ${reason}`);
        }
        // Clean up socket properties regardless
        delete socket.gameId;
        // socket.username is already used above, no need to delete it explicitly from the socket object as it's gone.
    });

    // Game Actions
    socket.on('actionPlaceMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username; // Assuming socket.username is reliable
        if (game && !game.isOver && playerId && playerId === game.currentPlayerId) {
            const result = game.placeMonster(playerId, data.type, data.x, data.y);
            io.to(data.gameId).emit('gameStateUpdate', game.getGameState()); // Always send update
            if (!result.success && result.message) {
                socket.emit('actionError', { message: result.message }); // Send error only to action-taker
            }
            // Check if this action ended the game (e.g., error leading to game termination, though unlikely for placeMonster)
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

    socket.on('actionMoveMonster', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
         if (game && !game.isOver && playerId && playerId === game.currentPlayerId && game.allPlayersSetupComplete) {
            const result = game.moveMonster(playerId, data.monsterId, data.newX, data.newY);
            io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
            if (game.isOver) { // Combat might end the game
                handleGameOver(game);
            } else if (result && result.message && !result.success) { // Move failed validation
                socket.emit('actionError', { message: result.message });
            }
            // If move was successful (even if combat occurred and attacker didn't move), no specific success message to single client needed,
            // as gameStateUpdate reflects the new state for everyone.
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

    socket.on('actionEndTurn', (data) => {
        const game = activeGames[data.gameId];
        const playerId = socket.username;
        if (game && !game.isOver && playerId && playerId === game.currentPlayerId) {
            const result = game.endTurn(playerId); // This will change currentPlayerId and check for game over
            io.to(data.gameId).emit('gameStateUpdate', game.getGameState());
            if (game.isOver) {
                handleGameOver(game);
            } else if (!result.success && result.message) { // Should be rare if validation is in 'endTurn'
                 socket.emit('actionError', { message: result.message });
            } else if (result.success) {
                 console.log(`[Server] Turn ended for ${playerId}. New turn for ${game.currentPlayerId} in game ${data.gameId}`);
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

server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on http://localhost:${PORT}`);
});