let ws = null;
let currentUser=null;

function router() {
  const hash = window.location.hash;

  document.getElementById("login-view").classList.add("hidden");
  document.getElementById("register-view").classList.add("hidden");
  document.getElementById("chat-view").classList.add("hidden");

  if (hash === "#/chat") {
    document.getElementById("chat-view").classList.remove("hidden");
    connectWebSocket();

    document.getElementById("username-display").textContent = currentUser;

    connectWebSocket();
  } else if (hash === "#/register") {
    document.getElementById("register-view").classList.remove("hidden");
    disconnectWebSocket();
  } else {
    document.getElementById("login-view").classList.remove("hidden");
    disconnectWebSocket();
  }
}

window.addEventListener("load", router);
window.addEventListener("hashchange", router);

function goRegister() {
  window.location.hash = "#/register";
}

function goLogin() {
  window.location.hash = "#/login";
}

//register a new user
async function register(event) {
  event.preventDefault();

  const name = document.getElementById("reg-name").value;
  const email = document.getElementById("reg-email").value;
  const password = document.getElementById("reg-password").value;

  try {
    const response = await fetch("http://127.0.0.1:8000/users/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });

    if (!response.ok) {
      const error = await response.json();
      alert(error.detail || "Register failed!");
      return;
    }

    alert("Registration Successful! Please Login.");
    window.location.hash = "#/login";
  } catch (error) {
    console.error(error);
    alert("Server unreachable. Please try again later.");
  }
}

//Login
async function login(event) {
  event.preventDefault();
  const email = document.getElementById("login-email").value;
  const password = document.getElementById("login-password").value;

  try {
    const formData = new URLSearchParams();
    formData.append("username", email);
    formData.append("password", password);

    const response = await fetch("http://127.0.0.1:8000/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json();
      alert(error.detail || "Login failed.");
      return;
    }

    const result = await response.json();

    currentUser = result.name;

    localStorage.setItem("current_user", currentUser);

    localStorage.setItem("access_token", result.access_token);

    window.location.hash = "#/chat";
  } catch (error) {
    console.error(error);
    alert("Server unreachable. Try again later.");
  }
}
//Logout
function logout() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("current_user");
  disconnectWebSocket();
  window.location.hash = "#/login";
}

//websocket connection
function connectWebSocket() {
  if (ws) return;

  const token = localStorage.getItem("access_token");
  if (!token) return;

  ws = new WebSocket(`ws://127.0.0.1:8000/ws?token=${token}`);

  ws.onmessage = function (event) {
    const messages = document.getElementById("messages");
    const li = document.createElement("li");
    li.classList.add("message");

    // Check if message is from current user
    const messageText = event.data;
    const isCurrentUser = messageText.startsWith(`${currentUser} says:`);

    if (isCurrentUser) {
      li.classList.add("sender"); // current user messages on right
    } else {
      li.classList.add("receiver"); // other users' messages on left
    }

    li.textContent = event.data;
    messages.appendChild(li);
    messages.scrollTop = messages.scrollHeight;
  };

  ws.onclose = function () {
    console.log("WebSocket disconnected!");
  };
}

//Disconnect websocket
function disconnectWebSocket() {
  if (ws) {
    ws.close();
    ws = null;
  }
}

function sendMessage(event) {
  event.preventDefault();
  const input = document.getElementById("message-input");
  const message = input.value.trim();

  if (ws && message) {
    ws.send(message);
    input.value = "";
  }
}
