const express = require("express");
const path = require("path");
const { Server } = require("socket.io");
const { createServer } = require("http");

const app = express();

const httpServer = createServer(app);

const io = new Server(httpServer, {
  path: "/real-time",
  cors: {
    origin: "*",
  },
});

app.use(express.json());
app.use("/app1", express.static(path.join(__dirname, "app1")));
app.use("/app2", express.static(path.join(__dirname, "app2")));

let users = [
  {
    id: 1,
    name: "John Doe",
  },
];

app.get("/users", (req, res) => {
  res.send(users);
});

app.post("/users", (req, res) => {
  const { id, name } = req.body;
  users.push({ id, name });
  res.send(users);
});

app.post("/change-screen", (req, res) => {
  io.emit("next-screen");
  res.send({ message: "Cambio de pantalla exitoso" });
});

const VALID_MOVES = ["rock", "paper", "scissors"];

const gameState = {
  players: {}, 
  createdAt: Date.now(),
  status: "waiting", 
  adminStarted: false, 
  result: null, 
  gameTimer: null,
  timeRemaining: 0, 
};

function getPlayersArray() {
  return Object.entries(gameState.players).map(([socketId, data]) => ({
    socketId,
    name: data.name,
    move: data.move || null,
  }));
}

function getPlayersArrayForOthers(excludeSocketId) {
  return Object.entries(gameState.players).map(([socketId, data]) => ({
    socketId,
    name: data.name,
    move: socketId === excludeSocketId ? (data.move || null) : (data.move ? "***" : null), // Hide other players' moves
  }));
}

function computeWinner() {
  const players = getPlayersArray();
  if (players.length !== 2) return null;
  const [p1, p2] = players;
  const m1 = p1.move;
  const m2 = p2.move;
  if (!m1 || !m2) return null;

  if (m1 === m2) {
    return { winner: "draw", reason: `${m1} equals ${m2}` };
  }

  const beats = {
    rock: "scissors",
    paper: "rock",
    scissors: "paper",
  };

  if (beats[m1] === m2) {
    return { winner: p1.socketId, reason: `${m1} beats ${m2}` };
  } else {
    return { winner: p2.socketId, reason: `${m2} beats ${m1}` };
  }
}

function resetGame() {
  for (const key of Object.keys(gameState.players)) {
    gameState.players[key].move = null;
  }
  gameState.status = Object.keys(gameState.players).length < 2 ? "waiting" : "ready";
  gameState.adminStarted = false;
  gameState.result = null;
  if (gameState.gameTimer) {
    clearInterval(gameState.gameTimer);
    gameState.gameTimer = null;
  }
  gameState.timeRemaining = 0;
}

function startGame() {
  if (Object.keys(gameState.players).length >= 2) {
    gameState.status = "playing";
    gameState.adminStarted = true;
    gameState.timeRemaining = 15;
    
    gameState.gameTimer = setInterval(() => {
      gameState.timeRemaining--;

      io.emit("game:timer", { timeRemaining: gameState.timeRemaining });
      
      if (gameState.timeRemaining <= 0) {
        const players = getPlayersArray();
        const playersWithMoves = players.filter(p => p.move);
        
        if (playersWithMoves.length === 0) {
          gameState.status = "finished";
          gameState.result = { winner: "timeout", reason: "Nadie hizo una jugada a tiempo" };
          io.emit("game:result", {
            ...gameState.result,
            players: getPlayersArray(),
          });
        } else if (playersWithMoves.length === 1) {
          gameState.status = "finished";
          gameState.result = { 
            winner: playersWithMoves[0].socketId, 
            reason: `${playersWithMoves[0].name} ganó por tiempo` 
          };
          io.emit("game:result", {
            ...gameState.result,
            players: getPlayersArray(),
          });
        }
        
        clearInterval(gameState.gameTimer);
        gameState.gameTimer = null;
        io.emit("game:state", serializeState());
      }
    }, 1000);
    
    return true;
  }
  return false;
}

