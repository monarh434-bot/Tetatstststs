const searchInput = document.getElementById("searchInput");
const searchResults = document.getElementById("searchResults");
const chatList = document.getElementById("chatList");
const toast = document.getElementById("toast");
const helloText = document.getElementById("helloText");
const myProfile = getLocalUserProfile();

if (myProfile?.username) {
  helloText.textContent = "Привет, " + myProfile.username;
}

let myUserId = null;

function showToast(text) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function createAvatarMarkup(name, avatarUrl) {
  if (avatarUrl) {
    return `<div class="avatar"><img src="${avatarUrl}" alt="${name}"></div>`;
  }
  return `<div class="avatar gold">${(name || "?").slice(0, 1).toUpperCase()}</div>`;
}

function getStatusText(presence) {
  if (!presence) return "Не в сети";
  if (presence.typing_chat_id) return "Печатает…";
  if (presence.is_online) return "В сети";
  return "Не в сети";
}

function getStatusClass(presence) {
  if (!presence) return "";
  if (presence.typing_chat_id) return "typing";
  if (presence.is_online) return "online";
  return "";
}

function getDiamondsHtml(message) {
  if (!message || message.sender_id !== myUserId) return "";
  const isRead = !!message.read_at;
  return isRead
    ? `<span class="list-diamonds"><span>💎</span><span>💎</span></span>`
    : `<span class="list-diamonds"><span>💎</span><span class="dim">💎</span></span>`;
}

function createChatCard({ name, subtitle, time, avatarUrl, presence, lastMessage, onClick }) {
  const btn = document.createElement("button");
  btn.className = "chat-item";
  btn.innerHTML = `
    ${createAvatarMarkup(name, avatarUrl)}
    <div class="chat-info">
      <div class="chat-top">
        <h3>${name}</h3>
        <span>${time || ""}</span>
      </div>
      <div class="chat-status ${getStatusClass(presence)}">${getStatusText(presence)}</div>
      <div class="chat-bottom">
        <p>${subtitle || ""}</p>
        ${getDiamondsHtml(lastMessage)}
      </div>
    </div>
  `;
  btn.addEventListener("click", onClick);
  return btn;
}

function createSearchCard({ name, subtitle, avatarUrl, onClick }) {
  const btn = document.createElement("button");
  btn.className = "chat-item";
  btn.innerHTML = `
    ${createAvatarMarkup(name, avatarUrl)}
    <div class="chat-info">
      <div class="chat-top">
        <h3>${name}</h3>
        <span></span>
      </div>
      <div class="chat-status"> </div>
      <div class="chat-bottom">
        <p>${subtitle || ""}</p>
      </div>
    </div>
  `;
  btn.addEventListener("click", onClick);
  return btn;
}

function cacheChats(items) {
  sessionStorage.setItem("diamond_ledger_chats_cache", JSON.stringify(items));
}

function renderCachedChats() {
  const raw = sessionStorage.getItem("diamond_ledger_chats_cache");
  if (!raw) return false;

  try {
    const items = JSON.parse(raw);
    if (!Array.isArray(items) || !items.length) return false;

    chatList.innerHTML = "";
    items.forEach((item) => {
      const card = createChatCard({
        ...item,
        onClick: () => openDialog(item.chatId, item.partnerId, item.name, item.avatarUrl || "")
      });
      chatList.appendChild(card);
    });
    return true;
  } catch {
    return false;
  }
}

async function ensureDirectChat(otherUserId) {
  const pairKey = [myUserId, otherUserId].sort().join("_");

  const { data: existing, error: existingError } = await window.db
    .from("direct_chats")
    .select("*")
    .eq("pair_key", pairKey)
    .maybeSingle();

  if (existingError) throw existingError;
  if (existing) return existing;

  const { data: created, error: createError } = await window.db
    .from("direct_chats")
    .insert({
      pair_key: pairKey,
      created_by: myUserId,
      last_message: null
    })
    .select("*")
    .single();

  if (createError) throw createError;

  const members = [
    { chat_id: created.id, user_id: myUserId },
    { chat_id: created.id, user_id: otherUserId }
  ];

  const { error: membersError } = await window.db.from("chat_members").insert(members);
  if (membersError) throw membersError;

  return created;
}

async function searchUsers() {
  const value = searchInput.value.trim();
  if (!value || !myUserId) {
    searchResults.classList.add("hidden");
    searchResults.innerHTML = "";
    return;
  }

  const { data, error } = await window.db
    .from("profiles")
    .select("id, username, avatar_url")
    .ilike("username", `%${value}%`)
    .neq("id", myUserId)
    .limit(20);

  if (error) {
    showToast("Ошибка поиска");
    return;
  }

  searchResults.innerHTML = "";
  searchResults.classList.remove("hidden");

  if (!data || !data.length) {
    searchResults.innerHTML = `<div class="empty-state">Пользователь не найден</div>`;
    return;
  }

  data.forEach((user) => {
    const item = createSearchCard({
      name: user.username,
      subtitle: "Нажми, чтобы начать диалог",
      avatarUrl: user.avatar_url,
      onClick: async () => {
        try {
          const chat = await ensureDirectChat(user.id);
          openDialog(chat.id, user.id, user.username, user.avatar_url || "");
        } catch (err) {
          console.error(err);
          showToast(err.message || "Не удалось открыть чат");
        }
      }
    });
    searchResults.appendChild(item);
  });
}

