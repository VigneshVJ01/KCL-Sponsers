const SUPABASE_CONFIG = {
  projectUrl: "https://xkbxgggepfzriqxdojai.supabase.co",
  publishableKey: "sb_publishable_thjIexaoxHflv0MPfKScPQ_viSAqTVW"
};

const SPONSOR_TYPES = ["Cash", "In-kind", "Service"];
const SPONSOR_COLUMNS = "id,name,contact_person,phone,sponsor_type,amount,details,received_on,status,payment_mode,logo,note,created_at";
const SPENDING_COLUMNS = "id,spent_on,spent_time,category,description,vendor,amount,paid_by,payment_mode,bill_photo,note,created_at";
const SPENDING_CATEGORIES = [
  "Ground and pitch", "Trophies and medals", "Jerseys and printing",
  "Posters and banners", "Food and refreshments", "Umpires and scorers",
  "Equipment (balls, stumps)", "Prizes", "Entertainment and games",
  "Transport", "Sound and lights", "Miscellaneous"
];
const sbClient = window.supabase?.createClient
  ? window.supabase.createClient(SUPABASE_CONFIG.projectUrl, SUPABASE_CONFIG.publishableKey)
  : null;
const state = { sponsors: [], spendings: [], loading: true, error: "", editing: null, categoryMode: "all", toastTimer: null };
const $ = (selector) => document.querySelector(selector);
const amountValue = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
};
const money = (value) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0
}).format(amountValue(value));
const paymentMode = (value) => {
  const mode = String(value ?? "").trim().toLowerCase();
  return mode === "cash" ? "Cash" : mode === "upi" ? "UPI" : "";
};
const isReceived = (sponsor) => String(sponsor.status ?? "").trim().toLowerCase() === "received";
const isCashSponsor = (sponsor) => String(sponsor.sponsor_type ?? "").trim().toLowerCase() === "cash";
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const safeImage = (value) => typeof value === "string" && /^data:image\/(?:jpeg|png|webp);base64,/i.test(value) ? value : "";
const dateLabel = (value) => {
  if (!value) return "Date not set";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? escapeHTML(value) : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const currentTime = () => {
  const date = new Date();
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
};
const spendingDateLabel = (dateValue, timeValue) => {
  const date = dateLabel(dateValue);
  const match = String(timeValue ?? "").match(/^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!match) return date;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return date;
  const time = new Date(2000, 0, 1, hours, minutes).toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", hour12: true
  });
  return `${date}, ${time}`;
};

function getCashUpiTotals() {
  const cashSponsors = state.sponsors.filter((row) => isReceived(row) && isCashSponsor(row));
  const received = state.sponsors.filter(isReceived).reduce((sum, row) => sum + amountValue(row.amount), 0);
  const upiSponsored = cashSponsors.filter((row) => paymentMode(row.payment_mode) === "UPI")
    .reduce((sum, row) => sum + amountValue(row.amount), 0);
  const cashSponsored = cashSponsors.filter((row) => paymentMode(row.payment_mode) === "Cash")
    .reduce((sum, row) => sum + amountValue(row.amount), 0);
  const upiSpent = state.spendings.filter((row) => paymentMode(row.payment_mode) === "UPI")
    .reduce((sum, row) => sum + amountValue(row.amount), 0);
  const cashSpent = state.spendings.filter((row) => paymentMode(row.payment_mode) === "Cash")
    .reduce((sum, row) => sum + amountValue(row.amount), 0);
  const spent = state.spendings.reduce((sum, row) => sum + amountValue(row.amount), 0);
  const promised = state.sponsors.filter((row) => String(row.status ?? "").trim().toLowerCase() === "promised")
    .reduce((sum, row) => sum + amountValue(row.amount), 0);
  const missingModes = state.sponsors.filter((row) => !paymentMode(row.payment_mode)).length
    + state.spendings.filter((row) => !paymentMode(row.payment_mode)).length;
  const upiLeft = upiSponsored - upiSpent;
  const cashLeft = cashSponsored - cashSpent;
  return {
    received, promised, spent, upiSponsored, cashSponsored,
    upiLeft, cashLeft,
    balance: upiLeft + cashLeft,
    missingModes
  };
}
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => toast.classList.remove("show"), 3200);
}

