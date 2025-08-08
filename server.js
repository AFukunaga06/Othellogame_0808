const WebSocket = require('ws');
const express = require('express');
const http = require('http');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();
const players = new Map();

class OthelloGame {
    constructor() {
        this.board = this.initializeBoard();
        this.currentPlayer = 'black';
        this.players = { black: null, white: null };
        this.gameStarted = false;
        this.gameEnded = false;
    }

    initializeBoard() {
        const board = Array(8).fill(null).map(() => Array(8).fill(null));
        board[3][3] = 'white';
        board[3][4] = 'black';
        board[4][3] = 'black';
        board[4][4] = 'white';
        return board;
    }

    isValidMove(row, col, player) {
        if (this.board[row][col] !== null) return false;
        
        const directions = [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],           [0, 1],
            [1, -1],  [1, 0],  [1, 1]
        ];

        for (const [dr, dc] of directions) {
            if (this.checkDirection(row, col, dr, dc, player)) {
                return true;
            }
        }
        return false;
    }

    checkDirection(row, col, dr, dc, player) {
        const opponent = player === 'black' ? 'white' : 'black';
        let r = row + dr;
        let c = col + dc;
        let hasOpponent = false;

        while (r >= 0 && r < 8 && c >= 0 && c < 8) {
            if (this.board[r][c] === opponent) {
                hasOpponent = true;
            } else if (this.board[r][c] === player && hasOpponent) {
                return true;
            } else {
                break;
            }
            r += dr;
            c += dc;
        }
        return false;
    }

    makeMove(row, col, player) {
        if (!this.isValidMove(row, col, player)) return false;

        this.board[row][col] = player;
        
        const directions = [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],           [0, 1],
            [1, -1],  [1, 0],  [1, 1]
        ];

        for (const [dr, dc] of directions) {
            this.flipDirection(row, col, dr, dc, player);
        }

        this.currentPlayer = this.currentPlayer === 'black' ? 'white' : 'black';
        return true;
    }

    flipDirection(row, col, dr, dc, player) {
        const opponent = player === 'black' ? 'white' : 'black';
        const toFlip = [];
        let r = row + dr;
        let c = col + dc;

        while (r >= 0 && r < 8 && c >= 0 && c < 8) {
            if (this.board[r][c] === opponent) {
                toFlip.push([r, c]);
            } else if (this.board[r][c] === player) {
                for (const [fr, fc] of toFlip) {
                    this.board[fr][fc] = player;
                }
                break;
            } else {
                break;
            }
            r += dr;
            c += dc;
        }
    }

    getValidMoves(player) {
        const moves = [];
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                if (this.isValidMove(row, col, player)) {
                    moves.push([row, col]);
                }
            }
        }
        return moves;
    }

    getScore() {
        let black = 0, white = 0;
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                if (this.board[row][col] === 'black') black++;
                else if (this.board[row][col] === 'white') white++;
            }
        }
        return { black, white };
    }

    isGameOver() {
        const blackMoves = this.getValidMoves('black');
        const whiteMoves = this.getValidMoves('white');
        return blackMoves.length === 0 && whiteMoves.length === 0;
    }
}

wss.on('connection', (ws) => {
    const playerId = uuidv4();
    players.set(playerId, { ws, roomId: null, color: null });

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            handleMessage(playerId, data);
        } catch (error) {
            console.error('Invalid message:', error);
        }
    });

    ws.on('close', () => {
        const player = players.get(playerId);
        if (player && player.roomId) {
            leaveRoom(playerId, player.roomId);
        }
        players.delete(playerId);
    });

    ws.send(JSON.stringify({
        type: 'connected',
        playerId: playerId
    }));
});

function handleMessage(playerId, data) {
    const player = players.get(playerId);
    if (!player) return;

    switch (data.type) {
        case 'createRoom':
            createRoom(playerId);
            break;
        case 'joinRoom':
            joinRoom(playerId, data.roomId);
            break;
        case 'makeMove':
            makeMove(playerId, data.row, data.col);
            break;
        case 'leaveRoom':
            leaveRoom(playerId, player.roomId);
            break;
    }
}

