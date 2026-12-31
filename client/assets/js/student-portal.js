import { money, date, escapeHTML } from "./ui.js";
import { createReceiptModel, renderReceiptHTML, generateReceiptPDF } from "./receipt.js";

const content = document.querySelector("#studentContent"),
  side = document.querySelector("#studentSide"),
  menuButton = document.querySelector("#studentMenu"),
  backdrop = document.querySelector("#studentBackdrop"),
  drawerClose = document.querySelector("#studentDrawerClose");
let me, lastFocus;
const csrf = () =>
  document.cookie
    .split("; ")
    .find((row) => row.startsWith("student_csrf="))
    ?.split("=")
    .slice(1)
    .join("=") || "";
async function api(path, { method = "GET", body } = {}) {
  const response = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(method !== "GET" ? { "X-CSRF-Token": decodeURIComponent(csrf()) } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
    result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) location.href = "/student/login.html";
    throw new Error(result?.message || "Request failed.");
  }
  return result.data;
}
const badge = (value) => `<span class="student-badge ${String(value).toLowerCase().replaceAll(" ", "-")}">${escapeHTML(value)}</span>`;
const hero = (title, subtitle) =>
  `<section class="student-hero"><div><small class="student-private">PRIVATE STUDENT PORTAL</small><h1>${escapeHTML(title)}</h1><p>${escapeHTML(subtitle)}</p></div></section>`;