function paymentModeChip(value) {
  const mode = paymentMode(value);
  return `<span class="chip payment-mode ${mode ? `mode-${mode.toLowerCase()}` : "mode-unset"}">${mode || "Not set"}</span>`;
}

function setTab(tab, updateHash = true) {
  const selected = tab === "spendings" ? "spendings" : "sponsors";
  $("#sponsors-panel").classList.toggle("hidden", selected !== "sponsors");
  $("#spendings-panel").classList.toggle("hidden", selected !== "spendings");
  document.querySelectorAll(".tab-button").forEach((button) => {
    const active = button.dataset.tab === selected;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  if (updateHash && location.hash !== `#${selected}`) history.replaceState(null, "", `#${selected}`);
}

function updateSummary() {
  const totals = getCashUpiTotals();
  $("#summary-upi-sponsored").textContent = money(totals.upiSponsored);
  $("#summary-cash-sponsored").textContent = money(totals.cashSponsored);
  $("#summary-upi-left").textContent = money(totals.upiLeft);
  $("#summary-cash-left").textContent = money(totals.cashLeft);
  $("#summary-upi-left").classList.toggle("negative", totals.upiLeft < 0);
  $("#summary-cash-left").classList.toggle("negative", totals.cashLeft < 0);
  $("#upi-overspent").classList.toggle("hidden", totals.upiLeft >= 0);
  $("#cash-overspent").classList.toggle("hidden", totals.cashLeft >= 0);
  $("#summary-received").textContent = money(totals.received);
  $("#summary-promised").textContent = money(totals.promised);
  $("#summary-spent").textContent = money(totals.spent);
  const balance = $("#summary-balance");
  balance.textContent = money(totals.balance);
  balance.classList.toggle("positive", totals.balance >= 0);
  balance.classList.toggle("negative", totals.balance < 0);
  $("#missing-mode-count").textContent = totals.missingModes;
  $("#missing-mode-note").classList.toggle("hidden", totals.missingModes === 0);
}

function showLoading() {
  const skeletons = '<div class="sponsor-grid"><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div></div>';
  $("#sponsors-content").innerHTML = skeletons;
  $("#spendings-content").innerHTML = skeletons;
}

function showError(message) {
  state.error = message;
  const content = `<div class="error-state"><strong>Couldn't load the tracker</strong><p>${escapeHTML(message)}</p><button class="button button-primary" type="button" data-action="retry">Retry</button></div>`;
  $("#sponsors-content").innerHTML = content;
  $("#spendings-content").innerHTML = content;
}

async function loadData() {
  state.loading = true;
  state.error = "";
  showLoading();
  try {
    if (!sbClient) throw new Error("The Supabase library did not load. Check your connection and retry.");
    const [sponsorsResult, spendingsResult] = await Promise.all([
      sbClient.from("sponsors").select(SPONSOR_COLUMNS),
      sbClient.from("spendings").select(SPENDING_COLUMNS)
        .order("spent_on", { ascending: false, nullsFirst: false })
        .order("spent_time", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false, nullsFirst: false })
    ]);
    if (sponsorsResult.error || spendingsResult.error) {
      state.loading = false;
      showError(sponsorsResult.error?.message || spendingsResult.error?.message || "A Supabase request failed.");
      return;
    }
    state.sponsors = sponsorsResult.data || [];
    state.spendings = spendingsResult.data || [];
    state.loading = false;
    updateSummary();
    renderSponsors();
    renderSpendings();
  } catch (error) {
    state.loading = false;
    showError(error.message || "A Supabase request failed.");
  }
}

function filteredSponsors() {
  const query = $("#sponsor-search").value.trim().toLocaleLowerCase();
  const type = $("#sponsor-type-filter").value;
  const status = $("#sponsor-status-filter").value.toLocaleLowerCase();
  const mode = $("#sponsor-payment-filter").value;
  const rows = state.sponsors.filter((row) => {
    const text = [row.name, row.contact_person, row.phone, row.sponsor_type, row.details, row.payment_mode, row.note].join(" ").toLocaleLowerCase();
    const rowMode = paymentMode(row.payment_mode);
    return (!query || text.includes(query))
      && (!type || row.sponsor_type === type)
      && (!status || String(row.status ?? "").trim().toLowerCase() === status)
      && (!mode || (mode === "unset" ? !rowMode : rowMode === mode));
  });
  rows.sort((a, b) => $("#sponsor-sort").value === "largest"
    ? amountValue(b.amount) - amountValue(a.amount)
    : new Date(b.received_on || b.created_at || 0) - new Date(a.received_on || a.created_at || 0));
  return rows;
}

function renderSponsorCard(row) {
  const logo = safeImage(row.logo);
  const initials = escapeHTML(String(row.name || "?").trim().slice(0, 2).toUpperCase());
  const received = isReceived(row);
  const status = received ? "received" : "promised";
  const type = SPONSOR_TYPES.includes(row.sponsor_type) ? row.sponsor_type : "Other";
  const statusLabel = received ? "Received" : "Promised";
  const nonCashNotice = isCashSponsor(row) ? "" : `<p class="record-detail noncash-note">Non-cash sponsorship · excluded from Cash/UPI totals</p>`;
  const contact = row.contact_person ? `<p class="sponsor-meta">Contact: ${escapeHTML(row.contact_person)}</p>` : "";
  const phone = row.phone ? `<a class="sponsor-meta" href="tel:${escapeHTML(String(row.phone).replace(/[^\d+*#]/g, ""))}">${escapeHTML(row.phone)}</a>` : "";
  const details = row.details ? `<p class="record-detail">${escapeHTML(row.details)}</p>` : "";
  const note = row.note ? `<p class="record-detail">${escapeHTML(row.note)}</p>` : "";
  const actions = `<div class="record-controls"><button class="text-button" type="button" data-action="edit-sponsor" data-id="${escapeHTML(row.id)}">Edit</button><button class="text-button delete" type="button" data-action="delete-sponsor" data-id="${escapeHTML(row.id)}">Delete</button></div>`;
  return `<article class="sponsor-card">
    <div class="sponsor-top"><div class="logo-tile">${logo ? `<img src="${logo}" alt="">` : initials}</div><div class="sponsor-name"><h3>${escapeHTML(row.name)}</h3>${contact}${phone}</div></div>
    <div class="chip-row"><span class="chip">${escapeHTML(type)}</span><span class="chip ${status}">${statusLabel}</span>${paymentModeChip(row.payment_mode)}</div>
    <p class="sponsor-amount">${money(row.amount)}</p>${nonCashNotice}${details}${note}
    <div class="record-footer"><span class="record-date">${dateLabel(row.received_on)}</span>${actions}</div>
  </article>`;
}

function renderSponsors() {
  if (state.loading || state.error) return;
  const rows = filteredSponsors();
  const content = $("#sponsors-content");
  content.classList.toggle("sponsors-wall", $("#wall-toggle").checked);
  if (!state.sponsors.length) {
    content.innerHTML = `<div class="empty-state"><strong>No sponsors added yet</strong><p>Supporters will appear here when they're added.</p></div>`;
  } else if (!rows.length) {
    content.innerHTML = `<div class="empty-state"><strong>No matching sponsors</strong><p>Try changing your search or filters.</p></div>`;
  } else {
    content.innerHTML = `<div class="sponsor-grid">${rows.map(renderSponsorCard).join("")}</div>`;
  }
  const received = rows.filter(isReceived).reduce((sum, item) => sum + amountValue(item.amount), 0);
  $("#sponsors-totals").innerHTML = `<span>${rows.length} sponsor${rows.length === 1 ? "" : "s"}</span><strong>${money(received)} received in filtered results</strong>`;
}

function filteredSpendings({ applyPaymentFilter = true } = {}) {
  const query = $("#spending-search").value.trim().toLocaleLowerCase();
  const category = $("#spending-category-filter").value;
  const mode = $("#spending-payment-filter").value;
  const from = $("#date-from").value;
  const to = $("#date-to").value;
  const rows = state.spendings.filter((row) => {
    const date = String(row.spent_on || "").slice(0, 10);
    const text = [row.category, row.description, row.vendor, row.paid_by, row.payment_mode, row.note].join(" ").toLocaleLowerCase();
    const rowMode = paymentMode(row.payment_mode);
    return (!query || text.includes(query))
      && (!category || row.category === category)
      && (!from || date >= from)
      && (!to || date <= to)
      && (!applyPaymentFilter || !mode || (mode === "unset" ? !rowMode : rowMode === mode));
  });
  const sort = $("#spending-sort").value;
  const compareNewest = (a, b) => {
    const dateOrder = String(b.spent_on || "").slice(0, 10).localeCompare(String(a.spent_on || "").slice(0, 10));
    if (dateOrder) return dateOrder;
    const aTime = String(a.spent_time || "");
    const bTime = String(b.spent_time || "");
    if (aTime !== bTime) {
      if (!aTime) return 1;
      if (!bTime) return -1;
      const timeOrder = bTime.localeCompare(aTime);
      if (timeOrder) return timeOrder;
    }
    return String(b.created_at || "").localeCompare(String(a.created_at || ""));
  };
  rows.sort((a, b) => sort === "largest"
    ? amountValue(b.amount) - amountValue(a.amount) || compareNewest(a, b)
    : sort === "oldest" ? -compareNewest(a, b) : compareNewest(a, b));
  return rows;
}

function renderSpendingCard(row) {
  const photo = safeImage(row.bill_photo);
  const bill = photo ? `<img class="bill-thumb" src="${photo}" alt="Bill photo for ${escapeHTML(row.description)}" data-action="open-image" data-image="${escapeHTML(photo)}">` : "";
  const details = [row.vendor && `Vendor: ${escapeHTML(row.vendor)}`, row.paid_by && `Paid by: ${escapeHTML(row.paid_by)}`, row.note && `Note: ${escapeHTML(row.note)}`].filter(Boolean).join(" · ");
  const actions = `<div class="record-controls"><button class="text-button" type="button" data-action="edit-spending" data-id="${escapeHTML(row.id)}">Edit</button><button class="text-button delete" type="button" data-action="delete-spending" data-id="${escapeHTML(row.id)}">Delete</button></div>`;
  return `<article class="spending-card">
    <span class="spending-date">${spendingDateLabel(row.spent_on, row.spent_time)}</span>
    <div><div class="spending-tags"><span class="spending-category">${escapeHTML(row.category || "Other")}</span>${paymentModeChip(row.payment_mode)}</div><h3>${escapeHTML(row.description)}</h3></div>
    <div class="spending-description">${details || "—"}</div>
    <strong class="spending-amount">${money(row.amount)}</strong>
    <div class="spending-actions">${bill}${actions}</div>
  </article>`;
}

function renderCategoryChart(rows) {
  const totals = new Map();
  const selectedRows = state.categoryMode === "all" ? rows : rows.filter((row) => paymentMode(row.payment_mode) === state.categoryMode);
  selectedRows.forEach((row) => totals.set(row.category || "Other", (totals.get(row.category || "Other") || 0) + amountValue(row.amount)));
  const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0);
  $("#category-total").textContent = `${money(total)} total`;
  const entries = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  $("#category-chart").innerHTML = entries.length ? entries.map(([category, amount]) => {
    const percentage = total > 0 ? (amount / total * 100) : 0;
    return `<div class="category-row"><span class="category-label">${escapeHTML(category)}</span><div class="bar-track" role="img" aria-label="${escapeHTML(category)}: ${percentage.toFixed(1)}%"><div class="bar-fill" style="width:${percentage.toFixed(2)}%"></div></div><span class="category-value">${money(amount)} · ${percentage.toFixed(1)}%</span></div>`;
  }).join("") : `<div class="empty-state"><p>No spending categories to show yet.</p></div>`;
}

