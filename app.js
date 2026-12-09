import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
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

// 1. PASTE YOUR OWN FIREBASE CONFIG OBJECT HERE
const firebaseConfig = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "PASTE_YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_YOUR_PROJECT_ID",
  storageBucket: "PASTE_YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "PASTE_YOUR_SENDER_ID",
  appId: "PASTE_YOUR_APP_ID"
};

// Initialize Firebase & Firestore
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const productsRef = collection(db, "products");

// DOM Elements
const form = document.getElementById("productForm");
const productList = document.getElementById("productList");
const searchInput = document.getElementById("searchInput");
const syncStatus = document.getElementById("syncStatus");
const tabs = document.querySelectorAll(".tab");

let allProducts = [];
let activeFilter = "all";

// Register Service Worker for PWA install support
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(console.error);
}

// Helper: Calculate days left & status category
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

// Add new product to Firestore
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("prodName").value.trim();
  const batch = document.getElementById("prodBatch").value.trim();
  const qty = Number(document.getElementById("prodQty").value);
  const expiryDate = document.getElementById("prodExpiry").value;

  if (!name || !expiryDate) return;

  try {
    await addDoc(productsRef, {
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

// Real-time listener (updates across Android & Desktop instantly)
const q = query(productsRef, orderBy("expiryDate", "asc"));
onSnapshot(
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

// Render list & counters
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
    productList.innerHTML = `<p class="empty-msg">No matching products found.</p>`;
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

// Delete handler
productList.addEventListener("click", async (e) => {
  if (!e.target.classList.contains("btn-delete")) return;
  const id = e.target.dataset.id;
  if (confirm("Remove this product from the monitor?")) {
    await deleteDoc(doc(db, "products", id));
  }
});

// Filter tabs & search events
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
