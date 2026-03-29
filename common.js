(function () {
  function blockZoomGestures() {
    let lastTouchEnd = 0;

    document.addEventListener(
      "touchend",
      function (event) {
        const now = Date.now();
        if (now - lastTouchEnd <= 300) event.preventDefault();
        lastTouchEnd = now;
      },
      { passive: false }
    );

    document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
    document.addEventListener("gesturechange", function (e) { e.preventDefault(); });
    document.addEventListener("gestureend", function (e) { e.preventDefault(); });
  }

  function initSupabaseClient() {
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      console.error("Supabase library is not loaded");
      return null;
    }

    if (!window.SUPABASE_CONFIG?.url || !window.SUPABASE_CONFIG?.publishableKey) {
      console.error("Supabase config is missing");
      return null;
    }

    return window.supabase.createClient(
      window.SUPABASE_CONFIG.url,
      window.SUPABASE_CONFIG.publishableKey
    );
  }

  window.db = initSupabaseClient();

  window.setLocalUserProfile = function (profile) {
    localStorage.setItem("diamond_ledger_profile", JSON.stringify(profile));
  };

  window.getLocalUserProfile = function () {
    const raw = localStorage.getItem("diamond_ledger_profile");
    return raw ? JSON.parse(raw) : null;
  };

  window.getMyUserId = function () {
    return localStorage.getItem("diamond_ledger_user_id");
  };

  window.setMyUserId = function (id) {
    localStorage.setItem("diamond_ledger_user_id", id);
  };

  window.clearLocalAuth = function () {
    localStorage.removeItem("diamond_ledger_user_id");
    localStorage.removeItem("diamond_ledger_profile");
  };

  window.animatePageIn = function () {
    document.body.classList.add("page-ready");
    requestAnimationFrame(() => {
      document.body.classList.add("page-visible");
    });
  };

  window.goToPage = function (url) {
    document.body.classList.remove("page-visible");
    setTimeout(() => {
      window.location.href = url;
    }, 180);
  };

  window.openDialog = function (chatId, partnerId, partnerName, partnerAvatar) {
    const url = new URL("./dialog.html", window.location.href);
    url.searchParams.set("chat", chatId);
    url.searchParams.set("user", partnerId);
    url.searchParams.set("name", partnerName);
    if (partnerAvatar) url.searchParams.set("avatar", partnerAvatar);
    window.goToPage(url.toString());
  };

  window.requireAuth = async function () {
    if (!window.db) {
      window.location.href = "./login.html";
      return null;
    }

    const { data, error } = await window.db.auth.getSession();
    if (error || !data?.session?.user) {
      window.location.href = "./login.html";
      return null;
    }

    const userId = data.session.user.id;
    window.setMyUserId(userId);
    return userId;
  };

  window.logoutAndGoLogin = async function () {
    try {
      if (window.db) await window.db.auth.signOut();
    } catch (e) {
      console.error(e);
    }
    window.clearLocalAuth();
    window.goToPage("./login.html");
  };

  blockZoomGestures();
  window.animatePageIn();
})();
