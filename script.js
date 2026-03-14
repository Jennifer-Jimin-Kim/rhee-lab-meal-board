import { firebaseSettings } from "./firebase-config.js";

const STORAGE_KEY = "lab-meal-board-v1";
const FIREBASE_DOC_PATH = ["mealBoard", "main"];

const categories = {
  korean: { label: "한식", color: "var(--cat-korean)" },
  japanese: { label: "일식", color: "var(--cat-japanese)" },
  western: { label: "양식", color: "var(--cat-western)" },
  chinese: { label: "중식", color: "var(--cat-chinese)" },
  snack: { label: "분식", color: "var(--cat-snack)" },
  drink: { label: "음료", color: "var(--cat-drink)" },
  other: { label: "기타", color: "var(--cat-other)" },
};

const defaultState = {
  weekMeals: [
    { day: "월", date: "", today: false, meals: [] },
    { day: "화", date: "", today: false, meals: [] },
    { day: "수", date: "", today: true, meals: [] },
    { day: "목", date: "", today: false, meals: [] },
    { day: "금", date: "", today: false, meals: [] },
    { day: "토", date: "", today: false, meals: [] },
    { day: "일", date: "", today: false, meals: [] },
  ],
  profiles: [],
  pods: [],
};

let state = loadLocalState();
let remoteStore = null;
let suppressRemoteSave = false;

function createId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(defaultState));
}

function loadLocalState() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    return cloneDefaultState();
  }

  try {
    return JSON.parse(stored);
  } catch {
    return cloneDefaultState();
  }
}

function setStorageStatus(mode, message) {
  const statusNode = document.getElementById("storageStatus");
  if (!statusNode) {
    return;
  }

  statusNode.className = `storage-status ${mode}`;
  statusNode.textContent = message;
}

function saveLocalState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function isFirebaseConfigured() {
  const { enabled, config } = firebaseSettings;
  return Boolean(
    enabled &&
      config.apiKey &&
      config.authDomain &&
      config.projectId &&
      config.appId
  );
}

