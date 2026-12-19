/* =========================================================
   SHIPYARD EMPLOYEES SANGH (BMS) - CORE APP LOGIC
   ========================================================= */

// 1. FIREBASE CONFIGURATION (Paste your config here when ready)
const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

let db = null;
const useFirebase = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

if (useFirebase) {
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
}

const DISTRICTS = [
  "Thiruvananthapuram", "Kollam", "Pathanamthitta", "Alappuzha", "Kottayam",
  "Idukki", "Ernakulam", "Thrissur", "Palakkad", "Malappuram",
  "Kozhikode", "Wayanad", "Kannur", "Kasaragod", "Other"
];

const BLOOD_GROUPS = ["ALL", "A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];

// Role Hierarchy Helpers
const OFFICE_ROLES = ["super_admin", "president", "secretary", "treasurer"];
const isOfficeBearer = (u) => u && OFFICE_ROLES.includes(u.role);
const isAdmin = (u) => u && u.role === "super_admin";
const isTreasurer = (u) => u && (u.role === "treasurer" || u.role === "super_admin");
const canEditSection = (u) => u && (isOfficeBearer(u) || u.role === "committee");

// App State
let state = {
  members: [],
  grievances: [],
  news: "Shipyard Employees Sangh (BMS) Committee Meeting this Saturday at 5:00 PM.",
  currentUser: null,
  selectedBlood: "ALL"
};

// Default Demo Data (Used when Firebase config is empty)
const DEMO_MEMBERS = [
  {
    id: "m1", name: "Rajesh Kumar", codeNumber: "CSL-101", phone: "9847000001",
    password: "1234", mustChangePassword: false, role: "super_admin",
    section: "Hull Shop", committeeId: "m3", bloodGroup: "O+", dob: "1985-05-12",
    email: "rajesh@example.com", address: "Kaloor, Kochi", place: "Kaloor", district: "Ernakulam",
    subscriptionPaid: true, dualLoan: "None", status: "active",
    adminRemarks: [
      { text: "Founding union member, active coordinator.", by: "Admin", date: "2026-12-01" }
    ]
  },
  {
    id: "m2", name: "Suresh Babu", codeNumber: "CSL-102", phone: "9847000002",
    password: "1234", mustChangePassword: false, role: "treasurer",
    section: "Pipe Shop", committeeId: "m3", bloodGroup: "A+", dob: "1984-08-20",
    email: "suresh@example.com", address: "Nettoor, Ernakulam", place: "Nettoor", district: "Ernakulam",
    subscriptionPaid: true, dualLoan: "₹2,000 / month", status: "active", adminRemarks: []
  },
  {
    id: "m3", name: "Anil Kumar", codeNumber: "CSL-103", phone: "9847000003",
    password: "1234", mustChangePassword: false, role: "committee",
    section: "Hull Shop", committeeId: "", bloodGroup: "B+", dob: "1987-02-14",
    email: "anil@example.com", address: "Tripunithura", place: "Tripunithura", district: "Ernakulam",
    subscriptionPaid: false, dualLoan: "None", status: "active", adminRemarks: []
  },
  {
    id: "m4", name: "Vinod P", codeNumber: "CSL-104", phone: "9847000004",
    password: "bms123", mustChangePassword: true, role: "member",
    section: "Hull Shop", committeeId: "m3", bloodGroup: "AB+", dob: "1990-11-05",
    email: "vinod@example.com", address: "Cherthala", place: "Cherthala", district: "Alappuzha",
    subscriptionPaid: false, dualLoan: "₹1,500 / month", status: "active", adminRemarks: []
  }
];

// =========================================================
// INITIALIZATION & AUTO-LOGIN
// =========================================================
window.addEventListener("DOMContentLoaded", async () => {
  initDropdowns();
  await loadData();

  setTimeout(() => {
    const splash = document.getElementById("splashScreen");
    splash.style.opacity = "0";
    setTimeout(() => splash.classList.add("hidden"), 400);

    // Persistent Auto-Login
    const savedPhone = localStorage.getItem("bms_session_phone");
    if (savedPhone) {
      const user = state.members.find(m => m.phone === savedPhone && m.status === "active");
      if (user) {
        state.currentUser = user;
        enterApp();
        return;
      }
    }
    document.getElementById("loginView").classList.remove("hidden");
  }, 1200);
});

async function loadData() {
  if (useFirebase) {
    const mSnap = await db.collection("members").get();
    state.members = mSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const gSnap = await db.collection("grievances").orderBy("createdAt", "desc").get();
    state.grievances = gSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const nDoc = await db.collection("settings").doc("liveNews").get();
    if (nDoc.exists) state.news = nDoc.data().text;
  } else {
    const localM = localStorage.getItem("bms_demo_members_en");
    const localG = localStorage.getItem("bms_demo_grievances_en");
    const localN = localStorage.getItem("bms_demo_news_en");
    state.members = localM ? JSON.parse(localM) : DEMO_MEMBERS;
    state.grievances = localG ? JSON.parse(localG) : [];
    if (localN) state.news = localN;
    saveLocalDemo();
  }
}

function saveLocalDemo() {
  if (!useFirebase) {
    localStorage.setItem("bms_demo_members_en", JSON.stringify(state.members));
    localStorage.setItem("bms_demo_grievances_en", JSON.stringify(state.grievances));
    localStorage.setItem("bms_demo_news_en", state.news);
  }
}

async function persistMember(member) {
  if (useFirebase) {
    await db.collection("members").doc(member.id).set(member, { merge: true });
  } else {
    const idx = state.members.findIndex(m => m.id === member.id);
    if (idx >= 0) state.members[idx] = member;
    else state.members.push(member);
    saveLocalDemo();
  }
}

// =========================================================
// AUTHENTICATION (One-Time Login, Force Change on 1st Login)
// =========================================================
function handleLogin() {
  const phone = document.getElementById("loginPhone").value.trim();
  const pass = document.getElementById("loginPass").value.trim();
  const err = document.getElementById("loginError");
  err.textContent = "";

  const user = state.members.find(m => m.phone === phone && m.status === "active");
  if (!user || user.password !== pass) {
    err.textContent = "Invalid phone number or password.";
    return;
  }

  state.currentUser = user;
  if (user.mustChangePassword) {
    document.getElementById("loginView").classList.add("hidden");
    document.getElementById("changePassView").classList.remove("hidden");
  } else {
    localStorage.setItem("bms_session_phone", user.phone);
    enterApp();
  }
}

async function saveNewPassword() {
  const p1 = document.getElementById("newPass1").value.trim();
  const p2 = document.getElementById("newPass2").value.trim();
  const err = document.getElementById("passError");
  if (p1.length < 4) { err.textContent = "Password must be at least 4 characters."; return; }
  if (p1 !== p2) { err.textContent = "Passwords do not match."; return; }

  state.currentUser.password = p1;
  state.currentUser.mustChangePassword = false;
  await persistMember(state.currentUser);
  localStorage.setItem("bms_session_phone", state.currentUser.phone);
  document.getElementById("changePassView").classList.add("hidden");
  enterApp();
}

// =========================================================
// APP RENDERING & NAVIGATION
// =========================================================
function enterApp() {
  document.getElementById("loginView").classList.add("hidden");
  document.getElementById("mainApp").classList.remove("hidden");

  const navOffice = document.getElementById("navOffice");
  navOffice.classList.toggle("hidden", !canEditSection(state.currentUser));

  document.getElementById("btnTreasurerView").classList.toggle("hidden", !isTreasurer(state.currentUser));
  document.getElementById("btnAddMember").classList.toggle("hidden", !isOfficeBearer(state.currentUser));

  renderHome();
  populateSectionFilter();
  renderDirectory();
  renderGrievances();
  renderOfficeList();
}

function switchTab(tabName) {
  document.querySelectorAll(".section-view").forEach(s => s.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  document.querySelector(`.nav-item[data-tab="${tabName}"]`).classList.add("active");
  window.scrollTo(0, 0);
}

function renderHome() {
  const u = state.currentUser;
  document.getElementById("liveNewsText").textContent = state.news;
  document.getElementById("homeNamaste").textContent = `Namaste, ${u.name}`;

  document.getElementById("homeBadges").innerHTML = `
    <span class="pill pill-orange">Code: ${u.codeNumber}</span>
    <span class="pill">${u.section || "No Section"}</span>
    <span class="pill pill-red">🩸 ${u.bloodGroup || "-"}</span>
  `;

  const cm = state.members.find(m => m.id === u.committeeId);
  const cmBox = document.getElementById("homeCommitteeBox");
  if (cm) {
    cmBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <span style="color:var(--muted);">Your Committee Member:</span><br/>
          <strong>${cm.name}</strong> (${cm.section})
        </div>
        <a href="tel:${cm.phone}" class="btn btn-success btn-sm">📞 Call</a>
      </div>`;
  } else {
    cmBox.innerHTML = `<span style="color:var(--muted);">No committee member assigned yet.</span>`;
  }

  document.getElementById("homeSubStatus").innerHTML = u.subscriptionPaid
    ? `<span style="color:var(--success);">✅ Paid</span>`
    : `<span style="color:var(--danger);">⚠️ Due</span>`;

  document.getElementById("homeLoanStatus").textContent = u.dualLoan || "None";
}

function openFuturePage(title) {
  alert(`${title} — This module will be added in the next phase.`);
}

function openMyProfile() {
  openMemberDetail(state.currentUser.id);
}

// =========================================================
// MEMBERS DIRECTORY
// =========================================================
function initDropdowns() {
  const chipWrap = document.getElementById("bloodChips");
  chipWrap.innerHTML = BLOOD_GROUPS.map(bg =>
    `<button class="chip ${bg === 'ALL' ? 'active' : ''}" onclick="setBloodFilter('${bg}', this)">${bg === 'ALL' ? 'All' : '🩸 ' + bg}</button>`
  ).join("");

  const distOptions = `<option value="">All Districts</option>` + DISTRICTS.map(d => `<option value="${d}">${d}</option>`).join("");
  document.getElementById("filterDistrict").innerHTML = distOptions;
  document.getElementById("fDistrict").innerHTML = `<option value="">Select District</option>` + DISTRICTS.map(d => `<option value="${d}">${d}</option>`).join("");
}

function populateSectionFilter() {
  const sections = [...new Set(state.members.filter(m => m.status === "active" && m.section).map(m => m.section))];
  document.getElementById("filterSection").innerHTML =
    `<option value="">All Sections</option>` + sections.map(s => `<option value="${s}">${s}</option>`).join("");
}

function setBloodFilter(bg, btn) {
  state.selectedBlood = bg;
  document.querySelectorAll("#bloodChips .chip").forEach(c => c.classList.remove("active"));
  btn.classList.add("active");
  renderDirectory();
}

function renderDirectory() {
  const q = document.getElementById("dirSearch").value.trim().toLowerCase();
  const dist = document.getElementById("filterDistrict").value;
  const sec = document.getElementById("filterSection").value;

  const list = state.members.filter(m => {
    if (m.status !== "active") return false;
    if (state.selectedBlood !== "ALL" && m.bloodGroup !== state.selectedBlood) return false;
    if (dist && m.district !== dist) return false;
    if (sec && m.section !== sec) return false;
    if (q) {
      const hay = `${m.name} ${m.codeNumber} ${m.phone}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  document.getElementById("dirCount").textContent = `Total: ${list.length} Members`;
  document.getElementById("directoryList").innerHTML = list.map(m => `
    <div class="member-item">
      <div class="member-info" onclick="openMemberDetail('${m.id}')">
        <div class="member-name">${m.name} <span style="font-weight:400; color:var(--muted); font-size:11px;">(${m.codeNumber})</span></div>
        <div class="member-sub">${m.section || "-"} • ${m.district || "-"} • <strong style="color:var(--danger);">${m.bloodGroup || "-"}</strong></div>
      </div>
      <div class="action-icons">
        <a href="tel:${m.phone}" class="icon-btn call-btn" title="Call">📞</a>
        <a href="https://wa.me/91${m.phone}" target="_blank" class="icon-btn wa-btn" title="WhatsApp">💬</a>
      </div>
    </div>
  `).join("") || `<div class="card" style="text-align:center; color:var(--muted);">No members found</div>`;
}

// =========================================================
// MEMBER DETAIL MODAL + IMMUTABLE ADMIN REMARKS
// =========================================================
function openMemberDetail(memberId) {
  const m = state.members.find(x => x.id === memberId);
  if (!m) return;

  const cm = state.members.find(x => x.id === m.committeeId);
  const viewer = state.currentUser;
  const showFull = isOfficeBearer(viewer) || viewer.id === m.id;

  let html = `
    <div style="margin-bottom:10px;">
      <div style="font-size:15px; font-weight:700; color:var(--navy);">${m.name}</div>
      <div class="meta-row">
        <span class="pill pill-orange">${m.codeNumber}</span>
        <span class="pill">${m.section || "-"}</span>
        <span class="pill pill-red">🩸 ${m.bloodGroup || "-"}</span>
        <span class="pill">${m.role.toUpperCase()}</span>
      </div>
    </div>
    <div style="font-size:12px; line-height:1.7;">
      <div><b>Phone:</b> <a href="tel:${m.phone}">${m.phone}</a></div>
      <div><b>Committee Member:</b> ${cm ? cm.name + " (" + cm.phone + ")" : "Not Assigned"}</div>
      <div><b>Place / District:</b> ${m.place || "-"}, ${m.district || "-"}</div>
      ${showFull ? `
        <div><b>Date of Birth:</b> ${m.dob || "-"}</div>
        <div><b>Email:</b> ${m.email || "-"}</div>
        <div><b>Address:</b> ${m.address || "-"}</div>
        <div><b>Subscription:</b> ${m.subscriptionPaid ? "✅ Paid" : "⚠️ Due"}</div>
        <div><b>Dual Loan:</b> ${m.dualLoan || "None"}</div>
      ` : ""}
    </div>
  `;

  if (isOfficeBearer(viewer)) {
    const remarks = m.adminRemarks || [];
    html += `
      <div style="margin-top:12px; padding-top:10px; border-top:1px solid var(--border);">
        <div style="font-weight:700; font-size:12px; color:var(--warn); margin-bottom:6px;">
          🔒 Office Bearer Remarks (Cannot be deleted)
        </div>
        <div id="remarkList">
          ${remarks.map(r => `
            <div class="remark-box">
              <div class="remark-meta">${r.by} • ${r.date}</div>
              <div>${r.text}</div>
            </div>
          `).join("") || `<div style="font-size:11px; color:var(--muted); margin-bottom:6px;">No remarks yet.</div>`}
        </div>
        <div style="display:flex; gap:6px; margin-top:6px;">
          <input type="text" id="newRemarkInput" class="form-control" placeholder="Add new remark..." />
          <button class="btn btn-navy btn-sm" onclick="addImmutableRemark('${m.id}')">Add</button>
        </div>
      </div>
    `;
  }

  document.getElementById("detailBody").innerHTML = html;
  document.getElementById("detailModal").classList.add("open");
}

async function addImmutableRemark(memberId) {
  if (!isOfficeBearer(state.currentUser)) return;
  const input = document.getElementById("newRemarkInput");
  const text = input.value.trim();
  if (!text) return;

  const m = state.members.find(x => x.id === memberId);
  if (!m.adminRemarks) m.adminRemarks = [];
  m.adminRemarks.push({
    text,
    by: state.currentUser.name,
    date: new Date().toISOString().split("T")[0]
  });

  await persistMember(m);
  openMemberDetail(memberId);
}

// =========================================================
// GRIEVANCES
// =========================================================
async function submitGrievance() {
  const txt = document.getElementById("grievanceText").value.trim();
  if (!txt) return;
  const g = {
    id: "g_" + Date.now(),
    memberId: state.currentUser.id,
    memberName: state.currentUser.name,
    codeNumber: state.currentUser.codeNumber,
    section: state.currentUser.section,
    text: txt,
    status: "Open",
    createdAt: new Date().toLocaleDateString("en-IN")
  };

  if (useFirebase) await db.collection("grievances").doc(g.id).set(g);
  state.grievances.unshift(g);
  saveLocalDemo();
  document.getElementById("grievanceText").value = "";
  renderGrievances();
}

function renderGrievances() {
  const u = state.currentUser;
  const isOB = isOfficeBearer(u);
  document.getElementById("grievanceListTitle").textContent = isOB ? "All Grievances (Office Bearers)" : "My Grievances";

  const list = isOB ? state.grievances : state.grievances.filter(g => g.memberId === u.id);
  document.getElementById("grievanceList").innerHTML = list.map(g => `
    <div style="border-bottom:1px solid var(--border); padding:8px 0;">
      <div style="display:flex; justify-content:space-between; font-size:11px;">
        <strong>${g.memberName} (${g.codeNumber})</strong>
        <span class="pill ${g.status === 'Resolved' ? 'pill-green' : 'pill-warn'}">${g.status}</span>
      </div>
      <div style="font-size:12px; margin:4px 0;">${g.text}</div>
      <div style="display:flex; justify-content:space-between; align-items:center; font-size:10px; color:var(--muted);">
        <span>${g.section} • ${g.createdAt}</span>
        ${isOB && g.status !== 'Resolved' ? `<button class="btn btn-success btn-sm" onclick="resolveGrievance('${g.id}')">Mark Resolved</button>` : ""}
      </div>
    </div>
  `).join("") || `<div style="font-size:11px; color:var(--muted);">No grievances found.</div>`;
}

async function resolveGrievance(id) {
  const g = state.grievances.find(x => x.id === id);
  if (!g) return;
  g.status = "Resolved";
  if (useFirebase) await db.collection("grievances").doc(id).update({ status: "Resolved" });
  saveLocalDemo();
  renderGrievances();
}

// =========================================================
// OFFICE / ADMIN / TREASURER MANAGEMENT
// =========================================================
function renderOfficeList() {
  const q = (document.getElementById("officeSearch")?.value || "").trim().toLowerCase();
  const list = state.members.filter(m =>
    m.status === "active" && (!q || `${m.name} ${m.codeNumber} ${m.phone}`.toLowerCase().includes(q))
  );

  document.getElementById("officeMemberList").innerHTML = list.map(m => `
    <div class="member-item">
      <div class="member-info" onclick="openMemberDetail('${m.id}')">
        <div class="member-name">${m.name} (${m.codeNumber})</div>
        <div class="member-sub">${m.section || "-"} • Role: <b>${m.role}</b></div>
      </div>
      <div style="display:flex; gap:4px;">
        <button class="btn btn-outline btn-sm" onclick="openMemberForm('${m.id}')">✏️</button>
        ${isOfficeBearer(state.currentUser) ? `<button class="btn btn-outline btn-sm" onclick="resetMemberPassword('${m.id}')" title="Reset Password">🔑</button>` : ""}
        ${isAdmin(state.currentUser) && m.id !== state.currentUser.id ? `<button class="btn btn-danger btn-sm" onclick="softDeleteMember('${m.id}')">🗑️</button>` : ""}
      </div>
    </div>
  `).join("");
}

function toggleTreasurerMode() {
  const panel = document.getElementById("treasurerPanel");
  panel.classList.toggle("hidden");
  if (!panel.classList.contains("hidden")) renderTreasurerList();
}

function renderTreasurerList() {
  const list = state.members.filter(m => m.status === "active");
  document.getElementById("treasurerList").innerHTML = list.map(m => `
    <div class="member-item">
      <div class="member-info">
        <div class="member-name">${m.name} (${m.codeNumber})</div>
        <div class="member-sub">${m.section || "-"}</div>
      </div>
      <button class="btn btn-sm ${m.subscriptionPaid ? 'btn-success' : 'btn-outline'}" onclick="toggleSubscription('${m.id}')">
        ${m.subscriptionPaid ? '✅ Paid' : '⬜ Mark Paid'}
      </button>
    </div>
  `).join("");
}

async function toggleSubscription(memberId) {
  if (!isTreasurer(state.currentUser)) return;
  const m = state.members.find(x => x.id === memberId);
  m.subscriptionPaid = !m.subscriptionPaid;
  await persistMember(m);
  renderTreasurerList();
  if (state.currentUser.id === memberId) renderHome();
}

function openMemberForm(memberId = null) {
  const u = state.currentUser;
  const cmSelect = document.getElementById("fCommittee");
  const committees = state.members.filter(m => m.status === "active" && (m.role === "committee" || isOfficeBearer(m)));
  cmSelect.innerHTML = `<option value="">Select Committee Member</option>` + committees.map(c => `<option value="${c.id}">${c.name} (${c.section})</option>`).join("");

  document.getElementById("roleFieldWrap").classList.toggle("hidden", !isAdmin(u));
  document.getElementById("tempPassWrap").classList.toggle("hidden", Boolean(memberId));

  if (memberId) {
    const m = state.members.find(x => x.id === memberId);
    document.getElementById("formModalTitle").textContent = "Edit Member";
    document.getElementById("editMemberId").value = m.id;
    document.getElementById("fName").value = m.name || "";
    document.getElementById("fCode").value = m.codeNumber || "";
    document.getElementById("fPhone").value = m.phone || "";
    document.getElementById("fBlood").value = m.bloodGroup || "";
    document.getElementById("fSection").value = m.section || "";
    document.getElementById("fCommittee").value = m.committeeId || "";
    document.getElementById("fDob").value = m.dob || "";
    document.getElementById("fDistrict").value = m.district || "";
    document.getElementById("fPlace").value = m.place || "";
    document.getElementById("fEmail").value = m.email || "";
    document.getElementById("fAddress").value = m.address || "";
    document.getElementById("fLoan").value = m.dualLoan || "";
    document.getElementById("fRole").value = m.role || "member";
  } else {
    document.getElementById("formModalTitle").textContent = "Add New Member";
    document.getElementById("editMemberId").value = "";
    ["fName","fCode","fPhone","fBlood","fSection","fCommittee","fDob","fDistrict","fPlace","fEmail","fAddress","fLoan"].forEach(id => document.getElementById(id).value = "");
    document.getElementById("fRole").value = "member";
    document.getElementById("fTempPass").value = "bms123";
  }

  document.getElementById("memberFormModal").classList.add("open");
}

async function saveMemberForm() {
  const id = document.getElementById("editMemberId").value;
  const name = document.getElementById("fName").value.trim();
  const codeNumber = document.getElementById("fCode").value.trim();
  const phone = document.getElementById("fPhone").value.trim();

  if (!name || !codeNumber || !phone) {
    alert("Name, Code Number, and Phone Number are required.");
    return;
  }

  const dup = state.members.find(m => m.codeNumber.toLowerCase() === codeNumber.toLowerCase() && m.id !== id && m.status === "active");
  if (dup) {
    alert("This Code Number is already assigned to another member.");
    return;
  }

  let member;
  if (id) {
    member = { ...state.members.find(m => m.id === id) };
  } else {
    member = {
      id: "m_" + Date.now(),
      password: document.getElementById("fTempPass").value.trim() || "bms123",
      mustChangePassword: true,
      subscriptionPaid: false,
      status: "active",
      adminRemarks: []
    };
  }

  member.name = name;
  member.codeNumber = codeNumber;
  member.phone = phone;
  member.bloodGroup = document.getElementById("fBlood").value;
  member.section = document.getElementById("fSection").value.trim();
  member.committeeId = document.getElementById("fCommittee").value;
  member.dob = document.getElementById("fDob").value;
  member.district = document.getElementById("fDistrict").value;
  member.place = document.getElementById("fPlace").value.trim();
  member.email = document.getElementById("fEmail").value.trim();
  member.address = document.getElementById("fAddress").value.trim();
  member.dualLoan = document.getElementById("fLoan").value.trim();
  if (isAdmin(state.currentUser)) {
    member.role = document.getElementById("fRole").value;
  }

  await persistMember(member);
  closeModal("memberFormModal");
  populateSectionFilter();
  renderDirectory();
  renderOfficeList();
  if (state.currentUser.id === member.id) {
    state.currentUser = member;
    renderHome();
  }
}

async function resetMemberPassword(memberId) {
  const newTemp = prompt("Enter new temporary password:", "bms123");
  if (!newTemp) return;
  const m = state.members.find(x => x.id === memberId);
  m.password = newTemp.trim();
  m.mustChangePassword = true;
  await persistMember(m);
  alert(`Password for ${m.name} has been reset to '${newTemp}'.`);
}

async function softDeleteMember(memberId) {
  if (!confirm("Remove this member from the active list? (Soft Delete)")) return;
  const m = state.members.find(x => x.id === memberId);
  m.status = "inactive";
  await persistMember(m);
  renderDirectory();
  renderOfficeList();
}

async function openNewsModal() {
  const txt = prompt("Enter Live News Ticker message:", state.news);
  if (txt === null) return;
  state.news = txt.trim();
  if (useFirebase) await db.collection("settings").doc("liveNews").set({ text: state.news });
  saveLocalDemo();
  document.getElementById("liveNewsText").textContent = state.news;
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}