const empty = (title, text) => `<div class="student-empty-state"><span aria-hidden="true">◇</span><h3>${escapeHTML(title)}</h3><p>${escapeHTML(text)}</p></div>`;
const desktopTable = (heads, rows, emptyText) =>
  `<div class="student-table-wrap"><table class="student-table"><thead><tr>${heads.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan="${heads.length}" class="student-empty">${escapeHTML(emptyText)}</td></tr>`}</tbody></table></div>`;
const section = (title, subtitle, body) =>
  `<section class="student-card student-panel"><div class="student-section-head"><div><h2>${escapeHTML(title)}</h2><p>${escapeHTML(subtitle)}</p></div></div>${body}</section>`;
const metric = (label, value, tone = "neutral", icon = "↗") =>
  `<article class="student-card student-metric ${tone}"><span class="student-metric-icon" aria-hidden="true">${icon}</span><small>${escapeHTML(label)}</small><strong>${value}</strong></article>`;
const activityCards = (items, mapper, emptyTitle, emptyText) => (items.length ? `<div class="student-mobile-list">${items.map(mapper).join("")}</div>` : empty(emptyTitle, emptyText));

async function dashboard() {
  const data = await api("/student-portal/dashboard"),
    recent = data.recentPayments || [];
  content.innerHTML = `${hero(`Hello, ${data.student.name}`, `${data.student.studentId} · ${data.institute.name}`)}<section class="student-enrollment ${data.class ? "active" : "inactive"}"><span aria-hidden="true">${data.class ? "✓" : "○"}</span><div><small>Current enrollment</small><strong>${data.class ? `${escapeHTML(data.class.name)} · ${escapeHTML(data.class.standard)}-${escapeHTML(data.class.division)}` : "Not currently enrolled in an active class."}</strong></div></section><div class="student-grid dashboard-metrics">${metric("Attendance", `${data.attendance.attendancePercentage || 0}%`, "purple", "✓")}${metric("Assessed fees", money(data.fees.assessed), "blue", "₹")}${metric("Total paid", money(data.fees.paid), "green", "✓")}${metric("Outstanding", money(data.fees.outstanding), "red", "!")}</div><div class="student-quick-actions"><a href="#attendance"><span>✓</span>Attendance</a><a href="#fees"><span>₹</span>Fee details</a><a href="#receipts"><span>▤</span>Receipts</a></div>${section("Recent payments", "Your latest recorded installments", `${desktopTable(["Date", "Amount", "Method", "Receipt"], recent.map((x) => `<tr><td>${date(x.paymentDate)}</td><td><strong>${money(x.amount)}</strong></td><td>${escapeHTML(x.paymentMode)}</td><td>${escapeHTML(x.receiptNumber)}</td></tr>`).join(""), "No payments recorded yet.")}${activityCards(recent, (x) => `<article class="student-transaction-card"><div><small>${date(x.paymentDate)}</small><strong>${money(x.amount)}</strong><span>${escapeHTML(x.paymentMode)} · ${escapeHTML(x.receiptNumber)}</span></div>${badge("Paid")}</article>`, "No payments yet", "Recorded fee payments will appear here.")}`)}`;
}

async function attendance() {
  const data = await api("/student-portal/attendance"),
    s = data.summary,
    records = data.records || [],
    total = Number(s.countedSessions ?? records.length ?? 0),
    percentage = Number(s.attendancePercentage || 0);
  content.innerHTML = `${hero("My Attendance", "Submitted attendance from your institute.")}<section class="student-card attendance-hero"><div><small>Overall attendance</small><strong>${percentage}%</strong><span>${total} submitted session${total === 1 ? "" : "s"}</span></div><div class="attendance-ring" style="--attendance:${Math.max(0, Math.min(100, percentage))}" aria-label="${percentage}% attendance"><span>${percentage}%</span></div></section><div class="attendance-status-grid">${[
    ["Present", s.present || 0, "present", "✓"],
    ["Absent", s.absent || 0, "absent", "×"],
    ["Late", s.late || 0, "late", "◷"],
    ["Leave", s.leave || 0, "leave", "○"],
  ]
    .map(([label, value, tone, icon]) => `<article class="attendance-status ${tone}"><span aria-hidden="true">${icon}</span><div><small>${label}</small><strong>${value}</strong></div></article>`)
    .join(
      "",
    )}</div>${section("Attendance history", "Date-wise submitted records", `${desktopTable(["Date", "Class / session", "Status"], records.map((x) => `<tr><td>${date(x.attendanceSessionId?.attendanceDate || x.createdAt)}</td><td>${escapeHTML(x.classId?.name || x.attendanceSessionId?.sessionIdentity || "Historical class")}</td><td>${badge(x.status)}</td></tr>`).join(""), "No submitted attendance records.")}${activityCards(records, (x) => `<article class="student-history-card"><div><strong>${date(x.attendanceSessionId?.attendanceDate || x.createdAt)}</strong><span>${escapeHTML(x.classId?.name || x.attendanceSessionId?.sessionIdentity || "Historical class")}</span></div>${badge(x.status)}</article>`, "No attendance history", "Submitted attendance records will appear here.")}`)}`;
}

async function fees() {
  const data = await api("/student-portal/fees"),
    f = data.fees,
    rows = data.installments || [];
  content.innerHTML = `${hero("My Fees", "Your authoritative fee assessment and installments.")}<div class="student-grid fee-metrics">${metric("Total fees", money(f.assessed), "blue", "₹")}${metric("Paid fees", money(f.paid), "green", "✓")}${metric("Outstanding", money(f.outstanding), "amber", "!")}${metric("Status", badge(f.status), "neutral", "○")}</div>${f.outstanding > 0 ? `<div class="student-fee-note"><span aria-hidden="true">i</span><p><strong>${money(f.outstanding)} remains outstanding.</strong> Pay your outstanding fees securely online.</p><a href="#pay">Pay Now</a></div>` : ""}${section("Installment history", "All recorded fee payments", `${desktopTable(["Date", "Amount", "Method", "Receipt"], rows.map((x) => `<tr><td>${date(x.paymentDate)}</td><td><strong>${money(x.amount)}</strong></td><td>${escapeHTML(x.paymentMode)}</td><td>${escapeHTML(x.receiptNumber)}</td></tr>`).join(""), "No installments recorded.")}${activityCards(rows, (x) => `<article class="student-transaction-card"><div><small>${date(x.paymentDate)}</small><strong>${money(x.amount)}</strong><span>${escapeHTML(x.paymentMode)} · ${escapeHTML(x.receiptNumber)}</span></div>${badge("Paid")}</article>`, "No installments yet", "Your fee installment history will appear here.")}`)}`;
}

async function pay() {
  const data = await api("/student-portal/payment-options");
  const available = data.available || [];
  const outstanding = Number(data.outstanding || 0);

  const razorpayAvailable = available.some((item) => item.id === "razorpay");

  content.innerHTML = `
        ${hero("Pay Fees", "Pay your outstanding fees securely online.")}

        <section class="student-card payment-readiness">

            <div class="payment-outstanding">
                <small>Outstanding balance</small>
                <strong>${money(outstanding)}</strong>
            </div>

            ${
              outstanding > 0 && razorpayAvailable
                ? `
                    <form id="studentOnlinePaymentForm"
                          class="student-online-payment">

                        <h2>Payment amount</h2>

                        <label class="student-payment-choice">
                            <input type="radio"
                                   name="amountType"
                                   value="full"
                                   checked>

                            <span>
                                <strong>Pay full outstanding</strong>
                                <small>${money(outstanding)}</small>
                            </span>
                        </label>

                        <label class="student-payment-choice">
                            <input type="radio"
                                   name="amountType"
                                   value="partial">

                            <span>
                                <strong>Pay partial amount</strong>
                                <small>Enter your preferred amount</small>
                            </span>
                        </label>

                        <div class="student-field"
                             id="partialAmountField"
                             hidden>

                            <label for="onlinePaymentAmount">
                                Enter amount (₹)
                            </label>

                            <input type="number"
                                   id="onlinePaymentAmount"
                                   min="1"
                                   max="${outstanding}"
                                   step="0.01"
                                   placeholder="Enter amount">
                        </div>

                        <div class="student-razorpay-option">
                            <div>
                                <strong>Razorpay</strong>
                                <small>
                                    UPI, Cards and Net Banking
                                </small>
                            </div>
                            <span class="student-badge paid">
                                Available
                            </span>
                        </div>

                        <button type="submit"
                                class="student-submit"
                                id="studentPayNow"
                                disabled>
                            Pay ${money(outstanding)} Securely
                        </button>

                        <div id="studentPaymentMessage"
                             class="student-message show"
                             role="status"
                             aria-live="polite">
                            Online checkout setup is in progress.
                        </div>

                        <p class="student-payment-disclaimer">
                            Your receipt will be generated after
                            successful payment verification.
                        </p>

                    </form>
                    `
                : `
                    <div class="payment-instruction">
                        <strong>
                            ${outstanding <= 0 ? "All fees paid" : "Online payment unavailable"}
                        </strong>
                        <p>
                            ${outstanding <= 0 ? "You have no outstanding fees." : "Contact your institute for assistance."}
                        </p>
                    </div>
                    `
            }

            <div class="payment-method-list">
                ${available
                  .filter((item) => item.id !== "razorpay")
                  .map(
                    (item) => `
                            <article class="payment-method available">
                                <span aria-hidden="true">₹</span>
                                <div>
                                    <strong>
                                        ${escapeHTML(item.label)}
                                    </strong>
                                    <small>
                                        Contact your institute to pay
                                        using this method.
                                    </small>
                                </div>
                            </article>
                        `,
                  )
                  .join("")}
            </div>

        </section>
    `;

  const form = document.querySelector("#studentOnlinePaymentForm");

  if (!form) return;

  const partialField = document.querySelector("#partialAmountField");

  const amountInput = document.querySelector("#onlinePaymentAmount");

  const payButton = document.querySelector("#studentPayNow");

  function selectedAmount() {
    const type = form.querySelector('input[name="amountType"]:checked').value;

    return type === "full" ? outstanding : Number(amountInput.value);
  }

  function updateAmount() {
    const type = form.querySelector('input[name="amountType"]:checked').value;

    partialField.hidden = type !== "partial";

    const amount = selectedAmount();

    payButton.textContent = `Pay ${money(amount || 0)} Securely`;
  }

  form.querySelectorAll('input[name="amountType"]').forEach((input) => {
    input.addEventListener("change", updateAmount);
  });

  amountInput.addEventListener("input", updateAmount);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
  });

  updateAmount();
}

async function payments() {
  const data = await api("/student-portal/payments"),
    rows = data.payments || [],
    attempts = data.attempts || [];
  content.innerHTML = `${hero("My Payments", "Recorded transactions and online attempt status.")}${section("Recorded payments", `${rows.length} transaction${rows.length === 1 ? "" : "s"}`, `${desktopTable(["Date", "Amount", "Method", "Reference"], rows.map((x) => `<tr><td>${date(x.paymentDate)}</td><td><strong>${money(x.amount)}</strong></td><td>${escapeHTML(x.paymentMode)}</td><td>${escapeHTML(x.transactionReference || "—")}</td></tr>`).join(""), "No recorded payments.")}${activityCards(rows, (x) => `<article class="student-transaction-card"><div><small>${date(x.paymentDate)}</small><strong>${money(x.amount)}</strong><span>${escapeHTML(x.paymentMode)} · ${escapeHTML(x.transactionReference || "No reference")}</span></div>${badge("Paid")}</article>`, "No payments yet", "Your recorded payments will appear here.")}`)}${section("Online payment attempts", "Provider-reported status", `${desktopTable(["Created", "Amount", "Provider", "Status"], attempts.map((x) => `<tr><td>${date(x.createdAt)}</td><td><strong>${money(x.amount)}</strong></td><td>${escapeHTML(x.provider)}</td><td>${badge(x.status)}</td></tr>`).join(""), "No online payment attempts.")}${activityCards(attempts, (x) => `<article class="student-transaction-card"><div><small>${date(x.createdAt)}</small><strong>${money(x.amount)}</strong><span>${escapeHTML(x.provider)}</span></div>${badge(x.status)}</article>`, "No online attempts", "Online gateway attempts will appear here.")}`)}`;
}

async function receipts() {
  const data = await api("/student-portal/receipts"),
    rows = data.receipts || [];
  content.innerHTML = `${hero("My Receipts", "Secure receipts for your recorded payments.")}<div class="receipt-card-grid">${rows.map((x) => `<article class="student-card student-receipt-card"><div class="receipt-card-icon" aria-hidden="true">▤</div><div><small>${date(x.paymentDate)}</small><h2>${escapeHTML(x.receiptNumber)}</h2><strong>${money(x.amount)}</strong><span>${escapeHTML(x.paymentMode)}</span></div><button class="student-btn" data-receipt="${x._id}">View & Download</button></article>`).join("") || empty("No receipts available", "Receipts appear after a payment is verified and recorded.")}</div>`;
  document.querySelectorAll("[data-receipt]").forEach((button) => (button.onclick = () => receipt(button.dataset.receipt)));
}
async function receipt(id) {
  const data = await api(`/student-portal/receipts/${encodeURIComponent(id)}`),
    model = createReceiptModel(data.payment, data.student, [data.payment], data.settings);
  content.innerHTML = `${hero("Receipt", data.payment.receiptNumber)}<section class="student-card receipt-preview">${renderReceiptHTML(model)}<div class="student-actions"><button class="student-btn" id="backReceipts">Back</button><button class="student-btn primary" id="downloadReceipt">Download PDF</button></div></section>`;
  document.querySelector("#backReceipts").onclick = receipts;
  document.querySelector("#downloadReceipt").onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = "Preparing…";
    try {
      await generateReceiptPDF(model, `Receipt_${data.payment.receiptNumber}.pdf`);
    } finally {
      button.disabled = false;
      button.textContent = "Download PDF";
    }
  };
}

async function profile() {
  const data = await api("/student-portal/profile"),
    s = data.student;
  content.innerHTML = `${hero("My Profile", "Your institute-managed student information.")}<section class="student-card profile-identity"><div class="profile-avatar">${escapeHTML(s.name)
    .split(/\s+/)
    .map((x) => x[0])
    .slice(0, 2)
    .join(
      "",
    )}</div><div><h2>${escapeHTML(s.name)}</h2><p>${escapeHTML(s.studentId)} · ${escapeHTML(data.institute.name)}</p>${badge(s.enrollmentActive ? "Active enrollment" : "Not currently enrolled")}</div></section><section class="student-card profile-fields">${[
    ["Student ID", s.studentId],
    ["Institute", data.institute.name],
    ["Active class", s.class?.name || "—"],
    ["Standard & division", `${s.standard}-${s.division}`],
    ["Academic year", s.academicYear],
    ["Guardian", s.guardianName],
    ["Mobile", s.mobile],
    ["Email", s.email || "—"],
  ]
    .map(([label, value]) => `<div><span>${label}</span><strong>${escapeHTML(value)}</strong></div>`)
    .join("")}</section>`;
}

async function security() {
  content.innerHTML = `${hero("Account Security", "Change your password securely.")}<section class="security-layout"><form class="student-card student-form security-form" id="passwordForm"><div class="student-field"><label>Current password</label><div class="security-password"><input type="password" name="currentPassword" autocomplete="current-password" required><button type="button" data-password-toggle aria-label="Show current password">Show</button></div></div><div class="student-field"><label>New password</label><div class="security-password"><input type="password" name="password" autocomplete="new-password" minlength="10" required><button type="button" data-password-toggle aria-label="Show new password">Show</button></div><small>At least 10 characters with uppercase, lowercase, a number and a symbol.</small></div><div class="student-message" id="securityMessage" role="status" aria-live="polite"></div><button class="student-submit">Change password</button></form><aside class="student-card security-note"><span aria-hidden="true">⌘</span><h2>Private account</h2><p>Changing your password signs you out on every device. ClassesPro never displays your existing password.</p></aside></section>`;
  document.querySelectorAll("[data-password-toggle]").forEach(
    (button) =>
      (button.onclick = () => {
        const input = button.previousElementSibling,
          show = input.type === "password";
        input.type = show ? "text" : "password";
        button.textContent = show ? "Hide" : "Show";
        button.setAttribute("aria-label", `${show ? "Hide" : "Show"} password`);
      }),
  );
  document.querySelector("#passwordForm").onsubmit = async (event) => {
    event.preventDefault();
    const button = event.submitter,
      message = document.querySelector("#securityMessage");
    button.disabled = true;
    button.textContent = "Changing password…";
    try {
      await api("/student-auth/password/change", { method: "POST", body: Object.fromEntries(new FormData(event.currentTarget)) });
      message.textContent = "Password changed. Redirecting to sign in…";
      message.className = "student-message show success";
      setTimeout(() => (location.href = "/student/login.html"), 700);
    } catch (error) {
      message.textContent = error.message;
      message.className = "student-message show error";
    } finally {
      button.disabled = false;
      button.textContent = "Change password";
    }
  };
}

const routes = { dashboard, attendance, fees, pay, payments, receipts, profile, security };
function activePage() {
  return location.hash.slice(1) || "dashboard";
}
function syncNavigation(page) {
  document.querySelectorAll("[data-student-navigation] a").forEach((link) => {
    const active = link.hash === `#${page}`;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}