async function createRemoteStore() {
  if (!isFirebaseConfigured()) {
    return null;
  }

  const [{ initializeApp }, { getAuth, signInAnonymously }, { doc, getDoc, getFirestore, onSnapshot, setDoc }] =
    await Promise.all([
      import("https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js"),
    ]);

  const app = initializeApp(firebaseSettings.config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  await signInAnonymously(auth);

  const ref = doc(db, ...FIREBASE_DOC_PATH);

  return {
    async ensureSeed() {
      const snapshot = await getDoc(ref);
      if (!snapshot.exists()) {
        await setDoc(ref, cloneDefaultState());
      }
    },
    subscribe(onData) {
      return onSnapshot(ref, (snapshot) => {
        if (snapshot.exists()) {
          onData(snapshot.data());
        }
      });
    },
    async save(nextState) {
      await setDoc(ref, nextState);
    },
  };
}

function formatCurrency(value) {
  return `${Number(value).toLocaleString("ko-KR")}원`;
}

function getDateLabel(value) {
  return value || "날짜 미지정";
}

function splitList(value) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function getPerPerson(totalAmount, members) {
  const count = Math.max(members.length, 1);
  return Math.round(totalAmount / count);
}

function populateSelects() {
  const mealDaySelect = document.querySelector('#mealForm select[name="day"]');
  const mealCategorySelect = document.querySelector('#mealForm select[name="category"]');
  mealDaySelect.innerHTML = "";
  mealCategorySelect.innerHTML = "";

  state.weekMeals.forEach((day) => {
    const option = document.createElement("option");
    option.value = day.day;
    option.textContent = `${day.day} (${day.date})`;
    mealDaySelect.appendChild(option);
  });

  Object.entries(categories).forEach(([key, category]) => {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = category.label;
    mealCategorySelect.appendChild(option);
  });
}

function renderLegend() {
  const legend = document.getElementById("categoryLegend");
  legend.innerHTML = "";

  Object.values(categories).forEach((category) => {
    const item = document.createElement("span");
    item.className = "legend-item";
    item.innerHTML = `<span class="legend-swatch" style="background:${category.color}"></span>${category.label}`;
    legend.appendChild(item);
  });
}

function renderCalendar() {
  const grid = document.getElementById("calendarGrid");
  grid.innerHTML = "";

  state.weekMeals.forEach((day) => {
    const card = document.createElement("article");
    card.className = `day-card${day.today ? " today" : ""}`;

    const mealsMarkup = day.meals.length
      ? day.meals
          .map((meal) => {
            const category = categories[meal.category];
            return `
              <div class="meal-card" style="border-left: 4px solid ${category.color}">
                <div class="card-header-actions">
                  <div class="meal-topline">
                    <span class="meal-title">${meal.title}</span>
                    <span class="pill" style="color:${category.color}">${category.label}</span>
                  </div>
                  <button class="action-button danger ghost" type="button" data-action="delete-meal" data-day="${day.day}" data-meal-id="${meal.id}">삭제</button>
                </div>
                <div class="meal-meta">
                  ${meal.time} · ${meal.location}<br />
                  참여 인원 ${meal.members}명
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="empty-state">아직 기록된 식사가 없습니다.</div>`;

    card.innerHTML = `
      <div class="day-head">
        <span class="day-name">${day.day}</span>
        <span class="day-date">${getDateLabel(day.date)}</span>
      </div>
      <div class="meal-list">${mealsMarkup}</div>
    `;

    grid.appendChild(card);
  });
}

function renderProfiles() {
  const profileGrid = document.getElementById("profileGrid");
  profileGrid.innerHTML = "";

  state.profiles.forEach((profile) => {
    const card = document.createElement("article");
    card.className = "profile-card";
    card.innerHTML = `
      <div class="profile-top">
        <div>
          <div class="alias">${profile.alias}</div>
          <p class="profile-copy">${profile.role}</p>
        </div>
        <div class="action-row">
          <span class="meta-tag">익명 공개</span>
          <button class="action-button danger ghost" type="button" data-action="delete-profile" data-profile-id="${profile.id}">삭제</button>
        </div>
      </div>
      <p class="profile-copy">${profile.note}</p>
      <div class="chip-wrap">
        ${profile.wants.map((item) => `<span class="chip">${item}</span>`).join("")}
      </div>
      <p class="profile-copy">못 먹는 것: ${profile.avoids.length ? profile.avoids.join(", ") : "없음"}</p>
      <p class="profile-copy">알러지: ${profile.allergy}</p>
    `;
    profileGrid.appendChild(card);
  });

  renderPreferenceSummary();
}

function renderPreferenceSummary() {
  const summary = document.getElementById("preferenceSummary");
  summary.innerHTML = "";

  const allergySet = new Set();
  const avoidSet = new Set();
  const wantsCount = new Map();

  state.profiles.forEach((profile) => {
    if (profile.allergy && profile.allergy !== "없음") {
      allergySet.add(profile.allergy);
    }

    profile.avoids.forEach((item) => avoidSet.add(item));
    profile.wants.forEach((item) => wantsCount.set(item, (wantsCount.get(item) || 0) + 1));
  });

  const topWants = [...wantsCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([item]) => item);

  const summaryItems = [
    allergySet.size ? `알러지 주의: ${[...allergySet].join(", ")}` : "등록된 알러지 정보가 아직 없습니다.",
    avoidSet.size ? `기피 재료: ${[...avoidSet].join(", ")}` : "기피 음식 정보가 아직 없습니다.",
    topWants.length ? `이번 주 선호 메뉴 상위: ${topWants.join(", ")}` : "선호 메뉴 데이터가 아직 충분하지 않습니다.",
    `현재 익명 프로필 ${state.profiles.length}개가 등록되어 있습니다.`,
  ];

  summaryItems.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    summary.appendChild(li);
  });
}

function renderPods() {
  const podGrid = document.getElementById("podGrid");
  podGrid.innerHTML = "";

  state.pods.forEach((pod) => {
    const perPerson = getPerPerson(pod.totalAmount, pod.members);
    const paymentMarkup = pod.payments
      .map(
        (payment) => `
          <div class="settlement-row">
            <div>
              <strong>${payment.member}</strong>
              <p>${formatCurrency(perPerson)} 송금 대상</p>
            </div>
            <button class="${payment.state === "paid" ? "status-paid" : "status-pending"}" data-action="toggle-payment" data-pod-id="${pod.id}" data-member="${payment.member}">
              ${payment.state === "paid" ? "송금 완료" : "송금 대기"}
            </button>
          </div>
        `
      )
      .join("");

    const availableAliases = state.profiles.map((profile) => profile.alias).filter((alias) => !pod.members.includes(alias));
    const removableMembers = pod.members;
    const joinOptions = availableAliases.length
      ? availableAliases.map((alias) => `<option value="${alias}">${alias}</option>`).join("")
      : `<option value="">참여 가능한 멤버 없음</option>`;
    const leaveOptions = removableMembers.length
      ? removableMembers.map((alias) => `<option value="${alias}">${alias}</option>`).join("")
      : `<option value="">참여 중 멤버 없음</option>`;

    const card = document.createElement("article");
    card.className = "pod-card";
    card.innerHTML = `
      <div class="pod-top">
        <div>
          <h3>${pod.name}</h3>
          <p class="pod-copy">${pod.mealType} · 방장 ${pod.organizer}</p>
        </div>
        <div class="action-row">
          <span class="meta-tag">${pod.status}</span>
          <button class="action-button danger ghost" type="button" data-action="delete-pod" data-pod-id="${pod.id}">삭제</button>
        </div>
      </div>
      <p class="pod-copy">희망 조건: ${pod.wants}</p>
      <div class="member-list">
        ${pod.members.map((member) => `<span>${member}</span>`).join("")}
      </div>
      <div class="action-row">
        <select class="join-select" data-pod-id="${pod.id}">${joinOptions}</select>
        <button class="action-button primary" type="button" data-action="join-pod" data-pod-id="${pod.id}">팟 참여</button>
      </div>
      <div class="action-row">
        <select class="leave-select" data-pod-id="${pod.id}">${leaveOptions}</select>
        <button class="action-button" type="button" data-action="leave-pod" data-pod-id="${pod.id}">참여 취소</button>
      </div>
      <div class="action-row">
        <button class="action-button" type="button" data-action="mark-all-paid" data-pod-id="${pod.id}">전체 송금 완료</button>
        <button class="action-button" type="button" data-action="cycle-status" data-pod-id="${pod.id}">상태 변경</button>
      </div>
      <div class="settlement-box">
        <div class="settlement-top">
          <div>
            <p class="settlement-copy">총 금액</p>
            <strong>${formatCurrency(pod.totalAmount)}</strong>
          </div>
          <div>
            <p class="settlement-copy">1인 금액</p>
            <strong>${formatCurrency(perPerson)}</strong>
          </div>
        </div>
        <p class="settlement-copy">정산 마감: ${pod.paymentDue}</p>
        <div class="pill-wrap">
          <span class="pill">참여 인원 ${pod.members.length}명</span>
          <span class="pill">미송금 ${pod.payments.filter((payment) => payment.state === "pending").length}명</span>
        </div>
        <div class="settlement-list">${paymentMarkup}</div>
      </div>
    `;

    podGrid.appendChild(card);
  });
}

function renderDashboard() {
  populateSelects();
  renderLegend();
  renderCalendar();
  renderProfiles();
  renderPods();
  renderMetrics();
}

function renderMetrics() {
  const mealCount = state.weekMeals.reduce((sum, day) => sum + day.meals.length, 0);
  document.getElementById("mealCount").textContent = String(mealCount);
  document.getElementById("memberCount").textContent = String(state.profiles.length);
  document.getElementById("podCount").textContent = String(state.pods.length);
}

async function persistState() {
  saveLocalState();

  if (remoteStore && !suppressRemoteSave) {
    try {
      await remoteStore.save(state);
      setStorageStatus("remote", "Firebase 공용 저장 사용 중");
    } catch {
      setStorageStatus("error", "Firebase 저장 실패, 현재 브라우저에만 저장됨");
    }
  }
}

async function updateState(mutator) {
  mutator();
  renderDashboard();
  await persistState();
}

async function handleMealSubmit(event) {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const selectedDay = formData.get("day");

  await updateState(() => {
    const dayEntry = state.weekMeals.find((day) => day.day === selectedDay);
    if (!dayEntry) {
      return;
    }

    dayEntry.date = String(formData.get("date")).trim();
    dayEntry.meals.push({
      id: createId(),
      title: String(formData.get("title")).trim(),
      category: String(formData.get("category")).trim(),
      time: String(formData.get("time")).trim(),
      location: String(formData.get("location")).trim(),
      members: Number(formData.get("members")),
    });
  });

  event.currentTarget.reset();
  populateSelects();
}

async function handleProfileSubmit(event) {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);

  await updateState(() => {
    state.profiles.unshift({
      id: createId(),
      alias: String(formData.get("alias")).trim(),
      role: String(formData.get("role")).trim(),
      wants: splitList(String(formData.get("wants")).trim()),
      avoids: splitList(String(formData.get("avoids")).trim()),
      allergy: String(formData.get("allergy")).trim(),
      note: String(formData.get("note")).trim(),
    });
  });

  event.currentTarget.reset();
}

