const socket = io("/", { path: "/real-time" });

const statePre = document.getElementById("state");
const startBtn = document.getElementById("start-btn");
const resetBtn = document.getElementById("reset-btn");

function renderState(state) {
  statePre.textContent = JSON.stringify(state, null, 2);
  
  if (state.status === "playing" || state.status === "finished") {
    startBtn.disabled = true;
    startBtn.textContent = "Game Active";
  } else if (state.players && state.players.length >= 2) {
    startBtn.disabled = false;
    startBtn.textContent = "Start Game";
  } else {
    startBtn.disabled = true;
    startBtn.textContent = "Need 2 Players";
  }
}

async function getState() {
  try {
    const res = await fetch("http://localhost:5050/game/state");
    const data = await res.json();
    renderState(data);
  } catch (e) {
    console.error(e);
  }
}

async function startGame() {
  try {
    const res = await fetch("http://localhost:5050/game/start", { method: "POST" });
    const data = await res.json();
    if (!data.ok) {
      alert(data.message);
    }
  } catch (e) {
    console.error(e);
  }
}

async function resetGame() {
  try {
    await fetch("http://localhost:5050/game/reset", { method: "POST" });
  } catch (e) {
    console.error(e);
  }
}

startBtn.addEventListener("click", startGame);
resetBtn.addEventListener("click", resetGame);

socket.on("game:state", renderState);
socket.on("game:result", (payload) => {
 
  getState();
});

getState();
