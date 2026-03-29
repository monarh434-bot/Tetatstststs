const params = new URLSearchParams(window.location.search);
const chatId = params.get("chat");
const partnerId = params.get("user");
const partnerName = params.get("name") || "Пользователь";
const partnerAvatar = params.get("avatar") || "";

const messagesArea = document.getElementById("messagesArea");
const dialogUserName = document.getElementById("dialogUserName");
const dialogUserSubtitle = document.getElementById("dialogUserSubtitle");
const topAvatar = document.getElementById("topAvatar");
const messageInput = document.getElementById("messageInput");
const composerForm = document.getElementById("composerForm");
const photoInput = document.getElementById("photoInput");
const voiceBtn = document.getElementById("voiceBtn");
const sendBtn = document.getElementById("sendBtn");
const toast = document.getElementById("toast");
const backBtn = document.getElementById("backBtn");
const attachBtn = document.getElementById("attachBtn");
const uploadProgressWrap = document.getElementById("uploadProgressWrap");
const uploadProgressBar = document.getElementById("uploadProgressBar");
const uploadProgressText = document.getElementById("uploadProgressText");

let myUserId = null;
let isSending = false;
let isUploadingPhoto = false;
let typingTimer = null;
const renderedMessageIds = new Set();

dialogUserName.textContent = partnerName;
topAvatar.innerHTML = partnerAvatar
  ? `<img src="${partnerAvatar}" alt="${partnerName}">`
  : partnerName.slice(0, 1).toUpperCase();

function showToast(text) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 1800);
}