function renderSpendings() {
  if (state.loading || state.error) return;
  const rows = filteredSpendings();
  $("#spendings-content").innerHTML = !state.spendings.length
    ? `<div class="empty-state"><strong>No spendings added yet</strong><p>Expenses will appear here when they're recorded.</p></div>`
    : !rows.length
      ? `<div class="empty-state"><strong>No matching spendings</strong><p>Try changing your search, category or date range.</p></div>`
      : `<div class="spending-list">${rows.map(renderSpendingCard).join("")}</div>`;
  const total = rows.reduce((sum, row) => sum + amountValue(row.amount), 0);
  $("#spendings-totals").innerHTML = `<span>${rows.length} spending${rows.length === 1 ? "" : "s"} in filtered results</span><strong>Filtered total: ${money(total)}</strong>`;
  renderCategoryChart(filteredSpendings({ applyPaymentFilter: false }));
}

function populateCategoryFilter() {
  const select = $("#spending-category-filter");
  const categories = [...new Set([...SPENDING_CATEGORIES, "Other", ...state.spendings.map((row) => row.category).filter(Boolean)])];
  select.innerHTML = '<option value="">All categories</option>' + categories.map((item) => `<option value="${escapeHTML(item)}">${escapeHTML(item)}</option>`).join("");
}