function serializeState() {
  return {
    status: gameState.status,
    players: getPlayersArray(),
    result: gameState.result,
    adminStarted: gameState.adminStarted,
    timeRemaining: gameState.timeRemaining,
    createdAt: gameState.createdAt,
  };
}

app.get("/game/state", (req, res) => {
  res.send(serializeState());
});

app.post("/game/reset", (req, res) => {
  resetGame();
  io.emit("game:state", serializeState());
  res.send({ ok: true });
});

app.post("/game/start", (req, res) => {
  const started = startGame();
  if (started) {
    io.emit("game:state", serializeState());
    io.emit("game:started");
    res.send({ ok: true, message: "Juego iniciado" });
  } else {
    res.send({ ok: false, message: "Se necesitan al menos 2 jugadores" });
  }
});

io.on("connection", (socket) => {
  
  const stateForClient = {
    ...serializeState(),
    players: getPlayersArrayForOthers(socket.id)
  };
  socket.emit("game:state", stateForClient);

  socket.on("player:join", ({ name }) => {
    if (typeof name !== "string" || !name.trim()) {
      socket.emit("player:error", { message: "Nombre inválido" });
      return;
    }
    const currentPlayers = Object.keys(gameState.players).length;
    if (currentPlayers >= 2 && !gameState.players[socket.id]) {
      socket.emit("player:rejected", { message: "La sala está llena" });
      return;
    }
    gameState.players[socket.id] = { name: name.trim(), move: null };
    gameState.status = Object.keys(gameState.players).length < 2 ? "waiting" : "ready";
    
    io.sockets.sockets.forEach((clientSocket) => {
      const stateForClient = {
        ...serializeState(),
        players: getPlayersArrayForOthers(clientSocket.id)
      };
      clientSocket.emit("game:state", stateForClient);
    });
  });

  socket.on("player:leave", () => {
    if (gameState.players[socket.id]) {
      delete gameState.players[socket.id];
      gameState.status = Object.keys(gameState.players).length < 2 ? "waiting" : "ready";
      gameState.result = null;
      
      io.sockets.sockets.forEach((clientSocket) => {
        const stateForClient = {
          ...serializeState(),
          players: getPlayersArrayForOthers(clientSocket.id)
        };
        clientSocket.emit("game:state", stateForClient);
      });
    }
  });

  socket.on("player:move", ({ move }) => {
    if (!gameState.players[socket.id]) {
      socket.emit("player:error", { message: "Debes unirte primero" });
      return;
    }
    if (gameState.status !== "playing") {
      socket.emit("player:error", { message: "El juego no ha comenzado aún" });
      return;
    }
    if (!VALID_MOVES.includes(move)) {
      socket.emit("player:error", { message: "Movimiento inválido" });
      return;
    }
    gameState.players[socket.id].move = move;

    const outcome = computeWinner();
    if (outcome) {
      gameState.status = "finished";
      gameState.result = outcome;
      if (gameState.gameTimer) {
        clearInterval(gameState.gameTimer);
        gameState.gameTimer = null;
      }
      io.emit("game:result", {
        ...outcome,
        players: getPlayersArray(),
      });
    }
    
    io.sockets.sockets.forEach((clientSocket) => {
      const stateForClient = {
        ...serializeState(),
        players: getPlayersArrayForOthers(clientSocket.id)
      };
      clientSocket.emit("game:state", stateForClient);
    });
  });

  socket.on("disconnect", () => {
    if (gameState.players[socket.id]) {
      delete gameState.players[socket.id];
      gameState.status = Object.keys(gameState.players).length < 2 ? "waiting" : "ready";
      gameState.result = null;
      
      io.sockets.sockets.forEach((clientSocket) => {
        const stateForClient = {
          ...serializeState(),
          players: getPlayersArrayForOthers(clientSocket.id)
        };
        clientSocket.emit("game:state", stateForClient);
      });
    }
  });
});

httpServer.listen(5050, () =>
  console.log(`Server running at http://localhost:${5050}`)
);