function formatTime(value) {
  const date = new Date(value);
  return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function scrollToBottom(smooth = false) {
  messagesArea.scrollTo({
    top: messagesArea.scrollHeight,
    behavior: smooth ? "smooth" : "auto"
  });
}

function getDiamondsHtml(message) {
  if (message.sender_id !== myUserId) return "";
  const isRead = !!message.read_at;
  return isRead
    ? `<span class="status-diamonds" title="Прочитано"><span>💎</span><span>💎</span></span>`
    : `<span class="status-diamonds" title="Доставлено"><span>💎</span><span class="dim">💎</span></span>`;
}

function setSendingState(state) {
  isSending = state;
  sendBtn.disabled = state;
  voiceBtn.disabled = state;
  messageInput.readOnly = state;
  if (state) attachBtn.classList.add("disabled");
  else attachBtn.classList.remove("disabled");
}

function showUploadProgress(show) {
  uploadProgressWrap.classList.toggle("show", show);
  if (!show) {
    uploadProgressBar.style.width = "0%";
    uploadProgressText.textContent = "Загрузка фото...";
  }
}

function startFakeProgress() {
  let value = 0;
  uploadProgressBar.style.width = "0%";
  uploadProgressText.textContent = "Загрузка фото... Не выходите со страницы";
  showUploadProgress(true);

  const timer = setInterval(() => {
    if (value < 88) {
      value += Math.random() * 12;
      uploadProgressBar.style.width = Math.min(value, 88) + "%";
    }
  }, 180);

  return {
    finish() {
      clearInterval(timer);
      uploadProgressBar.style.width = "100%";
      uploadProgressText.textContent = "Загрузка завершена";
      setTimeout(() => showUploadProgress(false), 500);
    },
    fail() {
      clearInterval(timer);
      showUploadProgress(false);
    }
  };
}

window.addEventListener("beforeunload", (e) => {
  if (!isUploadingPhoto) return;
  e.preventDefault();
  e.returnValue = "";
});

function updatePartnerSubtitle(state) {
  dialogUserSubtitle.className = "user-subtitle";
  dialogUserSubtitle.textContent = state || "";
  if (state === "В сети") dialogUserSubtitle.classList.add("online");
  if (state === "Печатает…") dialogUserSubtitle.classList.add("typing");
}

function renderMessage(message, smooth = false) {
  if (renderedMessageIds.has(message.id)) return;

  const row = document.createElement("div");
  const mine = message.sender_id === myUserId;
  row.className = "message-row " + (mine ? "mine" : "other");
  row.dataset.messageId = message.id;

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";

  let html = "";
  if (message.content) html += `<div>${message.content}</div>`;
  if (message.photo_url) html += `<img class="message-photo" src="${message.photo_url}" alt="photo">`;
  if (message.audio_note) html += `<div>🎙️ Голосовое сообщение</div>`;
  html += `<div class="message-meta"><span class="message-time">${formatTime(message.created_at)}</span>${getDiamondsHtml(message)}</div>`;

  bubble.innerHTML = html;
  row.appendChild(bubble);
  messagesArea.appendChild(row);
  renderedMessageIds.add(message.id);
  scrollToBottom(smooth);
}

function updateMessageStatus(message) {
  const row = messagesArea.querySelector(`[data-message-id="${message.id}"]`);
  if (!row) return;
  const meta = row.querySelector(".message-meta");
  if (!meta) return;
  const oldStatus = meta.querySelector(".status-diamonds");
  if (oldStatus) oldStatus.remove();
  meta.insertAdjacentHTML("beforeend", getDiamondsHtml(message));
}

async function updatePresence(values) {
  if (!myUserId) return;
  await window.db
    .from("user_presence")
    .upsert({
      user_id: myUserId,
      is_online: true,
      last_seen: new Date().toISOString(),
      current_chat_id: chatId,
      typing_chat_id: values?.typing ? chatId : null
    }, { onConflict: "user_id" });
}

async function setTyping(isTyping) {
  await updatePresence({ typing: isTyping });
}

async function loadPartnerPresence() {
  const { data } = await window.db
    .from("user_presence")
    .select("is_online, typing_chat_id, current_chat_id, last_seen")
    .eq("user_id", partnerId)
    .maybeSingle();

  if (!data) {
    updatePartnerSubtitle("Не в сети");
    return;
  }

  if (data.typing_chat_id === chatId) {
    updatePartnerSubtitle("Печатает…");
    return;
  }

  if (data.is_online) {
    updatePartnerSubtitle("В сети");
    return;
  }

  updatePartnerSubtitle("Не в сети");
}

async function markMessagesRead() {
  if (!myUserId) return;

  const { data } = await window.db
    .from("messages")
    .select("id, sender_id, read_at")
    .eq("chat_id", chatId)
    .neq("sender_id", myUserId)
    .is("read_at", null);

  if (!data || !data.length) return;

  const ids = data.map((m) => m.id);

  const { error } = await window.db
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .in("id", ids);

  if (!error) {
    await updatePresence({ typing: false });
  }
}

async function loadMessages() {
  const { data, error } = await window.db
    .from("messages")
    .select("*")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: true });

  if (error) {
    messagesArea.innerHTML = `<div class="message-row other"><div class="message-bubble">Ошибка загрузки сообщений</div></div>`;
    return;
  }

  messagesArea.innerHTML = "";
  renderedMessageIds.clear();

  if (!data.length) {
    messagesArea.innerHTML = `<div class="message-row other"><div class="message-bubble">Начни общение первым</div></div>`;
    await loadPartnerPresence();
    return;
  }

  data.forEach((message) => renderMessage(message, false));
  scrollToBottom(false);
  await markMessagesRead();
  await loadPartnerPresence();
}

