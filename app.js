const registerForm = document.getElementById("registerForm");
const statusText = document.getElementById("statusText");
const registerBtn = document.getElementById("registerBtn");
const goLoginBtn = document.getElementById("goLoginBtn");

function showStatus(message, isError = false) {
  statusText.textContent = message;
  statusText.style.color = isError ? "#ff7b7b" : "#a8b0c0";
}

goLoginBtn?.addEventListener("click", () => {
  goToPage("./login.html");
});

async function checkExistingSession() {
  if (!window.db) return;
  const { data } = await window.db.auth.getSession();
  if (data?.session?.user) {
    goToPage("./chats.html");
  }
}

registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const username = document.getElementById("username").value.trim();
  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value.trim();
  const repeatPassword = document.getElementById("repeatPassword").value.trim();

  if (!window.db) {
    showStatus("Supabase не загрузился. Обнови страницу.", true);
    return;
  }

  if (!username || !email || !password || !repeatPassword) {
    showStatus("Заполни все поля", true);
    return;
  }

  if (password.length < 6) {
    showStatus("Пароль должен быть не меньше 6 символов", true);
    return;
  }

  if (password !== repeatPassword) {
    showStatus("Пароли не совпадают", true);
    return;
  }

  registerBtn.disabled = true;
  showStatus("Создаём аккаунт...");

  try {
    const { data: signUpData, error: signUpError } = await window.db.auth.signUp({
      email,
      password
    });

    if (signUpError) throw signUpError;

    const user = signUpData?.user;
    if (!user) throw new Error("Пользователь не создан.");

    const { data: signInData, error: signInError } = await window.db.auth.signInWithPassword({
      email,
      password
    });

    if (signInError) {
      throw new Error("Аккаунт создан, но вход не выполнен. Выключи Confirm email в Supabase.");
    }

    const realUser = signInData?.user || user;

    const profile = {
      id: realUser.id,
      username,
      email,
      avatar_url: "logo.png"
    };

    const { error: profileError } = await window.db
      .from("profiles")
      .upsert(profile, { onConflict: "id" });

    if (profileError) throw profileError;

    window.setMyUserId(realUser.id);
    window.setLocalUserProfile(profile);

    showStatus("Готово. Переходим в чаты...");
    setTimeout(() => {
      goToPage("./chats.html");
    }, 400);
  } catch (error) {
    console.error(error);
    showStatus(error?.message || "Ошибка регистрации", true);
  } finally {
    registerBtn.disabled = false;
  }
});

checkExistingSession();