function makeSponsorFields(row = {}) {
  const options = (values, selected) => values.map((value) => `<option value="${escapeHTML(value)}" ${value === selected ? "selected" : ""}>${escapeHTML(value)}</option>`).join("");
  return `
    <label>Name *<input name="name" required maxlength="160" value="${escapeHTML(row.name)}"></label>
    <label>Contact person<input name="contact_person" maxlength="160" value="${escapeHTML(row.contact_person)}"></label>
    <label>Phone<input name="phone" type="tel" maxlength="40" value="${escapeHTML(row.phone)}"></label>
    <label>Type<select name="sponsor_type">${options(SPONSOR_TYPES, row.sponsor_type || "Cash")}</select></label>
    <label>Amount (₹)<input name="amount" type="number" min="0" step="0.01" value="${escapeHTML(row.amount ?? 0)}"></label>
    <label>Date<input name="received_on" type="date" required value="${escapeHTML(row.received_on || today())}"></label>
    <label>Status<select name="status">${options(["Received", "Promised"], row.status || "Received")}</select></label>
    <label>Payment mode<select name="payment_mode" required><option value="" disabled ${paymentMode(row.payment_mode) ? "" : "selected"}>Choose payment mode</option><option value="Cash" ${paymentMode(row.payment_mode) === "Cash" ? "selected" : ""}>Cash</option><option value="UPI" ${paymentMode(row.payment_mode) === "UPI" ? "selected" : ""}>UPI</option></select></label>
    <label class="wide">What they gave<input name="details" maxlength="240" placeholder="For in-kind or service sponsorship" value="${escapeHTML(row.details)}"></label>
    <label class="wide">Logo upload<input name="logo_file" type="file" accept="image/*"><span class="form-help">Image is compressed to 400px JPEG before saving. Leave blank to keep the current logo.</span></label>
    <label class="wide">Note<textarea name="note" maxlength="1000">${escapeHTML(row.note)}</textarea></label>`;
}