async function uploadSelectedPhoto(file) {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const filePath = `${chatId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  const { error: uploadError } = await window.db.storage
    .from("chat-media")
    .upload(filePath, file, { upsert: false });

  if (uploadError) throw uploadError;

  const { data } = window.db.storage.from("chat-media").getPublicUrl(filePath);
  return data.publicUrl;
}

async function touchChat(lastMessage) {
  await window.db
    .from("direct_chats")
    .update({ last_message: lastMessage, updated_at: new Date().toISOString() })
    .eq("id", chatId);
}

composerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (isSending) return;

  const text = messageInput.value.trim();
  const file = photoInput.files?.[0];

  if (!text && !file) return;
  if (!myUserId) return;

  setSendingState(true);

  try {
    let photoUrl = "";
    let progress = null;

    if (file) {
      isUploadingPhoto = true;
      progress = startFakeProgress();
      photoUrl = await uploadSelectedPhoto(file);
      progress.finish();
      isUploadingPhoto = false;
    }

    const payload = {
      chat_id: chatId,
      sender_id: myUserId,
      receiver_id: partnerId,
      content: text || null,
      photo_url: photoUrl || null,
      audio_note: false,
      read_at: null
    };

    const { data, error } = await window.db.from("messages").insert(payload).select("*").single();
    if (error) throw error;

    await touchChat(text || (photoUrl ? "📎 Фото" : "Сообщение"));
    await setTyping(false);

    const emptyHint = messagesArea.querySelector(".message-bubble");
    if (emptyHint && emptyHint.textContent.includes("Начни общение первым")) {
      messagesArea.innerHTML = "";
    }

    renderMessage(data, true);

    messageInput.value = "";
    photoInput.value = "";
    sendBtn.style.display = "none";
    voiceBtn.style.display = "flex";
  } catch (err) {
    console.error(err);
    isUploadingPhoto = false;
    showUploadProgress(false);
    showToast(err.message || "Не удалось отправить сообщение");
  } finally {
    setSendingState(false);
  }
});

photoInput.addEventListener("change", () => {
  const file = photoInput.files?.[0];
  const hasText = messageInput.value.trim().length > 0 || file;
  sendBtn.style.display = hasText ? "flex" : "none";
  voiceBtn.style.display = hasText ? "none" : "flex";
  if (file) showToast("Фото выбрано. Не выходите со страницы во время загрузки.");
});

voiceBtn.addEventListener("click", async () => {
  if (!myUserId || isSending) return;

  setSendingState(true);
  try {
    const { data, error } = await window.db.from("messages").insert({
      chat_id: chatId,
      sender_id: myUserId,
      receiver_id: partnerId,
      content: null,
      photo_url: null,
      audio_note: true,
      read_at: null
    }).select("*").single();

    if (error) throw error;
    await touchChat("🎙️ Голосовое сообщение");
    await setTyping(false);

    const emptyHint = messagesArea.querySelector(".message-bubble");
    if (emptyHint && emptyHint.textContent.includes("Начни общение первым")) {
      messagesArea.innerHTML = "";
    }

    renderMessage(data, true);
    showToast("Голосовое добавлено как заглушка.");
  } catch (err) {
    console.error(err);
    showToast(err.message || "Ошибка голосового");
  } finally {
    setSendingState(false);
  }
});

messageInput.addEventListener("input", async () => {
  const hasText = messageInput.value.trim().length > 0 || photoInput.files?.length > 0;
  sendBtn.style.display = hasText ? "flex" : "none";
  voiceBtn.style.display = hasText ? "none" : "flex";

  clearTimeout(typingTimer);
  await setTyping(messageInput.value.trim().length > 0);

  typingTimer = setTimeout(async () => {
    await setTyping(false);
  }, 1200);
});

backBtn.addEventListener("click", () => {
  if (isUploadingPhoto) {
    showToast("Дождитесь окончания загрузки фото");
    return;
  }
  goToPage("./chats.html");
});

async function startDialog() {
  myUserId = await requireAuth();
  if (!myUserId) return;

  await updatePresence({ typing: false });
  await loadMessages();

  window.db
    .channel("messages-" + chatId)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: `chat_id=eq.${chatId}` },
      async (payload) => {
        const message = payload.new;
        if (!message) return;
        const emptyHint = messagesArea.querySelector(".message-bubble");
        if (emptyHint && emptyHint.textContent.includes("Начни общение первым")) {
          messagesArea.innerHTML = "";
        }
        renderMessage(message, true);
        await markMessagesRead();
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages", filter: `chat_id=eq.${chatId}` },
      (payload) => {
        const message = payload.new;
        if (!message) return;
        updateMessageStatus(message);
      }
    )
    .subscribe();

  window.db
    .channel("presence-" + partnerId)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "user_presence", filter: `user_id=eq.${partnerId}` },
      loadPartnerPresence
    )
    .subscribe();

  document.addEventListener("visibilitychange", async () => {
    if (!document.hidden) {
      await updatePresence({ typing: false });
      await markMessagesRead();
      await loadPartnerPresence();
    }
  });

  window.addEventListener("focus", async () => {
    await updatePresence({ typing: false });
    await markMessagesRead();
    await loadPartnerPresence();
  });

  window.addEventListener("beforeunload", async () => {
    try {
      await window.db.from("user_presence").upsert({
        user_id: myUserId,
        is_online: false,
        last_seen: new Date().toISOString(),
        current_chat_id: null,
        typing_chat_id: null
      }, { onConflict: "user_id" });
    } catch (e) {}
  });
}

startDialog();
