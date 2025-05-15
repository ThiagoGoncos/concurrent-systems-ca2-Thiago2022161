const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path'); 

const Game = require('./gameLogic/game');
const Player = require('./gameLogic/player');
const Board = require('./gameLogic/board');
const Monster = require('./gameLogic/monster');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*", 
        methods: ["GET", "POST"]
    }
});

let totalGamesPlayed = 0;
let playerStats = {}; 
let connectedUsers = {};
let activeGames = {}; 
let waitingPlayer = null; 
let gameIdCounter = 0; 

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => {
        if (err) {
            console.error("Error sending index.html:", err);
            res.status(500).send("Error loading the game. Please check server logs for more details. Make sure index.html is in the 'public' folder.");
        }
    });
});

io.on('connection', (socket) => {
    console.log(`New client connected: ${socket.id}`);

    socket.on('registerUser', (data) => {
        const username = data.username;
        if (!username || username.trim() === "") {
            socket.emit('registrationError', { message: "Username cannot be empty." });
            console.log(`Registration failed for ${socket.id}: Empty username.`);
            return;
        }

        console.log(`Player '${username}' (Socket ID: ${socket.id}) attempting to register.`);

        socket.username = username; 
        connectedUsers[socket.id] = username;

        if (!playerStats[username]) {
            playerStats[username] = {
                wins: 0,
                losses: 0,
                gamesPlayed: 0,
                socketId: socket.id,
            };
            console.log(`New player registered: ${username}. Initializing stats.`);
        } else {
            playerStats[username].socketId = socket.id; 
            console.log(`Player ${username} reconnected or opened new session. Updated socketId.`);
        }

        socket.emit('initialStats', {
            totalGames: totalGamesPlayed,
            userStats: {
                wins: playerStats[username].wins,
                losses: playerStats[username].losses,
                gamesPlayed: playerStats[username].gamesPlayed,
            },
            username: username,
        });
        console.log(`Player '${username}' (ID: ${socket.id}) successfully registered and received initial stats.`);
    });

    socket.on('disconnect', (reason) => {
        const username = connectedUsers[socket.id];
        if (username) {
            console.log(`Player '${username}' (ID: ${socket.id}) disconnected. Reason: ${reason}`);
            if (playerStats[username] && playerStats[username].socketId === socket.id) {
                playerStats[username].socketId = null; 
                console.log(`Socket ID for ${username} cleared.`);
            }
            if (waitingPlayer && waitingPlayer.id === socket.id) {
                waitingPlayer = null;
                console.log(`Player ${username} removed from waiting queue due to disconnect.`);
            }
            delete connectedUsers[socket.id];
        } else {
            console.log(`Client ${socket.id} disconnected (was not registered or already cleaned up). Reason: ${reason}`);
        }
    });
});

server.listen(PORT, () => {
    console.log(`Monster Mayhem server running on http://localhost:${PORT}`);
});