function makeSpendingFields(row = {}) {
  const currentCategory = row.category || SPENDING_CATEGORIES[0];
  const categories = [...SPENDING_CATEGORIES, "Other"];
  if (!categories.includes(currentCategory)) categories.push(currentCategory);
  const options = (values, selected) => values.map((value) => `<option value="${escapeHTML(value)}" ${value === selected ? "selected" : ""}>${escapeHTML(value)}</option>`).join("");
  return `
    <label>Date<input name="spent_on" type="date" required value="${escapeHTML(row.spent_on || today())}"></label>
    <label>Time<input name="spent_time" type="time" value="${escapeHTML(row.spent_time ? String(row.spent_time).slice(0, 5) : row.id ? "" : currentTime())}"></label>
    <label>Category<select name="category">${options(categories, currentCategory)}</select></label>
    <label class="wide">Description *<input name="description" required maxlength="240" value="${escapeHTML(row.description)}"></label>
    <label>Vendor<input name="vendor" maxlength="160" value="${escapeHTML(row.vendor)}"></label>
    <label>Amount (₹) *<input name="amount" type="number" min="0.01" step="0.01" required value="${escapeHTML(row.amount ?? "")}"></label>
    <label>Paid by<input name="paid_by" maxlength="160" value="${escapeHTML(row.paid_by)}"></label>
    <label>Payment mode<select name="payment_mode" required><option value="" disabled ${paymentMode(row.payment_mode) ? "" : "selected"}>Choose payment mode</option><option value="Cash" ${paymentMode(row.payment_mode) === "Cash" ? "selected" : ""}>Cash</option><option value="UPI" ${paymentMode(row.payment_mode) === "UPI" ? "selected" : ""}>UPI</option></select></label>
    <label class="wide">Bill photo<input name="bill_file" type="file" accept="image/*"><span class="form-help">Image is compressed to 800px JPEG before saving. Leave blank to keep the current bill photo.</span></label>
    <label class="wide">Note<textarea name="note" maxlength="1000">${escapeHTML(row.note)}</textarea></label>`;
}