async function updateOwnPresence() {
  if (!myUserId) return;
  await window.db
    .from("user_presence")
    .upsert({
      user_id: myUserId,
      is_online: true,
      last_seen: new Date().toISOString(),
      current_chat_id: null,
      typing_chat_id: null
    }, { onConflict: "user_id" });
}

async function fetchLastMessage(chatId) {
  const { data } = await window.db
    .from("messages")
    .select("id, sender_id, content, photo_url, audio_note, created_at, read_at")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] || null;
}

async function fetchPresence(userId) {
  const { data } = await window.db
    .from("user_presence")
    .select("is_online, typing_chat_id")
    .eq("user_id", userId)
    .maybeSingle();
  return data || null;
}

async function loadChats(silent = false) {
  if (!myUserId) return;

  if (!silent && !renderCachedChats()) {
    chatList.innerHTML = `<div class="empty-state">Загрузка чатов...</div>`;
  }

  const { data: memberships, error } = await window.db
    .from("chat_members")
    .select("chat_id")
    .eq("user_id", myUserId);

  if (error) {
    if (!chatList.children.length) {
      chatList.innerHTML = `<div class="empty-state">Ошибка загрузки чатов</div>`;
    }
    return;
  }

  if (!memberships.length) {
    chatList.innerHTML = `<div class="empty-state">Чатов пока нет. Найди пользователя через поиск сверху.</div>`;
    sessionStorage.removeItem("diamond_ledger_chats_cache");
    return;
  }

  const chatIds = memberships.map((item) => item.chat_id);

  const { data: chats, error: chatsError } = await window.db
    .from("direct_chats")
    .select("id, updated_at, last_message")
    .in("id", chatIds)
    .order("updated_at", { ascending: false });

  if (chatsError) {
    return;
  }

  chatList.innerHTML = "";
  const cacheItems = [];

  for (const chat of chats) {
    const { data: members } = await window.db
      .from("chat_members")
      .select("user_id")
      .eq("chat_id", chat.id);

    const partnerId = members?.find((m) => m.user_id !== myUserId)?.user_id;
    if (!partnerId) continue;

    const { data: profile } = await window.db
      .from("profiles")
      .select("id, username, avatar_url")
      .eq("id", partnerId)
      .maybeSingle();

    const presence = await fetchPresence(partnerId);
    const lastMessage = await fetchLastMessage(chat.id);
    const subtitle = presence?.typing_chat_id === chat.id
      ? "Печатает…"
      : (chat.last_message || "Начать общение");

    const item = {
      chatId: chat.id,
      partnerId,
      name: profile?.username || "Пользователь",
      subtitle,
      time: formatTime(chat.updated_at),
      avatarUrl: profile?.avatar_url || "",
      presence,
      lastMessage
    };

    const card = createChatCard({
      ...item,
      onClick: () => openDialog(chat.id, partnerId, profile?.username || "Пользователь", profile?.avatar_url || "")
    });
    chatList.appendChild(card);
    cacheItems.append(item);
  }

  cacheChats(cacheItems);

  if (!chatList.children.length) {
    chatList.innerHTML = `<div class="empty-state">Чатов пока нет. Найди пользователя через поиск сверху.</div>`;
  }
}

searchInput.addEventListener("input", () => {
  clearTimeout(searchUsers.timer);
  searchUsers.timer = setTimeout(searchUsers, 250);
});

document.getElementById("createChatBtn").addEventListener("click", () => {
  searchInput.focus();
  showToast("Введи имя пользователя в поиск.");
});

document.getElementById("profileTab").addEventListener("click", () => {
  goToPage("./profile.html");
});

document.getElementById("messagesTab").addEventListener("click", () => {
  showToast("Раздел сообщений открыт.");
});

document.getElementById("newsTab").addEventListener("click", () => {
  showToast("Ленту новостей сделаем следующим экраном.");
});

async function startPage() {
  myUserId = await requireAuth();
  if (!myUserId) return;

  renderCachedChats();
  await updateOwnPresence();
  await loadChats(true);

  window.db
    .channel("chats-updates")
    .on("postgres_changes", { event: "*", schema: "public", table: "direct_chats" }, () => loadChats(true))
    .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => loadChats(true))
    .on("postgres_changes", { event: "*", schema: "public", table: "user_presence" }, () => loadChats(true))
    .subscribe();

  document.addEventListener("visibilitychange", async () => {
    await window.db.from("user_presence").upsert({
      user_id: myUserId,
      is_online: !document.hidden,
      last_seen: new Date().toISOString(),
      current_chat_id: null,
      typing_chat_id: null
    }, { onConflict: "user_id" });
  });

  window.addEventListener("focus", async () => {
    await updateOwnPresence();
    await loadChats(true);
  });
}

startPage();