async function handlePodSubmit(event) {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const organizer = String(formData.get("organizer")).trim();
  const members = splitList(String(formData.get("members")).trim());

  await updateState(() => {
    state.pods.unshift({
      id: createId(),
      name: String(formData.get("name")).trim(),
      mealType: String(formData.get("mealType")).trim(),
      organizer,
      status: String(formData.get("status")).trim(),
      wants: String(formData.get("wants")).trim(),
      members,
      totalAmount: Number(formData.get("totalAmount")),
      paymentDue: String(formData.get("paymentDue")).trim(),
      payments: members.map((member) => ({ member, state: member === organizer ? "paid" : "pending" })),
    });
  });

  event.currentTarget.reset();
}

async function joinPod(podId) {
  const select = document.querySelector(`.join-select[data-pod-id="${podId}"]`);
  if (!select || !select.value) {
    return;
  }

  await updateState(() => {
    const pod = state.pods.find((item) => item.id === podId);
    if (!pod || pod.members.includes(select.value)) {
      return;
    }

    pod.members.push(select.value);
    pod.payments.push({ member: select.value, state: "pending" });
  });
}

async function leavePod(podId) {
  const select = document.querySelector(`.leave-select[data-pod-id="${podId}"]`);
  if (!select || !select.value) {
    return;
  }

  await updateState(() => {
    const pod = state.pods.find((item) => item.id === podId);
    if (!pod) {
      return;
    }

    pod.members = pod.members.filter((member) => member !== select.value);
    pod.payments = pod.payments.filter((payment) => payment.member !== select.value);
  });
}

