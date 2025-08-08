class OthelloClient {
    constructor() {
        this.ws = null;
        this.playerId = null;
        this.roomId = null;
        this.playerColor = null;
        this.gameBoard = null;
        this.currentPlayer = 'black';
        this.validMoves = [];
        
        this.initializeElements();
        this.attachEventListeners();
        this.connect();
    }

    initializeElements() {
        this.screens = {
            menu: document.getElementById('menu'),
            waiting: document.getElementById('waiting'),
            game: document.getElementById('game'),
            gameEnd: document.getElementById('gameEnd')
        };

        this.elements = {
            createRoomBtn: document.getElementById('createRoomBtn'),
            joinRoomBtn: document.getElementById('joinRoomBtn'),
            roomIdInput: document.getElementById('roomIdInput'),
            leaveRoomBtn: document.getElementById('leaveRoomBtn'),
            leaveGameBtn: document.getElementById('leaveGameBtn'),
            backToMenuBtn: document.getElementById('backToMenuBtn'),
            currentRoomId: document.getElementById('currentRoomId'),
            board: document.getElementById('board'),
            blackScore: document.getElementById('blackScore'),
            whiteScore: document.getElementById('whiteScore'),
            turnInfo: document.getElementById('turnInfo'),
            yourColor: document.getElementById('yourColor'),
            gameResult: document.getElementById('gameResult'),
            finalBlackScore: document.getElementById('finalBlackScore'),
            finalWhiteScore: document.getElementById('finalWhiteScore'),
            status: document.getElementById('status')
        };
    }

    attachEventListeners() {
        this.elements.createRoomBtn.addEventListener('click', () => this.createRoom());
        this.elements.joinRoomBtn.addEventListener('click', () => this.joinRoom());
        this.elements.leaveRoomBtn.addEventListener('click', () => this.leaveRoom());
        this.elements.leaveGameBtn.addEventListener('click', () => this.leaveRoom());
        this.elements.backToMenuBtn.addEventListener('click', () => this.backToMenu());
        
        this.elements.roomIdInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.joinRoom();
            }
        });
    }

    connect() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
            this.showStatus('サーバーに接続しました', 'success');
        };

        this.ws.onmessage = (event) => {
            const data = JSON.parse(event.data);
            this.handleMessage(data);
        };

        this.ws.onclose = () => {
            this.showStatus('サーバーとの接続が切断されました', 'error');
            setTimeout(() => this.connect(), 3000);
        };

        this.ws.onerror = (error) => {
            this.showStatus('接続エラーが発生しました', 'error');
        };
    }

    handleMessage(data) {
        switch (data.type) {
            case 'connected':
                this.playerId = data.playerId;
                break;
            case 'roomCreated':
                this.roomId = data.roomId;
                this.playerColor = data.color;
                this.showWaitingScreen();
                break;
            case 'roomJoined':
                this.roomId = data.roomId;
                this.playerColor = data.color;
                break;
            case 'gameStart':
                this.gameBoard = data.board;
                this.currentPlayer = data.currentPlayer;
                this.showGameScreen();
                this.updateBoard();
                this.updateGameInfo();
                break;
            case 'moveMade':
                this.gameBoard = data.board;
                this.currentPlayer = data.currentPlayer;
                this.validMoves = data.validMoves || [];
                this.updateBoard();
                this.updateGameInfo();
                this.updateScore(data.score);
                break;
            case 'gameEnd':
                this.gameBoard = data.board;
                this.updateBoard();
                this.showGameEndScreen(data.winner, data.score);
                break;
            case 'playerLeft':
                this.showStatus('相手プレイヤーが退出しました', 'warning');
                this.backToMenu();
                break;
            case 'error':
                this.showStatus(data.message, 'error');
                break;
        }
    }

    createRoom() {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'createRoom' }));
        }
    }

    joinRoom() {
        const roomId = this.elements.roomIdInput.value.trim();
        if (!roomId) {
            this.showStatus('ルームIDを入力してください', 'error');
            return;
        }

        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ 
                type: 'joinRoom', 
                roomId: roomId 
            }));
        }
    }

    leaveRoom() {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'leaveRoom' }));
        }
        this.backToMenu();
    }

    makeMove(row, col) {
        if (this.currentPlayer !== this.playerColor) {
            this.showStatus('あなたの番ではありません', 'warning');
            return;
        }

        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({
                type: 'makeMove',
                row: row,
                col: col
            }));
        }
    }

    showScreen(screenName) {
        Object.values(this.screens).forEach(screen => {
            screen.classList.add('hidden');
        });
        this.screens[screenName].classList.remove('hidden');
    }

    showWaitingScreen() {
        this.elements.currentRoomId.textContent = this.roomId;
        this.showScreen('waiting');
    }

    showGameScreen() {
        this.elements.yourColor.textContent = this.playerColor === 'black' ? '黒' : '白';
        this.createBoard();
        this.showScreen('game');
    }

    showGameEndScreen(winner, score) {
        let resultText = '';
        if (winner === 'tie') {
            resultText = '引き分けです！';
        } else if (winner === this.playerColor) {
            resultText = 'あなたの勝利です！';
        } else {
            resultText = 'あなたの負けです...';
        }

        this.elements.gameResult.textContent = resultText;
        this.elements.finalBlackScore.textContent = score.black;
        this.elements.finalWhiteScore.textContent = score.white;
        this.showScreen('gameEnd');
    }

    backToMenu() {
        this.roomId = null;
        this.playerColor = null;
        this.gameBoard = null;
        this.elements.roomIdInput.value = '';
        this.showScreen('menu');
    }

    createBoard() {
        this.elements.board.innerHTML = '';
        
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                const cell = document.createElement('div');
                cell.className = 'cell';
                cell.dataset.row = row;
                cell.dataset.col = col;
                
                cell.addEventListener('click', () => {
                    this.makeMove(row, col);
                });
                
                this.elements.board.appendChild(cell);
            }
        }
    }

    updateBoard() {
        const cells = this.elements.board.querySelectorAll('.cell');
        
        cells.forEach(cell => {
            const row = parseInt(cell.dataset.row);
            const col = parseInt(cell.dataset.col);
            const piece = this.gameBoard[row][col];
            
            cell.innerHTML = '';
            cell.classList.remove('valid-move');
            
            if (piece) {
                const pieceElement = document.createElement('div');
                pieceElement.className = `piece ${piece}`;
                cell.appendChild(pieceElement);
            }
            
            if (this.isValidMove(row, col)) {
                cell.classList.add('valid-move');
            }
        });
    }

    isValidMove(row, col) {
        return this.validMoves.some(move => move[0] === row && move[1] === col);
    }

    updateGameInfo() {
        const turnText = this.currentPlayer === 'black' ? '黒の番です' : '白の番です';
        this.elements.turnInfo.textContent = turnText;
        
        if (this.currentPlayer === this.playerColor) {
            this.elements.turnInfo.style.color = '#4299e1';
            this.elements.turnInfo.style.fontWeight = 'bold';
        } else {
            this.elements.turnInfo.style.color = '#4a5568';
            this.elements.turnInfo.style.fontWeight = 'normal';
        }
    }

    updateScore(score) {
        this.elements.blackScore.textContent = score.black;
        this.elements.whiteScore.textContent = score.white;
    }

    showStatus(message, type = 'info') {
        this.elements.status.textContent = message;
        this.elements.status.className = `status show ${type}`;
        
        setTimeout(() => {
            this.elements.status.classList.remove('show');
        }, 3000);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new OthelloClient();
});
