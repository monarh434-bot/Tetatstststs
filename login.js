const loginForm = document.getElementById("loginForm");
const loginBtn = document.getElementById("loginBtn");
const statusText = document.getElementById("statusText");
const goRegisterBtn = document.getElementById("goRegisterBtn");

function showStatus(message, isError = false) {
  statusText.textContent = message;
  statusText.style.color = isError ? "#ff7b7b" : "#a8b0c0";
}

goRegisterBtn.addEventListener("click", () => {
  goToPage("./index.html");
});

async function checkExistingSession() {
  if (!window.db) return;
  const { data } = await window.db.auth.getSession();
  if (data?.session?.user) {
    goToPage("./chats.html");
  }
}

async function loadMyProfile(userId) {
  const { data, error } = await window.db
    .from("profiles")
    .select("id, username, email, avatar_url, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (!error && data) {
    window.setLocalUserProfile(data);
  }
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value.trim();

  if (!window.db) {
    showStatus("Supabase не загрузился. Обнови страницу.", true);
    return;
  }

  if (!email || !password) {
    showStatus("Введи email и пароль", true);
    return;
  }

  loginBtn.disabled = true;
  showStatus("Выполняем вход...");

  try {
    const { data, error } = await window.db.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;
    if (!data?.user) throw new Error("Не удалось выполнить вход");

    window.setMyUserId(data.user.id);
    await loadMyProfile(data.user.id);

    showStatus("Вход выполнен");
    setTimeout(() => {
      goToPage("./chats.html");
    }, 300);
  } catch (error) {
    console.error(error);
    showStatus(error?.message || "Ошибка входа", true);
  } finally {
    loginBtn.disabled = false;
  }
});

checkExistingSession();
