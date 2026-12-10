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
    updateMeAvatar();
  } else if (hash === "#/register") {
    document.getElementById("register-view").classList.remove("hidden");
    disconnectWebSocket();
  } else {
    document.getElementById("login-view").classList.remove("hidden");
    disconnectWebSocket();
  }
}

window.addEventListener("load", async () => {
  await restoreSession();
  router();
});
window.addEventListener("hashchange", router);

// Restore identity after a refresh so own vs. other messages
// are classified correctly (and expired tokens bounce to login).
async function restoreSession() {
  const token = localStorage.getItem("access_token");
  if (!token) return;
  try {
    const response = await fetch("/users/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) {
      const me = await response.json();
      currentUser = me.name;
      localStorage.setItem("current_user", me.name);
    } else if (response.status === 401 || response.status === 403) {
      localStorage.removeItem("access_token");
      localStorage.removeItem("current_user");
      if (window.location.hash === "#/chat") window.location.hash = "#/login";
    }
  } catch (error) {
    console.error("Session restore failed:", error);
  }
}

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
    const response = await fetch("/users/", {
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

    const response = await fetch("/login", {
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
  currentUser = null;
  everConnected = false; // next sign-in is a fresh join, not a reconnect
  suppressOwnJoin = false;
  disconnectWebSocket();
  window.location.hash = "#/login";
  showToast("Signed out. See you soon 👋");
}

/* ---------------- connection status (header dot + label) ---------------- */

const CONNECTION_LABELS = {
  connected: "Online",
  connecting: "Connecting…",
  reconnecting: "Reconnecting…",
  offline: "Offline",
};

function setConnectionState(state) {
  const dot = document.getElementById("conn-dot");
  const label = document.getElementById("conn-status");
  if (!dot || !label) return;

  dot.className = "conn-dot " + state;
  label.className = "conn " + state;
  label.textContent = CONNECTION_LABELS[state] || "Offline";
}

/* Auto-reconnect with backoff. The WebSocket contract is untouched —
   this is purely client-side handling of unexpected drops. */
let manualClose = false;
let reconnectTimer = null;
let reconnectAttempt = 0;
let everConnected = false;
let suppressOwnJoin = false; // set on reconnect: server's own-join is replaced below
let suppressOwnJoinAt = 0;

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15000];

function connectWebSocket() {
  if (
    ws &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  )
    return;

  const token = localStorage.getItem("access_token");
  if (!token) return;

  clearTimeout(reconnectTimer);
  manualClose = false;
  setConnectionState(reconnectAttempt > 0 ? "reconnecting" : "connecting");

  // Same origin as the page: ws:// in dev, wss:// behind HTTPS in production.
  const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const sock = new WebSocket(`${wsProto}//${window.location.host}/ws?token=${token}`);
  ws = sock;

  sock.onopen = function () {
    if (sock !== ws) return;
    const isReconnect = everConnected;
    everConnected = true;
    reconnectAttempt = 0;
    setConnectionState("connected");
    if (isReconnect) {
      // The server will broadcast our own join again; swap it for an
      // accurate local line so people don't see us "rejoin" from nowhere.
      suppressOwnJoin = true;
      suppressOwnJoinAt = Date.now();
    }
  };

  sock.onmessage = function (event) {
    if (sock === ws) addMessage(event.data);
  };

  sock.onclose = function () {
    if (sock !== ws) return;
    ws = null;
    clearAllTyping();
    if (manualClose) {
      setConnectionState("offline");
      return;
    }
    if (reconnectAttempt < RECONNECT_DELAYS.length) {
      const delay = RECONNECT_DELAYS[reconnectAttempt++];
      setConnectionState("reconnecting");
      reconnectTimer = setTimeout(connectWebSocket, delay);
    } else {
      setConnectionState("offline");
      appendSystemLine(
        "Couldn't reconnect. Check your connection, then refresh.",
        "sys-leave"
      );
    }
  };
}

//Disconnect websocket
function disconnectWebSocket() {
  manualClose = true;
  clearTimeout(reconnectTimer);
  reconnectAttempt = 0;
  clearAllTyping();
  if (ws) {
    const sock = ws;
    ws = null;
    try {
      sock.close();
    } catch (_) {
      /* already closed */
    }
  }
  setConnectionState("offline");
}

/* ---------------------------------------------------------------
   Message rendering — WhatsApp/Messenger-style flow:
   - own messages on the right, other people's on the left
   - avatar + name only at the start of a group; the run's tail
     flattens its corner retroactively when the run ends
   - join/leave events as centered pills, never bubbles
   - smart auto-scroll: sticks to the bottom only when the user is
     already there; otherwise offers a "New messages" pill
   --------------------------------------------------------------- */
let lastSender = null; // sender of the previous message (drives grouping)
let runRow = null; // first row of the currently open run (for tail shaping)
let lastSystemText = null; // suppresses exact consecutive duplicates

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function nearBottom(list) {
  return list.scrollHeight - list.scrollTop - list.clientHeight < 90;
}

function scrollToBottom(list, smooth) {
  list.scrollTo({
    top: list.scrollHeight,
    behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
  });
}

function showJump() {
  const btn = document.getElementById("btn-jump");
  if (btn) btn.classList.remove("hidden");
}

function hideJump() {
  const btn = document.getElementById("btn-jump");
  if (btn) btn.classList.add("hidden");
}

/* ---------------- typing indicator ----------------
   Signal frame: "\u0001typing\u0001" sent through the existing WebSocket.
   The server broadcasts it verbatim as "{name} says: …"; clients recognize
   the reserved payload, render the animation, and never show it as chat. */

const TYPING_FRAME = "\u0001typing\u0001";
const TYPING_TTL = 2600; // ms without a signal before the indicator fades
let lastTypingSent = 0;
const typingTimers = new Map(); // sender name -> timeout id

function maybeSendTyping() {
  const now = Date.now();
  if (now - lastTypingSent < 1500) return; // throttle keystroke signals
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (!composerInput || !composerInput.value.trim()) return;
  lastTypingSent = now;
  try {
    ws.send(TYPING_FRAME);
  } catch (_) {
    /* connection dropped mid-typing */
  }
}

function showTyping(name) {
  clearTimeout(typingTimers.get(name));
  typingTimers.set(
    name,
    setTimeout(() => {
      typingTimers.delete(name);
      renderTyping();
    }, TYPING_TTL)
  );
  renderTyping();
}

function hideTyping(name) {
  clearTimeout(typingTimers.get(name));
  typingTimers.delete(name);
  renderTyping();
}

function clearAllTyping() {
  typingTimers.forEach((timer) => clearTimeout(timer));
  typingTimers.clear();
  renderTyping();
}

function renderTyping() {
  const indicator = document.getElementById("typing-indicator");
  const text = document.getElementById("typing-text");
  if (!indicator || !text) return;
  const names = Array.from(typingTimers.keys());
  if (names.length === 0) {
    indicator.classList.add("hidden");
    return;
  }
  text.textContent =
    names.length === 1
      ? `${names[0]} is typing…`
      : `${names.length} people are typing…`;
  indicator.classList.remove("hidden");
}

function parseMessage(raw) {
  const ts = new Date();

  // "{name} says: {text}" — the server's message format
  const says = raw.match(/^(.+?) says: ([\s\S]*)$/);
  if (says) {
    // reserved control payload (typing signal) — never rendered as chat
    if (says[2].charCodeAt(0) === 1) {
      return { kind: "control", sender: says[1], payload: says[2] };
    }
    return { kind: "message", sender: says[1], text: says[2], ts };
  }

  // "{name} has joined/left the chat."
  if (/^(.+) has (joined|left) the chat\.?$/.test(raw)) {
    return { kind: "system", text: raw, ts };
  }

  // Unknown format — show it as-is rather than dropping it
  return { kind: "message", sender: null, text: raw, ts };
}

function formatTime(date) {
  // fixed 24-hour format so timestamps read identically on every device
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function systemKind(text) {
  if (/ has joined /.test(text) || /back online/.test(text)) return "sys-join";
  if (/ has left /.test(text) || /reconnect/i.test(text)) return "sys-leave";
  return "";
}

// Append a centered system pill (join/leave/reconnect), deduplicated
// against the previous one and never mixed into a message run.
function appendSystemLine(text, kind) {
  if (text === lastSystemText) return; // exact repeat — stay quiet
  const list = document.getElementById("messages");
  const stick = nearBottom(list);

  if (runRow) {
    runRow.classList.add("last-of-run");
    runRow = null;
  }

  const line = document.createElement("li");
  line.className = "system-msg" + (kind ? " " + kind : " " + systemKind(text));
  line.textContent = text;
  list.appendChild(line);

  lastSender = null;
  lastSystemText = text;

  if (stick) scrollToBottom(list, true);
  else showJump();
}

function addMessage(raw) {
  const list = document.getElementById("messages");
  const msg = parseMessage(raw);

  if (msg.kind === "control") {
    if (msg.payload === TYPING_FRAME && msg.sender && msg.sender !== currentUser) {
      showTyping(msg.sender);
    }
    return; // control frames never render, scroll, or group
  }

  if (msg.kind === "system") {
    // our own rejoin after a reconnect: swap the server's line for an
    // accurate local one (only within a short window after reconnecting)
    if (
      suppressOwnJoin &&
      currentUser &&
      msg.text === `${currentUser} has joined the chat.` &&
      Date.now() - suppressOwnJoinAt < 5000
    ) {
      suppressOwnJoin = false;
      appendSystemLine("You're back online.", "sys-join");
      return;
    }
    suppressOwnJoin = false;

    const leaver = msg.text.match(/^(.+) has left the chat\.?$/);
    if (leaver) hideTyping(leaver[1]);

    appendSystemLine(msg.text, systemKind(msg.text));
    return;
  }

  // a real message exists — retire the empty state
  const empty = document.getElementById("empty-state");
  if (empty) empty.classList.add("hidden");

  const stick = nearBottom(list);
  const own = msg.sender !== null && msg.sender === currentUser;
  const grouped = msg.sender !== null && msg.sender === lastSender;

  // the previous run ends here — flatten its tail corner
  if (runRow && !grouped) {
    runRow.classList.add("last-of-run");
    runRow = null;
  }

  // whoever just spoke isn't typing anymore
  if (msg.sender) hideTyping(msg.sender);

  const row = document.createElement("li");
  row.className =
    "message-row " + (own ? "own" : "other") + (grouped ? " grouped" : "");

  // avatar column beside incoming runs (blank spacer keeps grouping aligned)
  if (!own) {
    const avatar = document.createElement("span");
    avatar.className = "avatar avatar-run" + (grouped ? " blank" : "");
    const sender = msg.sender || "?";
    avatar.textContent = sender.charAt(0).toUpperCase();
    avatar.style.background = avatarColor(sender);
    avatar.setAttribute("aria-hidden", "true");
    row.appendChild(avatar);
  }

  const col = document.createElement("div");
  col.className = "msg-col";

  // Name above the first message of another person's run (like Messenger)
  if (!own && !grouped && msg.sender) {
    const name = document.createElement("div");
    name.className = "sender-name";
    name.textContent = msg.sender;
    col.appendChild(name);
  }

  const bubble = document.createElement("div");
  bubble.className = "message";
  bubble.textContent = msg.text; // plain text — safe against HTML injection
  col.appendChild(bubble);

  const time = document.createElement("div");
  time.className = "message-time";
  time.textContent = formatTime(msg.ts);
  col.appendChild(time);

  row.appendChild(col);
  list.appendChild(row);

  lastSender = msg.sender;
  runRow = row;

  // stick to the bottom only if the user was already there
  if (stick) scrollToBottom(list, true);
  else showJump();
}

function sendMessage(event) {
  if (event) event.preventDefault();
  const input = document.getElementById("message-input");
  const message = input.value.trim();

  if (!message) return;

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showToast("Not connected — your message wasn't sent.");
    return;
  }

  ws.send(message);
  input.value = "";
  autoGrow(input);
  updateSendButton();

  // sending means you want to see the conversation move on
  const list = document.getElementById("messages");
  scrollToBottom(list, true);
  hideJump();

  // little pop on the send button — restrained success feedback
  const btn = document.getElementById("btn-send");
  btn.classList.remove("pop");
  void btn.offsetWidth; // restart the animation
  btn.classList.add("pop");
}

/* ---------------- playful helpers ---------------- */

// Deterministic warm hue per name, so every person keeps a stable color.
// Hue is pinned to the peach/coral family (8–43°) to match the palette.
function avatarColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const hue = 8 + (hash % 36);
  const light = 56 + (hash % 9);
  return `hsl(${hue}, 62%, ${light}%)`;
}

function updateMeAvatar() {
  const el = document.getElementById("me-avatar");
  if (!el || !currentUser) return;
  el.textContent = currentUser.charAt(0).toUpperCase();
  el.style.background = avatarColor(currentUser);
}

let toastTimer = null;
function showToast(text) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

// --- Event wiring (no inline handlers — allowed by the strict CSP) ---
document.getElementById("login-form").addEventListener("submit", login);
document.getElementById("register-form").addEventListener("submit", register);
document.getElementById("btn-logout").addEventListener("click", logout);
document.getElementById("composer-form").addEventListener("submit", sendMessage);

/* ---------------- composer: auto-grow, Enter to send, send button ---------------- */

const composerInput = document.getElementById("message-input");
const sendButton = document.getElementById("btn-send");

function autoGrow(el) {
  el.style.height = "auto";
  // scrollHeight excludes the border, but height is border-box — add it back,
  // otherwise the field overflows by the border width and shows a scrollbar.
  const border = el.offsetHeight - el.clientHeight;
  el.style.height = Math.min(el.scrollHeight + border, 132) + "px";
}

function updateSendButton() {
  sendButton.disabled = composerInput.value.trim().length === 0;
}

composerInput.addEventListener("input", () => {
  autoGrow(composerInput);
  updateSendButton();
  maybeSendTyping();
});

composerInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

updateSendButton();

/* ---------------- smart auto-scroll ----------------
   New messages keep the view pinned only when the user is already at the
   bottom. Scrolling up to read history means new messages wait for you —
   a pill offers a one-tap jump back. */

const messagesList = document.getElementById("messages");

messagesList.addEventListener("scroll", () => {
  if (nearBottom(messagesList)) hideJump();
});

document.getElementById("btn-jump").addEventListener("click", () => {
  scrollToBottom(messagesList, true);
  hideJump();
});

/* ---------------- emoji picker (inserts real text into the composer) ---------------- */

const EMOJIS = [
  "😀","😂","🥹","😍","🤔","😎","🥳","😅",
  "😭","🙌","👏","👍","🙏","💪","🔥","✨",
  "🎉","💜","💙","💚","🧡","❤️","⭐","🌈",
  "☀️","🌙","☕","🍕","🎮","🚀","💬","👀",
  "✅","💯","😇","🤝","📌","🌸",
];

const emojiPicker = document.getElementById("emoji-picker");
const emojiButton = document.getElementById("btn-emoji");

EMOJIS.forEach((glyph) => {
  const option = document.createElement("button");
  option.type = "button";
  option.textContent = glyph;
  option.setAttribute("role", "menuitem");
  option.setAttribute("aria-label", `Insert ${glyph}`);
  option.addEventListener("click", () => {
    const start = composerInput.selectionStart ?? composerInput.value.length;
    const end = composerInput.selectionEnd ?? start;
    composerInput.value =
      composerInput.value.slice(0, start) + glyph + composerInput.value.slice(end);
    composerInput.focus();
    composerInput.selectionStart = composerInput.selectionEnd = start + glyph.length;
    autoGrow(composerInput);
    updateSendButton();
    closeEmojiPicker();
  });
  emojiPicker.appendChild(option);
});

function closeEmojiPicker() {
  emojiPicker.classList.add("hidden");
  emojiButton.setAttribute("aria-expanded", "false");
}

emojiButton.addEventListener("click", (event) => {
  event.stopPropagation();
  const opening = emojiPicker.classList.contains("hidden");
  emojiPicker.classList.toggle("hidden", !opening);
  emojiButton.setAttribute("aria-expanded", String(opening));
});

// click-away closes the picker
document.addEventListener("click", (event) => {
  if (!emojiPicker.classList.contains("hidden") &&
      !emojiPicker.contains(event.target) &&
      event.target !== emojiButton) {
    closeEmojiPicker();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeEmojiPicker();
});

// Password show / hide toggles (eye icon inside the input field)
const EYE_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" ' +
  'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/>' +
  '<circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" ' +
  'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M10.73 5.08a10.74 10.74 0 0 1 11.21 6.57 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.45 2.49"/>' +
  '<path d="M14.08 14.16a3 3 0 0 1-4.24-4.24"/>' +
  '<path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14"/>' +
  '<path d="m2 2 20 20"/></svg>';

document.querySelectorAll(".pw-toggle").forEach((button) => {
  button.innerHTML = EYE_ICON;
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.pw);
    const revealing = input.type === "password";
    input.type = revealing ? "text" : "password";
    button.innerHTML = revealing ? EYE_OFF_ICON : EYE_ICON;
    button.setAttribute(
      "aria-label",
      revealing ? "Hide password" : "Show password"
    );
    input.focus();
  });
});