function focusableDrawer() {
  return [...side.querySelectorAll("a[href],button:not([disabled])")];
}
function openDrawer() {
  lastFocus = document.activeElement;
  side.classList.add("open");
  backdrop.classList.add("show");
  side.setAttribute("aria-hidden", "false");
  menuButton.setAttribute("aria-expanded", "true");
  document.body.classList.add("drawer-open");
  focusableDrawer()[0]?.focus();
}
function closeDrawer({ restore = true } = {}) {
  if (!side.classList.contains("open")) return;
  side.classList.remove("open");
  backdrop.classList.remove("show");
  menuButton.setAttribute("aria-expanded", "false");
  document.body.classList.remove("drawer-open");
  if (matchMedia("(max-width: 720px)").matches) side.setAttribute("aria-hidden", "true");
  if (restore) lastFocus?.focus();
}
async function route() {
  const page = activePage();
  syncNavigation(page);
  closeDrawer({ restore: false });
  content.innerHTML = '<div class="student-card student-loading"><div class="student-loading-line"></div><div class="student-loading-grid"><i></i><i></i><i></i><i></i></div></div>';
  try {
    await (routes[page] || dashboard)();
  } catch (error) {
    content.innerHTML = `<div class="student-card student-empty-state"><span aria-hidden="true">!</span><h2>Unable to load</h2><p>${escapeHTML(error.message)}</p><button class="student-btn" onclick="location.reload()">Retry</button></div>`;
  }
}
async function boot() {
  try {
    me = await api("/student-auth/me");
    document.querySelector("#instituteName").textContent = me.institute.name;
    document.querySelector("#desktopInstitute").textContent = me.institute.name;
    if (matchMedia("(max-width: 720px)").matches) side.setAttribute("aria-hidden", "true");
    route();
  } catch {
    location.href = "/student/login.html";
  }
}
menuButton.onclick = openDrawer;
drawerClose.onclick = () => closeDrawer();
backdrop.onclick = () => closeDrawer();
side.addEventListener("click", (event) => {
  if (event.target.closest("a[href]")) closeDrawer({ restore: false });
});
side.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return;
  const items = focusableDrawer(),
    first = items[0],
    last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDrawer();
});
document.querySelector("#studentLogout").onclick = async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api("/student-auth/logout", { method: "POST", body: {} });
    location.href = "/student/login.html";
  } catch (error) {
    button.disabled = false;
    content.innerHTML = `<div class="student-card student-empty-state"><h2>Could not log out</h2><p>${escapeHTML(error.message)}</p></div>`;
  }
};
window.addEventListener("hashchange", route);
window.addEventListener("resize", () => {
  if (!matchMedia("(max-width: 720px)").matches) {
    closeDrawer({ restore: false });
    side.setAttribute("aria-hidden", "false");
  } else if (!side.classList.contains("open")) side.setAttribute("aria-hidden", "true");
});
boot();