function openRecordDialog(kind, row = null) {
  state.editing = row ? { kind, id: row.id } : { kind, id: null };
  $("#form-title").textContent = `${row ? "Edit" : "Add"} ${kind === "sponsor" ? "sponsor" : "spending"}`;
  $("#form-fields").innerHTML = kind === "sponsor" ? makeSponsorFields(row || {}) : makeSpendingFields(row || {});
  $("#form-error").classList.add("hidden");
  $("#save-record").disabled = false;
  $("#record-dialog").showModal();
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
}

async function compressImage(file, maxSize, quality) {
  if (!file) return null;
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  const source = await readFileAsDataURL(file);
  const image = new Image();
  image.src = source;
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error("That image could not be opened."));
  });
  const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image compression is not supported in this browser.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

async function saveRecord(event) {
  event.preventDefault();
  if (!state.editing) return;
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const kind = state.editing.kind;
  const data = Object.fromEntries(new FormData(form).entries());
  const payload = {};
  const fields = kind === "sponsor"
    ? ["name", "contact_person", "phone", "sponsor_type", "amount", "details", "received_on", "status", "payment_mode", "note"]
    : ["spent_on", "spent_time", "category", "description", "vendor", "amount", "paid_by", "payment_mode", "note"];
  fields.forEach((field) => {
    const value = String(data[field] ?? "").trim();
    payload[field] = field === "amount"
      ? (value === "" && kind === "sponsor" ? 0 : Number(value))
      : value || null;
  });
  if (kind === "spending") payload.spent_time = `${payload.spent_time || currentTime()}:00`;
  if (kind === "sponsor" && !payload.name) {
    showFormError("Enter a sponsor name.");
    return;
  }
  if (kind === "spending" && (!(payload.amount > 0) || !payload.description)) {
    showFormError("Enter a description and an amount greater than zero.");
    return;
  }
  const fileKey = kind === "sponsor" ? "logo_file" : "bill_file";
  const imageKey = kind === "sponsor" ? "logo" : "bill_photo";
  const imageFile = data[fileKey];
  const existing = state.editing.id ? (kind === "sponsor" ? state.sponsors : state.spendings).find((row) => row.id === state.editing.id) : null;
  $("#save-record").disabled = true;
  try {
    if (imageFile instanceof File && imageFile.size) payload[imageKey] = await compressImage(imageFile, kind === "sponsor" ? 400 : 800, kind === "sponsor" ? 0.8 : 0.7);
    else if (existing?.[imageKey]) payload[imageKey] = existing[imageKey];
    const table = kind === "sponsor" ? "sponsors" : "spendings";
    const result = state.editing.id
      ? await sbClient.from(table).update(payload).eq("id", state.editing.id)
      : await sbClient.from(table).insert(payload);
    if (result.error) throw result.error;
    $("#record-dialog").close();
    showToast(`${kind === "sponsor" ? "Sponsor" : "Spending"} saved.`);
    await loadData();
  } catch (error) {
    showFormError(error instanceof Error ? error.message : error?.message || String(error));
  } finally {
    $("#save-record").disabled = false;
  }
}

function showFormError(message) {
  $("#form-error").textContent = message;
  $("#form-error").classList.remove("hidden");
}