async function togglePayment(podId, memberName) {
  await updateState(() => {
    const pod = state.pods.find((item) => item.id === podId);
    if (!pod) {
      return;
    }

    const payment = pod.payments.find((item) => item.member === memberName);
    if (!payment) {
      return;
    }

    payment.state = payment.state === "paid" ? "pending" : "paid";
  });
}

async function markAllPaid(podId) {
  await updateState(() => {
    const pod = state.pods.find((item) => item.id === podId);
    if (!pod) {
      return;
    }

    pod.payments.forEach((payment) => {
      payment.state = "paid";
    });
    pod.status = "정산 완료";
  });
}

async function cycleStatus(podId) {
  const statuses = ["모집중", "모집 마감", "정산 진행중", "정산 완료"];

  await updateState(() => {
    const pod = state.pods.find((item) => item.id === podId);
    if (!pod) {
      return;
    }

    const currentIndex = statuses.indexOf(pod.status);
    pod.status = statuses[(currentIndex + 1 + statuses.length) % statuses.length];
  });
}

async function deleteMeal(dayName, mealId) {
  await updateState(() => {
    const day = state.weekMeals.find((item) => item.day === dayName);
    if (!day) {
      return;
    }

    day.meals = day.meals.filter((meal) => meal.id !== mealId);
  });
}