function createRoom(playerId) {
    const roomId = uuidv4().substring(0, 8);
    const game = new OthelloGame();
    
    rooms.set(roomId, {
        game: game,
        players: [playerId],
        createdAt: Date.now()
    });

    const player = players.get(playerId);
    player.roomId = roomId;
    player.color = 'black';
    game.players.black = playerId;

    player.ws.send(JSON.stringify({
        type: 'roomCreated',
        roomId: roomId,
        color: 'black'
    }));
}

function joinRoom(playerId, roomId) {
    const room = rooms.get(roomId);
    if (!room) {
        const player = players.get(playerId);
        player.ws.send(JSON.stringify({
            type: 'error',
            message: 'Room not found'
        }));
        return;
    }

    if (room.players.length >= 2) {
        const player = players.get(playerId);
        player.ws.send(JSON.stringify({
            type: 'error',
            message: 'Room is full'
        }));
        return;
    }

    room.players.push(playerId);
    const player = players.get(playerId);
    player.roomId = roomId;
    player.color = 'white';
    room.game.players.white = playerId;
    room.game.gameStarted = true;

    broadcastToRoom(roomId, {
        type: 'gameStart',
        board: room.game.board,
        currentPlayer: room.game.currentPlayer,
        players: {
            black: room.game.players.black,
            white: room.game.players.white
        }
    });

    player.ws.send(JSON.stringify({
        type: 'roomJoined',
        roomId: roomId,
        color: 'white'
    }));
}

function makeMove(playerId, row, col) {
    const player = players.get(playerId);
    if (!player || !player.roomId) return;

    const room = rooms.get(player.roomId);
    if (!room || !room.game.gameStarted) return;

    if (room.game.currentPlayer !== player.color) {
        player.ws.send(JSON.stringify({
            type: 'error',
            message: 'Not your turn'
        }));
        return;
    }

    if (room.game.makeMove(row, col, player.color)) {
        const validMoves = room.game.getValidMoves(room.game.currentPlayer);
        
        if (validMoves.length === 0) {
            room.game.currentPlayer = room.game.currentPlayer === 'black' ? 'white' : 'black';
            const newValidMoves = room.game.getValidMoves(room.game.currentPlayer);
            
            if (newValidMoves.length === 0) {
                room.game.gameEnded = true;
                const score = room.game.getScore();
                broadcastToRoom(player.roomId, {
                    type: 'gameEnd',
                    board: room.game.board,
                    score: score,
                    winner: score.black > score.white ? 'black' : score.white > score.black ? 'white' : 'tie'
                });
                return;
            }
        }

        broadcastToRoom(player.roomId, {
            type: 'moveMade',
            board: room.game.board,
            currentPlayer: room.game.currentPlayer,
            score: room.game.getScore(),
            validMoves: room.game.getValidMoves(room.game.currentPlayer)
        });
    } else {
        player.ws.send(JSON.stringify({
            type: 'error',
            message: 'Invalid move'
        }));
    }
}

function leaveRoom(playerId, roomId) {
    const room = rooms.get(roomId);
    if (!room) return;

    room.players = room.players.filter(id => id !== playerId);
    
    if (room.players.length === 0) {
        rooms.delete(roomId);
    } else {
        broadcastToRoom(roomId, {
            type: 'playerLeft',
            playerId: playerId
        });
    }

    const player = players.get(playerId);
    if (player) {
        player.roomId = null;
        player.color = null;
    }
}

function broadcastToRoom(roomId, message) {
    const room = rooms.get(roomId);
    if (!room) return;

    room.players.forEach(playerId => {
        const player = players.get(playerId);
        if (player && player.ws.readyState === WebSocket.OPEN) {
            player.ws.send(JSON.stringify(message));
        }
    });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
