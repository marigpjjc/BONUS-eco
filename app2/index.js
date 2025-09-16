const socket = io("/", { path: "/real-time" });

const joinDiv = document.getElementById("join");
const gameDiv = document.getElementById("game");
const nameInput = document.getElementById("name");
const joinBtn = document.getElementById("join-btn");
const joinMsg = document.getElementById("join-msg");
const playersDiv = document.getElementById("players");
const statePre = document.getElementById("state");
const resultDiv = document.getElementById("result");
const leaveBtn = document.getElementById("leave-btn");
const timerDisplay = document.getElementById("timer-display");

function renderPlayers(players) {
  playersDiv.innerHTML = players
    .map((p) => {
      const moveStatus = p.move === "***" ? "🔒" : (p.move ? "✅" : "⏳");
      return `<div>${p.name} ${moveStatus}</div>`;
    }) 
    .join("");
}

function renderState(state) {
  statePre.textContent = JSON.stringify(state, null, 2);
  renderPlayers(state.players || []);
  const isPlayer = (state.players || []).some((p) => p.socketId === socket.id);
  if (isPlayer) {
    joinDiv.style.display = "none";
    gameDiv.style.display = "block";
    
    if (state.status === "playing" && state.timeRemaining > 0) {
      timerDisplay.textContent = `⏰ Tiempo: ${state.timeRemaining}s`;
      timerDisplay.style.color = state.timeRemaining <= 5 ? "#ff0000" : "#ff6b6b";
    } else {
      timerDisplay.textContent = "";
    }
    
    if (state.status === "waiting") {
      resultDiv.textContent = "Esperando a otro jugador...";
    } else if (state.status === "ready") {
      resultDiv.textContent = "Esperando que se inicie el juego...";
    } else if (state.status === "playing") {
      resultDiv.textContent = "¡Juego activo! Elige tu jugada:";
    } else if (state.status === "finished") {
    }
  } else {
    joinDiv.style.display = "block";
    gameDiv.style.display = "none";
  }
}

joinBtn.addEventListener("click", () => {
  const name = nameInput.value.trim();
  if (!name) {
    joinMsg.textContent = "Pon tu nombre";
    return;
  }
  socket.emit("player:join", { name });
});

Array.from(document.querySelectorAll(".move")).forEach((btn) => {
  btn.addEventListener("click", () => {
    const move = btn.getAttribute("data-move");
    socket.emit("player:move", { move });
  });
});

leaveBtn.addEventListener("click", () => {
  socket.emit("player:leave");
});

socket.on("player:error", (payload) => {
  joinMsg.textContent = payload.message || "Error";
});

socket.on("player:rejected", (payload) => {
  joinMsg.textContent = payload.message || "Sala llena";
});

socket.on("game:state", renderState);

socket.on("game:result", ({ winner, reason, players }) => {
  timerDisplay.textContent = "";
  if (winner === "draw") {
    resultDiv.textContent = `Empate: ${reason}`;
  } else if (winner === "timeout") {
    resultDiv.textContent = `⏰ ${reason}`;
  } else {
    const winName = (players || []).find((p) => p.socketId === winner)?.name || "Jugador";
    resultDiv.textContent = `🏆 Ganador: ${winName} (${reason})`;
  }
});

socket.on("game:started", () => {
  resultDiv.textContent = "¡Juego iniciado! Elige tu jugada:";
});

socket.on("game:timer", ({ timeRemaining }) => {
  if (timeRemaining > 0) {
    timerDisplay.textContent = `⏰ Tiempo: ${timeRemaining}s`;
    timerDisplay.style.color = timeRemaining <= 5 ? "#ff0000" : "#ff6b6b";
  } else {
    timerDisplay.textContent = "";
  }
});
