import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyAB1tnYbWHVr2YbMxGFe6FhfIkgoZkkGqE",
    authDomain: "product-expiration-checker.firebaseapp.com",
    databaseURL: "https://product-expiration-checker-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "product-expiration-checker",
    storageBucket: "product-expiration-checker.firebasestorage.app",
    messagingSenderId: "833147082653",
    appId: "1:833147082653:web:4088dc5a0f091bf9bbc174",
  
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.getElementById("authSubtitle");
const authSubmitBtn = document.getElementById("authSubmitBtn");
const toggleAuthModeBtn = document.getElementById("toggleAuthMode");
const authSwitchText = document.getElementById("authSwitchText");
const authError = document.getElementById("authError");
const logoutBtn = document.getElementById("logoutBtn");
const userEmailDisplay = document.getElementById("userEmailDisplay");

const form = document.getElementById("productForm");
const productList = document.getElementById("productList");
const searchInput = document.getElementById("searchInput");
const syncStatus = document.getElementById("syncStatus");
const tabs = document.querySelectorAll(".tab");

let isRegisterMode = false;
let allProducts = [];
let activeFilter = "all";
let unsubscribeProducts = null;
let currentUserId = null;

function getUserProductsRef(uid) {
  return collection(db, "users", uid, "products");
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(console.error);
}

toggleAuthModeBtn.addEventListener("click", () => {
  isRegisterMode = !isRegisterMode;
  authError.classList.add("hidden");

  if (isRegisterMode) {
    authTitle.textContent = "Create Account";
    authSubtitle.textContent = "Create an account to keep your own private product list.";
    authSubmitBtn.textContent = "Create Account";
    authSwitchText.textContent = "Already have an account?";
    toggleAuthModeBtn.textContent = "Sign In";
  } else {
    authTitle.textContent = "Account Sign In";
    authSubtitle.textContent = "Sign in to access your own private product expiration list.";
    authSubmitBtn.textContent = "Sign In";
    authSwitchText.textContent = "Need an account?";
    toggleAuthModeBtn.textContent = "Create Account";
  }
});

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.classList.add("hidden");

  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;

  try {
    if (isRegisterMode) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
    authForm.reset();
  } catch (err) {
    authError.textContent = formatAuthError(err.code);
    authError.classList.remove("hidden");
  }
});

logoutBtn.addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  if (unsubscribeProducts) {
    unsubscribeProducts();
    unsubscribeProducts = null;
  }

  if (user) {
    currentUserId = user.uid;
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    userEmailDisplay.textContent = user.email;
    syncStatus.textContent = "Connecting...";
    startProductListener(user.uid);
  } else {
    currentUserId = null;
    allProducts = [];
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
    logoutBtn.classList.add("hidden");
    syncStatus.textContent = "Signed Out";
  }
});

function formatAuthError(code) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/email-already-in-use":
      return "That email is already registered. Try signing in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    default:
      return "Authentication failed (" + code + "). Check Firebase Auth settings.";
  }
}

function getExpiryDetails(expiryDateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const exp = new Date(expiryDateStr + "T00:00:00");
  const diffDays = Math.round((exp - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      category: "expired",
      label: `Expired ${Math.abs(diffDays)}d ago`,
      badgeClass: "badge-expired"
    };
  }
  if (diffDays === 0) {
    return {
      category: "soon",
      label: "Expires Today!",
      badgeClass: "badge-soon"
    };
  }
  if (diffDays <= 7) {
    return {
      category: "soon",
      label: `Expires in ${diffDays}d`,
      badgeClass: "badge-soon"
    };
  }
  return {
    category: "good",
    label: `${diffDays}d left`,
    badgeClass: "badge-good"
  };
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUserId) return;

  const name = document.getElementById("prodName").value.trim();
  const batch = document.getElementById("prodBatch").value.trim();
  const qty = Number(document.getElementById("prodQty").value);
  const expiryDate = document.getElementById("prodExpiry").value;

  if (!name || !expiryDate) return;

  try {
    await addDoc(getUserProductsRef(currentUserId), {
      name,
      batch: batch || "N/A",
      qty,
      expiryDate,
      createdAt: serverTimestamp()
    });
    form.reset();
    document.getElementById("prodQty").value = 1;
  } catch (err) {
    alert("Error saving product: " + err.message);
  }
});

function startProductListener(uid) {
  const q = query(getUserProductsRef(uid), orderBy("expiryDate", "asc"));
  unsubscribeProducts = onSnapshot(
    q,
    (snapshot) => {
      syncStatus.textContent = "Live Synced";
      allProducts = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      render();
    },
    (error) => {
      syncStatus.textContent = "Sync Error";
      console.error(error);
    }
  );
}

function render() {
  const term = searchInput.value.toLowerCase().trim();
  let expiredCount = 0;
  let soonCount = 0;
  let goodCount = 0;

  const enriched = allProducts.map((item) => {
    const status = getExpiryDetails(item.expiryDate);
    if (status.category === "expired") expiredCount++;
    else if (status.category === "soon") soonCount++;
    else goodCount++;
    return { ...item, status };
  });

  document.getElementById("countExpired").textContent = expiredCount;
  document.getElementById("countSoon").textContent = soonCount;
  document.getElementById("countGood").textContent = goodCount;

  const filtered = enriched.filter((item) => {
    const matchesFilter = activeFilter === "all" || item.status.category === activeFilter;
    const matchesSearch =
      item.name.toLowerCase().includes(term) ||
      item.batch.toLowerCase().includes(term);
    return matchesFilter && matchesSearch;
  });

  if (filtered.length === 0) {
    productList.innerHTML = `<p class="empty-msg">No products in your private list yet.</p>`;
    return;
  }

  productList.innerHTML = filtered
    .map(
      (item) => `
      <article class="product-item">
        <div class="product-info">
          <h3>${escapeHtml(item.name)}</h3>
          <p class="meta">Exp: <strong>${item.expiryDate}</strong> • Qty: ${item.qty} • Batch: ${escapeHtml(item.batch)}</p>
          <span class="badge ${item.status.badgeClass}">${item.status.label}</span>
        </div>
        <button class="btn-delete" data-id="${item.id}">Remove</button>
      </article>
    `
    )
    .join("");
}

productList.addEventListener("click", async (e) => {
  if (!e.target.classList.contains("btn-delete") || !currentUserId) return;
  const id = e.target.dataset.id;
  if (confirm("Remove this product from your list?")) {
    await deleteDoc(doc(db, "users", currentUserId, "products", id));
  }
});

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    activeFilter = tab.dataset.filter;
    render();
  });
});

searchInput.addEventListener("input", render);

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}