async function deleteRecord(kind, id) {
  const label = kind === "sponsor" ? "this sponsor" : "this spending";
  if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
  const result = await sbClient.from(kind === "sponsor" ? "sponsors" : "spendings").delete().eq("id", id);
  if (result.error) {
    showToast(`Delete failed: ${result.error.message}`);
    return;
  }
  showToast("Record deleted.");
  await loadData();
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCSV(kind) {
  const rows = kind === "sponsor" ? filteredSponsors() : filteredSpendings();
  const columns = kind === "sponsor"
    ? [["Name", "name"], ["Contact person", "contact_person"], ["Phone", "phone"], ["Type", "sponsor_type"], ["Amount", "amount"], ["What they gave", "details"], ["Date", "received_on"], ["Status", "status"], ["Payment mode", "payment_mode"], ["Note", "note"]]
    : [["Date", "spent_on"], ["Time", "spent_time"], ["Category", "category"], ["Description", "description"], ["Vendor", "vendor"], ["Amount", "amount"], ["Paid by", "paid_by"], ["Payment mode", "payment_mode"], ["Note", "note"]];
  const totals = getCashUpiTotals();
  const summaryRows = [
    [],
    ["Financial summary"],
    ["Amount Sponsored to UPI (Account)", money(totals.upiSponsored)],
    ["Amount Left in UPI (Account)", money(totals.upiLeft)],
    ["Amount Sponsored as Cash", money(totals.cashSponsored)],
    ["Amount Left as Cash", money(totals.cashLeft)]
  ];
  const exportRows = [
    columns.map(([label]) => label),
    ...rows.map((row) => columns.map(([, field]) => row[field])),
    ...summaryRows
  ];
  const csv = exportRows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  link.download = `kcl-${kind === "sponsor" ? "sponsors" : "spendings"}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function handleContentClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === "retry") loadData();
  if (action === "edit-sponsor") openRecordDialog("sponsor", state.sponsors.find((row) => String(row.id) === id));
  if (action === "edit-spending") openRecordDialog("spending", state.spendings.find((row) => String(row.id) === id));
  if (action === "delete-sponsor") deleteRecord("sponsor", id);
  if (action === "delete-spending") deleteRecord("spending", id);
  if (action === "open-image") {
    const image = safeImage(button.dataset.image);
    if (image) {
      $("#full-image").src = image;
      $("#image-dialog").showModal();
    }
  }
}

function attachEvents() {
  document.querySelectorAll(".tab-button").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
  window.addEventListener("hashchange", () => setTab(location.hash.slice(1), false));
  ["sponsor-search", "sponsor-type-filter", "sponsor-status-filter", "sponsor-sort", "wall-toggle"].forEach((id) => {
    $(`#${id}`).addEventListener(id === "sponsor-search" ? "input" : "change", renderSponsors);
  });
  ["spending-search", "spending-category-filter", "date-from", "date-to", "spending-sort"].forEach((id) => {
    $(`#${id}`).addEventListener(id === "spending-search" ? "input" : "change", renderSpendings);
  });
  $("#sponsors-content").addEventListener("click", handleContentClick);
  $("#spendings-content").addEventListener("click", handleContentClick);
  $("#sponsors-csv").addEventListener("click", () => downloadCSV("sponsor"));
  $("#spendings-csv").addEventListener("click", () => downloadCSV("spending"));
  document.querySelectorAll(".print-button").forEach((button) => button.addEventListener("click", () => window.print()));
  ["sponsor-payment-filter", "spending-payment-filter"].forEach((id) => {
    $(`#${id}`).addEventListener("change", () => {
      renderSponsors();
      renderSpendings();
    });
  });
  document.querySelectorAll(".category-mode-button").forEach((button) => button.addEventListener("click", () => {
    state.categoryMode = button.dataset.categoryMode;
    document.querySelectorAll(".category-mode-button").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    renderCategoryChart(filteredSpendings({ applyPaymentFilter: false }));
  }));
  $("#filter-missing-modes").addEventListener("click", (event) => {
    event.preventDefault();
    $("#sponsor-payment-filter").value = "unset";
    $("#spending-payment-filter").value = "unset";
    setTab("sponsors");
    renderSponsors();
    renderSpendings();
  });
  $("#add-sponsor").addEventListener("click", () => openRecordDialog("sponsor"));
  $("#add-spending").addEventListener("click", () => openRecordDialog("spending"));
  $("#record-form").addEventListener("submit", saveRecord);
  $("#close-dialog").addEventListener("click", () => $("#record-dialog").close());
  $("#cancel-form").addEventListener("click", () => $("#record-dialog").close());
  $("#close-image").addEventListener("click", () => $("#image-dialog").close());
}

async function init() {
  attachEvents();
  setTab(location.hash.slice(1), false);
  if (!sbClient) {
    state.loading = false;
    showError("The Supabase library did not load. Check your connection and retry.");
    return;
  }
  populateCategoryFilter();
  await loadData();
  populateCategoryFilter();
  renderSpendings();
}

init();