async function deleteProfile(profileId) {
  await updateState(() => {
    const profile = state.profiles.find((item) => item.id === profileId);
    if (!profile) {
      return;
    }

    state.profiles = state.profiles.filter((item) => item.id !== profileId);
    state.pods = state.pods.map((pod) => ({
      ...pod,
      members: pod.members.filter((member) => member !== profile.alias),
      payments: pod.payments.filter((payment) => payment.member !== profile.alias),
    }));
  });
}

async function deletePod(podId) {
  await updateState(() => {
    state.pods = state.pods.filter((item) => item.id !== podId);
  });
}

async function handlePodActions(event) {
  const trigger = event.target.closest("[data-action]");
  if (!trigger) {
    return;
  }

  const { action, podId, member } = trigger.dataset;

  if (action === "join-pod") {
    await joinPod(podId);
  }

  if (action === "leave-pod") {
    await leavePod(podId);
  }

  if (action === "toggle-payment") {
    await togglePayment(podId, member);
  }

  if (action === "mark-all-paid") {
    await markAllPaid(podId);
  }

  if (action === "cycle-status") {
    await cycleStatus(podId);
  }

  if (action === "delete-pod") {
    await deletePod(podId);
  }
}

async function handleCalendarActions(event) {
  const trigger = event.target.closest("[data-action='delete-meal']");
  if (!trigger) {
    return;
  }

  await deleteMeal(trigger.dataset.day, trigger.dataset.mealId);
}

async function handleProfileActions(event) {
  const trigger = event.target.closest("[data-action='delete-profile']");
  if (!trigger) {
    return;
  }

  await deleteProfile(trigger.dataset.profileId);
}

async function initRemoteSync() {
  if (!isFirebaseConfigured()) {
    setStorageStatus("local", "로컬 저장 모드, 이 브라우저에서만 보임");
    renderDashboard();
    saveLocalState();
    return;
  }

  try {
    remoteStore = await createRemoteStore();
    if (!remoteStore) {
      setStorageStatus("local", "로컬 저장 모드, 이 브라우저에서만 보임");
      renderDashboard();
      saveLocalState();
      return;
    }

    await remoteStore.ensureSeed();
    setStorageStatus("remote", "Firebase 공용 저장 연결됨");

    remoteStore.subscribe((remoteState) => {
      suppressRemoteSave = true;
      state = remoteState;
      renderDashboard();
      saveLocalState();
      setStorageStatus("remote", "Firebase 공용 저장 사용 중");
      suppressRemoteSave = false;
    });
  } catch {
    remoteStore = null;
    setStorageStatus("error", "Firebase 연결 실패, 로컬 저장 모드로 전환됨");
    renderDashboard();
    saveLocalState();
  }
}

async function init() {
  renderDashboard();

  document.getElementById("mealForm").addEventListener("submit", handleMealSubmit);
  document.getElementById("profileForm").addEventListener("submit", handleProfileSubmit);
  document.getElementById("podForm").addEventListener("submit", handlePodSubmit);
  document.getElementById("podGrid").addEventListener("click", handlePodActions);
  document.getElementById("calendarGrid").addEventListener("click", handleCalendarActions);
  document.getElementById("profileGrid").addEventListener("click", handleProfileActions);

  await initRemoteSync();
}

init();
