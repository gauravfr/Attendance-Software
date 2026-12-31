import { renderGatewaySettings as accountPage } from "./gateway-settings.js";
import "./upi-dashboard.js";
import { handleAdvancedRoute } from "./billing-workspaces.js";
import { renderStudentPortalAccessCard } from "./student-portal-access.js";
import { get, post, put, del, upload } from "./api.js";
import { $, $$, money, date, escapeHTML, toast, busy } from "./ui.js";
import { createReceiptModel, renderReceiptHTML, generateReceiptPDF } from "./receipt.js";
import { loadOnboardingStatus, renderOnboarding } from "./onboarding.js";
const receiptStyles = document.createElement("link");
receiptStyles.rel = "stylesheet";
receiptStyles.href = "../assets/css/receipt.css";
document.head.append(receiptStyles);
let me,
  classes = [],
  students = [],
  payments = [],
  charts = [];
const root = $("#workspace"),
  modal = $("#modal");
const status = (s) => `<span class="status ${s === "Paid" ? "paid" : s === "Unpaid" ? "unpaid" : "partial"}">${s}</span>`;
const closeModal = () => modal.close();
async function bootstrap() {
  try {
    ({ user: me } = await get("/auth/me"));
    $("#topInstitute").textContent = me.instituteName;

    $("#profileUserName").textContent = me.fullName;

    $("#profileUserEmail").textContent = me.email || "";

    const subscriptionBadge = $("#headerSubscription");

    subscriptionBadge.classList.add("inactive");
    subscriptionBadge.lastChild.textContent = " Checking";

    get("/subscriptions/current")
      .then(({ subscription }) => {
        const isActive = me.accountStatus === "active" && subscription?.status === "active" && new Date(subscription.expiresAt) > new Date();

        subscriptionBadge.lastChild.textContent = isActive ? " ACTIVE" : " INACTIVE";

        subscriptionBadge.classList.toggle("inactive", !isActive);
      })
      .catch(() => {
        subscriptionBadge.lastChild.textContent = " UNAVAILABLE";
      });
    $("#avatar").textContent = me.fullName
      .split(" ")
      .map((x) => x[0])
      .slice(0, 2)
      .join("");
    await route();
  } catch (e) {
    root.innerHTML = `<div class="card empty"><h3>Could not load your workspace</h3><p>${escapeHTML(e.message)}</p><button class="btn btn-primary" onclick="location.reload()">Retry</button></div>`;
  }
}
async function loadData() {
  const [s, c, p] = await Promise.all([get("/billing/students"), get("/billing/classes"), get("/billing/payments")]);
  students = s.students;
  classes = c.classes;
  payments = p.payments;
}
function heading(title, subtitle, action = "") {
  return `<div class="page-title"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}
function actions(id) {
  return `<div class="actions"><button class="icon-button" data-action="view" data-id="${id}">View</button><button class="icon-button" data-action="edit" data-id="${id}">Edit</button><button class="icon-button" data-action="request-upi" data-id="${id}">Request UPI</button><button class="icon-button" data-action="pay" data-id="${id}">Record payment</button><button class="icon-button" data-action="delete" data-id="${id}">Delete</button></div>`;
}
async function dashboard() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Kolkata",
    }).format(new Date()),
  );

  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const todayLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const [{ summary, recentPayments }, onboarding] = await Promise.all([get("/billing/dashboard"), loadOnboardingStatus()]);
  const expectedFees = Number(summary.expected) || 0;
  const collectedFees = Number(summary.collected) || 0;
  const pendingFees = Number(summary.pending) || 0;

  const collectedPercentage = expectedFees > 0 ? ((collectedFees / expectedFees) * 100).toFixed(2) : "0.00";

  const pendingPercentage = expectedFees > 0 ? ((pendingFees / expectedFees) * 100).toFixed(2) : "0.00";

  const dashboardStats = [
    {
      label: "Total Students",
      value: summary.students,
      type: "students",
      icon: "users",
      description: "Registered students",
      route: "students",
    },
    {
      label: "Expected Fees",
      value: money(expectedFees),
      type: "expected",
      icon: "wallet",
      description: "Total assigned fees",
      route: "students",
    },
    {
      label: "Collected Fees",
      value: money(collectedFees),
      type: "collected",
      icon: "circle-check",
      description: `${collectedPercentage}% of expected fees`,
      route: "payments",
    },
    {
      label: "Pending Fees",
      value: money(pendingFees),
      type: "pending",
      icon: "clock",
      description: `${pendingPercentage}% outstanding`,
      route: "pending",
    },
  ];
  const paymentRows = recentPayments
    .map(
      (p) =>
        `<tr><td><strong>${escapeHTML(p.studentId?.name || "Student")}</strong><small>${escapeHTML(p.studentId?.studentId || "—")}</small></td><td>${money(p.amount)}</td><td>${date(p.paymentDate)}</td><td><span class="payment-mode">${escapeHTML(p.paymentMode || "—")}</span></td><td><button class="icon-button" data-action="dashboard-receipt" data-id="${p._id}">Receipt</button></td></tr>`,
    )
    .join("");
  root.innerHTML = `<section class="dashboard-hero">

    <div class="welcome-content">

        <span class="eyebrow">
            INSTITUTE OVERVIEW
        </span>

        <h1>
            ${greeting}, ${escapeHTML(me.fullName.split(" ")[0])}
        </h1>

        <p>
            Here's what's happening at
            ${escapeHTML(me.instituteName)}.
        </p>

        <div class="welcome-date">
            <i data-lucide="calendar-days"></i>
            <span>${todayLabel}</span>
        </div>

    </div>

    <button class="btn btn-primary welcome-action"
            data-go="add-student">

        <i data-lucide="user-plus"></i>
        Add Student

    </button>

</section>
  <div><span class="eyebrow">FINANCIAL OVERVIEW</span><h1>Good morning, ${escapeHTML(me.fullName.split(" ")[0])}</h1><p>${escapeHTML(me.instituteName)} · Your subscription is active</p></div><button class="btn btn-primary" data-go="add-student">＋ Add Student</button></section>
  <div class="kpis primary-kpis">

    ${dashboardStats
      .map(
        (stat) => `

        <button type="button"
                class="card kpi ${stat.type}"
                data-go="${stat.route}">

            <div class="kpi-header">

                <span class="kpi-icon">
                    <i data-lucide="${stat.icon}"></i>
                </span>

                <i data-lucide="arrow-up-right"
                   class="kpi-arrow"></i>

            </div>

            <div class="kpi-body">

                <small>${stat.label}</small>

                <strong>${stat.value}</strong>

                <span class="kpi-description">
                    ${stat.description}
                </span>

            </div>

        </button>

    `,
      )
      .join("")}

</div>
    <div class="dashboard-content"><section class="card panel recent-payments"><div class="section-heading"><div><h2>Recent Payments</h2><p>Latest recorded student fee payments</p></div><button class="text-action" data-go="payments">View all</button></div><div class="table-scroll"><table><thead><tr><th>Student</th><th>Amount</th><th>Date</th><th>Mode</th><th></th></tr></thead><tbody>${paymentRows || '<tr><td colspan="5" class="empty"><h3>No payments recorded yet</h3><p>Collected payments and receipt actions will appear here.</p></td></tr>'}</tbody></table></div></section><aside class="dashboard-aside"><section class="card panel"><div class="section-heading"><div><h2>Quick Actions</h2><p>Common tasks, one click away</p></div></div><div class="quick modern"><button data-go="add-student"><span>＋</span>Add Student</button><button data-go="classes"><span>◇</span>Create Class</button><button data-go="fee-collection"><span>₹</span>Collect Payment</button><button data-go="reports"><span>↗</span>Financial Reports</button></div></section>${onboarding.complete ? "" : renderOnboarding(onboarding)}</aside></div>`;
  if (window.lucide) {
    window.lucide.createIcons();
  }

  document.querySelector("#collapseSetup")?.addEventListener("click", () => document.querySelector("#setupChecklist")?.classList.toggle("collapsed"));
}
async function studentList(mode = "all") {
  await loadData();
  let list = mode === "pending" ? students.filter((s) => s.remaining > 0) : students;
  root.innerHTML = `${heading(mode === "pending" ? "Pending fees" : "Students", mode === "pending" ? "Outstanding accounts requiring attention." : "Search and manage institute student records.", '<button class="btn btn-primary" data-go="add-student">＋ Add student</button>')}<div class="toolbar"><input id="studentSearch" placeholder="Search name, ID or mobile"><select id="statusFilter"><option value="">All statuses</option><option>Paid</option><option>Partially Paid</option><option>Unpaid</option></select></div><div class="card table-card"><div class="table-scroll"><table><thead><tr><th>ID</th><th>Student</th><th>Class</th><th>Mobile</th><th>Payable</th><th>Paid</th><th>Remaining</th><th>Status</th><th>Actions</th></tr></thead><tbody id="studentRows">${studentRows(list)}</tbody></table></div></div>`;
  const update = () => {
    $("#studentRows").innerHTML = studentRows(
      list.filter(
        (s) =>
          (!$("#studentSearch").value || `${s.name} ${s.studentId} ${s.mobile}`.toLowerCase().includes($("#studentSearch").value.toLowerCase())) &&
          (!$("#statusFilter").value || s.status === $("#statusFilter").value),
      ),
    );
  };
  $("#studentSearch").oninput = update;
  $("#statusFilter").onchange = update;
}
function studentRows(list) {
  return (
    list
      .map(
        (s) =>
          `<tr><td><strong>${escapeHTML(s.studentId)}</strong></td><td>${escapeHTML(s.name)}</td><td>${escapeHTML(s.standard)}-${escapeHTML(s.division)}</td><td>${escapeHTML(s.mobile)}</td><td>${money(s.finalFees)}</td><td>${money(s.totalPaid)}</td><td><strong>${money(s.remaining)}</strong></td><td>${status(s.status)}</td><td>${actions(s._id)}</td></tr>`,
      )
      .join("") || '<tr><td colspan="9" class="empty">No matching students.</td></tr>'
  );
}
function studentForm(student = {}) {
  root.innerHTML = `${heading(student._id ? "Edit student" : "Add student", "Create a complete student and billing profile.")}<form class="card form-card" id="studentForm"><div class="form-section"><h3>Student details</h3><div class="form-grid"><div class="form-field"><label>Full name *</label><input name="name" value="${escapeHTML(student.name)}" required></div><div class="form-field"><label>Assigned class</label><select name="classId"><option value="">Select class</option>${classes.map((c) => `<option value="${c._id}" ${String(student.classId) === String(c._id) ? "selected" : ""}>${escapeHTML(c.name)}</option>`).join("")}</select></div><div class="form-field"><label>Standard *</label><input name="standard" value="${escapeHTML(student.standard)}" required></div><div class="form-field"><label>Division *</label><input name="division" value="${escapeHTML(student.division)}" required></div><div class="form-field"><label>Age</label><input type="number" min="0" name="age" value="${student.age || ""}"></div><div class="form-field"><label>Date of birth</label><input type="date" name="dob" value="${student.dob?.slice?.(0, 10) || ""}"></div></div></div><div class="form-section"><h3>Parent & contact</h3><div class="form-grid"><div class="form-field"><label>Guardian name *</label><input name="guardianName" value="${escapeHTML(student.guardianName)}" required></div><div class="form-field"><label>Mobile *</label><input name="mobile" value="${escapeHTML(student.mobile)}" required></div><div class="form-field"><label>Email</label><input type="email" name="email" value="${escapeHTML(student.email)}"></div><div class="form-field full"><label>Address</label><textarea name="address">${escapeHTML(student.address)}</textarea></div></div></div><div class="form-section"><h3>Admission & fees</h3><div class="form-grid"><div class="form-field"><label>Admission date *</label><input type="date" name="admissionDate" value="${student.admissionDate?.slice?.(0, 10) || new Date().toISOString().slice(0, 10)}" required></div><div class="form-field"><label>Academic year *</label><input name="academicYear" value="${escapeHTML(student.academicYear || "2026-2027")}" required></div><div class="form-field"><label>Total fees *</label><input type="number" min="0" name="totalFees" value="${student.totalFees || 0}" required></div><div class="form-field"><label>Discount</label><input type="number" min="0" name="discount" value="${student.discount || 0}"></div><div class="form-field full"><label>Notes</label><textarea name="notes">${escapeHTML(student.notes)}</textarea></div></div></div><div class="form-actions"><button type="button" class="btn btn-secondary" data-go="students">Cancel</button><button class="btn btn-primary" type="submit">Save student</button></div></form>`;
  $("#studentForm").onsubmit = async (e) => {
    e.preventDefault();
    const button = e.submitter;
    try {
      busy(button, true);
      const data = Object.fromEntries(new FormData(e.currentTarget));
      data.age = Number(data.age || 0);
      data.totalFees = Number(data.totalFees);
      data.discount = Number(data.discount || 0);
      student._id ? await put(`/billing/students/${student._id}`, data) : await post("/billing/students", data);
      toast(student._id ? "Student updated" : "Student created");
      location.hash = "students";
    } catch (err) {
      toast(err.message, "error");
    } finally {
      busy(button, false);
    }
  };
}
async function paymentList() {
  await loadData();
  root.innerHTML = `${heading("Payment history", "View, print, download, or reverse student payments.", '<button class="btn btn-primary" data-go="fee-collection">Collect fee</button>')}<div class="card table-card"><div class="table-scroll"><table><thead><tr><th>Receipt</th><th>Date</th><th>Student</th><th>Amount</th><th>Mode</th><th>Reference</th><th>Actions</th></tr></thead><tbody>${payments.map((p) => `<tr><td>${escapeHTML(p.receiptNumber)}</td><td>${date(p.paymentDate)}</td><td>${escapeHTML(p.studentId?.name)}</td><td><strong>${money(p.amount)}</strong></td><td>${escapeHTML(p.paymentMode)}</td><td>${escapeHTML(p.transactionReference || "—")}</td><td><div class="actions"><button class="icon-button" data-action="receipt" data-id="${p._id}">Receipt</button><button class="icon-button" data-action="delete-payment" data-id="${p._id}">Delete</button></div></td></tr>`).join("") || '<tr><td colspan="7" class="empty">No payments recorded.</td></tr>'}</tbody></table></div></div>`;
}
async function paymentForm(id = "") {
  await loadData();
  root.innerHTML = `${heading("Collect student fee", "Record a full or partial payment safely.")}<form class="card form-card" id="paymentForm"><div class="form-grid"><div class="form-field full"><label>Student *</label><select name="studentId" id="payStudent" required><option value="">Select student</option>${students
    .filter((s) => s.remaining > 0)
    .map((s) => `<option value="${s._id}" ${s._id === id ? "selected" : ""}>${escapeHTML(s.name)} · ${s.studentId} · Remaining ${money(s.remaining)}</option>`)
    .join(
      "",
    )}</select></div><div class="form-field"><label>Amount *</label><input type="number" min="1" name="amount" required></div><div class="form-field"><label>Payment date *</label><input type="date" name="paymentDate" value="${new Date().toISOString().slice(0, 10)}" required></div><div class="form-field"><label>Payment mode *</label><select name="paymentMode"><option>Cash</option><option>UPI</option><option>Card</option><option>Bank Transfer</option><option>Cheque</option><option>Other</option></select></div><div class="form-field"><label>Reference</label><input name="transactionReference"></div><div class="form-field"><label>Collected by *</label><input name="collectedBy" value="${escapeHTML(me.fullName)}" required></div><div class="form-field full"><label>Notes</label><textarea name="notes"></textarea></div></div><div class="form-actions"><button class="btn btn-primary">Record payment</button></div></form>`;
  $("#paymentForm").onsubmit = async (e) => {
    e.preventDefault();
    const b = e.submitter;
    try {
      busy(b, true);
      const data = Object.fromEntries(new FormData(e.currentTarget));
      data.amount = Number(data.amount);
      await post("/billing/payments", data);
      toast("Payment and receipt created");
      location.hash = "payments";
    } catch (err) {
      toast(err.message, "error");
    } finally {
      busy(b, false);
    }
  };
}
async function classPage() {
  await loadData();
  root.innerHTML = `${heading("Classes & batches", "Maintain the catalogue used for student assignments.", '<button class="btn btn-primary" id="addClass">＋ Add class</button>')}<div class="class-grid">${classes.map((c) => `<article class="card class-card"><span class="tag">${escapeHTML(c.standard)}-${escapeHTML(c.division)}</span><h3>${escapeHTML(c.name)}</h3><p class="class-meta">${escapeHTML(c.subject || "General")} · ${escapeHTML(c.teacher || "Teacher not set")}</p><p>${escapeHTML(c.timing || "Timing not set")}</p><strong>${money(c.defaultFees)}</strong><div class="actions" style="margin-top:15px"><button class="icon-button" data-action="edit-class" data-id="${c._id}">Edit</button><button class="icon-button" data-action="delete-class" data-id="${c._id}">Delete</button></div></article>`).join("") || '<div class="card empty">No classes yet.</div>'}</div>`;
  $("#addClass").onclick = () => classModal();
}
function classModal(c = {}) {
  modal.innerHTML = `<form class="modal-body" id="classForm"><h2>${c._id ? "Edit" : "Add"} class</h2><div class="form-grid">${[
    ["name", "Class name"],
    ["standard", "Standard"],
    ["division", "Division"],
    ["subject", "Subject"],
    ["teacher", "Teacher"],
    ["timing", "Batch timing"],
    ["defaultFees", "Default fees"],
    ["academicYear", "Academic year"],
  ]
    .map(
      ([n, l]) =>
        `<div class="form-field"><label>${l}</label><input name="${n}" ${n === "defaultFees" ? 'type="number" min="0"' : ""} value="${escapeHTML(c[n] || "")}" ${["name", "standard", "division"].includes(n) ? "required" : ""}></div>`,
    )
    .join("")}</div><div class="form-actions"><button type="button" class="btn btn-secondary" id="closeModal">Cancel</button><button class="btn btn-primary">Save class</button></div></form>`;
  modal.showModal();
  $("#closeModal").onclick = closeModal;
  $("#classForm").onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    data.defaultFees = Number(data.defaultFees || 0);
    c._id ? await put(`/billing/classes/${c._id}`, data) : await post("/billing/classes", data);
    closeModal();
    toast("Class saved");
    classPage();
  };
}
async function reports() {
  const data = await get("/billing/reports");
  root.innerHTML = `${heading("Collection reports", "Filter collections and export clean financial data.", '<button class="btn btn-primary" id="csv">Export CSV</button>')}<div class="toolbar"><input type="date" id="start"><input type="date" id="end"><button class="btn btn-secondary" id="run">Run report</button><button class="btn btn-secondary" onclick="window.print()">Print</button></div><div class="kpis"><article class="card kpi"><small>Collection in range</small><strong id="reportTotal">${money(data.total)}</strong></article><article class="card kpi"><small>Transactions</small><strong id="reportCount">${data.payments.length}</strong></article></div><div class="card table-card" style="margin-top:16px"><table><thead><tr><th>Receipt</th><th>Date</th><th>Student</th><th>Class</th><th>Mode</th><th>Amount</th></tr></thead><tbody id="reportRows"></tbody></table></div>`;
  let report = data.payments;
  const draw = () =>
    ($("#reportRows").innerHTML = report
      .map(
        (p) =>
          `<tr><td>${p.receiptNumber}</td><td>${date(p.paymentDate)}</td><td>${escapeHTML(p.studentId?.name)}</td><td>${escapeHTML(p.studentId?.standard)}-${escapeHTML(p.studentId?.division)}</td><td>${escapeHTML(p.paymentMode)}</td><td>${money(p.amount)}</td></tr>`,
      )
      .join(""));
  draw();
  $("#run").onclick = async () => {
    const d = await get(`/billing/reports?start=${$("#start").value}&end=${$("#end").value}`);
    report = d.payments;
    $("#reportTotal").textContent = money(d.total);
    $("#reportCount").textContent = report.length;
    draw();
  };
  $("#csv").onclick = () => {
    const rows = [
      ["Receipt", "Date", "Student", "Class", "Mode", "Amount"],
      ...report.map((p) => [p.receiptNumber, date(p.paymentDate), p.studentId?.name, `${p.studentId?.standard}-${p.studentId?.division}`, p.paymentMode, p.amount]),
    ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" }));
    a.download = "collection-report.csv";
    a.click();
  };
}
async function settings() {
  const { settings: s } = await get("/settings");
  const samplePayment = {
      _id: "sample",
      receiptNumber: "SAMPLE RECEIPT",
      amount: 10000,
      paymentDate: new Date().toISOString(),
      paymentMode: "UPI",
      transactionReference: "SAMPLE-REFERENCE",
      collectedBy: me.fullName,
      notes: "Sample installment",
      createdAt: new Date().toISOString(),
    },
    sampleStudent = { studentId: "STU-0001", name: "Sample Student", standard: "10", division: "A", academicYear: s.academicYear, finalFees: 20000 };
  let previewLogo = s.logoUrl || "";

  const receiptAssets = {
    signature: s.signatureUrl || "",
    stamp: s.stampUrl || "",
  };
  const values = () => {
      const data = Object.fromEntries(new FormData($("#settingsForm")));
      data.logoUrl = previewLogo;
      data.signatureUrl = receiptAssets.signature;
      data.stampUrl = receiptAssets.stamp;
      return data;
    },
    model = () => createReceiptModel(samplePayment, sampleStudent, [samplePayment], values(), true),
    draw = () => {
      $("#liveReceipt").innerHTML = renderReceiptHTML(model());
      const img = $("#currentLogo");
      if (img) {
        img.src =
          previewLogo ||
          'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="160" height="100"%3E%3Crect width="100%25" height="100%25" fill="%23fef2f2"/%3E%3Ctext x="50%25" y="55%25" text-anchor="middle" fill="%23991b1b" font-family="Arial" font-size="18"%3ELOGO%3C/text%3E%3C/svg%3E';
      }
    };

  const receiptAssetCard = (type, title, description) => `
    <div class="receipt-asset-card">

        <h4>${title}</h4>

        <p>${description}</p>

        <div class="receipt-asset-preview">

            <img
                id="${type}Preview"
                alt="${title}"
                hidden
            >

            <div id="${type}Placeholder"
                 class="receipt-asset-placeholder">

                <i data-lucide="image-plus"></i>

                <span>No image uploaded</span>

            </div>

        </div>

        <input
            type="file"
            id="${type}File"
            accept="image/png,image/jpeg,image/webp"
            hidden
        >

        <div class="receipt-asset-actions">

            <button
                type="button"
                class="btn btn-secondary"
                id="${type}Upload">

                Upload ${type}

            </button>

            <button
                type="button"
                class="btn btn-danger"
                id="${type}Remove">

                Remove

            </button>

        </div>

        <small>
            PNG, JPG or WebP · Max 2 MB
        </small>

    </div>
`;
  root.innerHTML = `${heading("Institute settings", "Customize institute identity, receipt branding, and footer content.")}<div class="settings-layout"><form class="card form-card" id="settingsForm"><div class="logo-upload-card"><h3>Institute logo</h3><div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><img id="currentLogo" class="logo-preview" alt="Current institute logo"><div><input id="logoFile" type="file" accept="image/png,image/jpeg,image/webp" hidden><button type="button" class="btn btn-secondary" id="replaceLogo">${s.logoUrl ? "Replace" : "Upload"} logo</button> <button type="button" class="btn btn-danger" id="removeLogo" ${s.logoUrl ? "" : "disabled"}>Remove logo</button><p style="font-size:12px;color:var(--muted)">PNG, JPG, JPEG, or WebP · maximum 2 MB</p><div id="logoMessage" class="message"></div></div></div></div><div class="form-grid" style="margin-top:20px">${[
    ["instituteName", "Institute name"],
    ["mobile", "Mobile"],
    ["email", "Email"],
    ["receiptPrefix", "Receipt prefix"],
    ["currency", "Currency"],
    ["academicYear", "Academic year"],
    ["timeZone", "Time zone"],
    ["dateFormat", "Date format"],
  ]
    .map(([n, l]) => `<div class="form-field"><label>${l}</label><input name="${n}" value="${escapeHTML(s[n] || "")}"></div>`)
    .join(
      "",
    )}<div class="form-field full"><label>Address</label><textarea name="address">${escapeHTML(s.address || "")}</textarea></div><div class="form-field full"><label>Receipt thank-you heading</label><input name="receiptThankYouHeading" value="${escapeHTML(s.receiptThankYouHeading || "Thank you for your payment!")}"></div><div class="form-field full"><label>Receipt thank-you message</label><textarea name="receiptThankYouMessage">${escapeHTML(s.receiptThankYouMessage || "We appreciate your trust in {Institute Name}. Please keep this receipt for your records.")}</textarea></div><div class="form-field full"><label>Receipt footer note</label><textarea name="receiptFooter">${escapeHTML(s.receiptFooter || "This is a computer-generated receipt. No physical signature is required.")}</textarea></div></div>
    <section class="receipt-authorization-settings">

    <div class="receipt-authorization-heading">

        <h3>Receipt Authorization</h3>

        <p>
            Upload your official signature and institute
            stamp for payment receipts.
        </p>

    </div>

    <div class="receipt-assets-grid">

        ${receiptAssetCard("signature", "Authorized Signature", "Upload the authorized person’s signature.")}

        ${receiptAssetCard("stamp", "Institute Stamp", "Upload your official institute seal.")}

    </div>

    <div class="receipt-asset-tip">
        Transparent PNG images are recommended for
        professional receipt printing.
    </div>

</section>
    <div class="form-actions"><button type="button" class="btn btn-secondary" id="fullPreview">Preview full receipt</button><button type="button" class="btn btn-secondary" id="samplePdf">Download sample PDF</button><button class="btn btn-primary">Save receipt settings</button></div></form><aside class="card panel receipt-preview-sticky"><h3>Live receipt preview</h3><div id="liveReceipt"></div></aside></div>`;
  draw();
  $("#settingsForm").addEventListener("input", draw);
  function refreshReceiptAssets() {
    for (const type of ["signature", "stamp"]) {
      const image = $(`#${type}Preview`);
      const placeholder = $(`#${type}Placeholder`);
      const removeButton = $(`#${type}Remove`);
      const uploadButton = $(`#${type}Upload`);

      const url = receiptAssets[type];

      image.hidden = !url;
      placeholder.hidden = Boolean(url);

      if (url) {
        image.src = url;
      } else {
        image.removeAttribute("src");
      }

      removeButton.disabled = !url;

      uploadButton.textContent = url ? `Replace ${type}` : `Upload ${type}`;
    }

    draw();
  }

  for (const type of ["signature", "stamp"]) {
    const input = $(`#${type}File`);
    const uploadButton = $(`#${type}Upload`);
    const removeButton = $(`#${type}Remove`);

    uploadButton.onclick = () => input.click();

    input.onchange = async (event) => {
      const file = event.target.files[0];

      if (!file) return;

      const allowedTypes = ["image/png", "image/jpeg", "image/webp"];

      if (!allowedTypes.includes(file.type)) {
        toast("Choose a PNG, JPG or WebP image.", "error");
        input.value = "";
        return;
      }

      if (file.size > 2 * 1024 * 1024) {
        toast("Image must be 2 MB or smaller.", "error");
        input.value = "";
        return;
      }

      uploadButton.disabled = true;
      removeButton.disabled = true;

      uploadButton.textContent = "Uploading...";

      try {
        const fd = new FormData();

        fd.append("image", file);

        const result = await upload(`/settings/receipt-assets/${type}`, fd);

        receiptAssets[type] = result.imageUrl;

        toast(`${type} uploaded successfully.`);
      } catch (error) {
        toast(error.message, "error");
      } finally {
        input.value = "";

        uploadButton.disabled = false;

        if (input.isConnected) {
          refreshReceiptAssets();
        }
      }
    };

    removeButton.onclick = async () => {
      if (!confirm(`Remove this ${type}?`)) return;

      removeButton.disabled = true;
      uploadButton.disabled = true;

      try {
        await del(`/settings/receipt-assets/${type}`);

        receiptAssets[type] = "";

        toast(`${type} removed successfully.`);
      } catch (error) {
        toast(error.message, "error");
      } finally {
        uploadButton.disabled = false;

        if (input.isConnected) {
          refreshReceiptAssets();
        }
      }
    };
  }

  refreshReceiptAssets();

  if (window.lucide) {
    window.lucide.createIcons();
  }
  $("#replaceLogo").onclick = () => $("#logoFile").click();
  $("#logoFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type) || file.size > 2 * 1024 * 1024) {
      const m = $("#logoMessage");
      m.textContent = !allowed.includes(file.type) ? "Choose a PNG, JPG, JPEG, or WebP image." : "Logo must be 2 MB or smaller.";
      m.className = "message show error";
      return;
    }
    previewLogo = URL.createObjectURL(file);
    draw();
    try {
      const fd = new FormData();
      fd.append("logo", file);
      const data = await upload("/settings/logo", fd);
      previewLogo = data.logoUrl;
      toast("Institute logo saved");
      $("#removeLogo").disabled = false;
      draw();
    } catch (error) {
      toast(error.message, "error");
    }
  };
  $("#removeLogo").onclick = async () => {
    await del("/settings/logo");
    previewLogo = "";
    toast("Institute logo removed");
    $("#removeLogo").disabled = true;
    draw();
  };
  $("#settingsForm").onsubmit = async (e) => {
    e.preventDefault();
    await put("/settings", Object.fromEntries(new FormData(e.currentTarget)));
    toast("Receipt settings saved");
    draw();
  };
  $("#fullPreview").onclick = () => {
    modal.innerHTML = `<div class="modal-body"><button class="icon-button" style="float:right" id="closePreview">×</button>${renderReceiptHTML(model())}<div class="form-actions"><button class="btn btn-secondary" onclick="window.print()">Print preview</button></div></div>`;
    modal.showModal();
    $("#closePreview").onclick = closeModal;
  };
  $("#samplePdf").onclick = async () => {
    try {
      await generateReceiptPDF(model(), "Sample_Receipt.pdf");
    } catch (error) {
      toast(error.message, "error");
    }
  };
}
async function subscription() {
  const { subscription: s } = await get("/subscriptions/current");
  root.innerHTML = `${heading("Subscription", "Manage your ClassesPro yearly access.")}<article class="card panel" style="max-width:650px"><span class="tag">${escapeHTML(s?.status || "Pending")}</span><h2>${escapeHTML(s?.planName || "Classes Pro Yearly")}</h2><h1>${money(s?.amount || 4000)} <small>/ year</small></h1><div class="receipt-row"><span>Started</span><strong>${date(s?.startsAt)}</strong></div><div class="receipt-row"><span>Expires</span><strong>${date(s?.expiresAt)}</strong></div><p>Billing features remain available while this subscription is active.</p><a class="btn btn-primary" href="/payment.html">Renew yearly access</a></article>`;
}
async function viewStudent(id) {
  const { student: s, payments: p } = await get(`/billing/students/${id}`);
  modal.innerHTML = `<div class="modal-body student-details-modal"><button class="icon-button" style="float:right" id="closeModal">×</button><section class="student-details-card"><span class="tag">${escapeHTML(s.studentId)}</span><h2>${escapeHTML(s.name)}</h2><p>${escapeHTML(s.standard)}-${escapeHTML(s.division)} · ${escapeHTML(s.mobile)}</p><div class="receipt-row"><span>Final payable</span><strong>${money(s.finalFees)}</strong></div><div class="receipt-row"><span>Total paid</span><strong>${money(s.totalPaid)}</strong></div><div class="receipt-row"><span>Remaining</span><strong>${money(s.remaining)}</strong></div><h3>Payment history</h3>${p.map((x) => `<div class="receipt-row"><span>${escapeHTML(x.receiptNumber)} · ${date(x.paymentDate)}</span><strong>${money(x.amount)}</strong></div>`).join("") || '<div class="empty">No payments</div>'}</section><div id="mainStudentPortalAccess"></div></div>`;
  modal.showModal();
  $("#closeModal").onclick = closeModal;
  await renderStudentPortalAccessCard($("#mainStudentPortalAccess"), s);
}
async function receipt(id) {
  const p = payments.find((x) => x._id === id);
  if (!p) return;
  try {
    const [{ student, payments: history }, { settings }] = await Promise.all([get(`/billing/students/${p.studentId._id}`), get("/settings")]),
      model = createReceiptModel(p, student, history, settings);
    modal.innerHTML = `<div class="modal-body"><button class="icon-button" style="float:right" id="closeReceipt">×</button>${renderReceiptHTML(model)}<div class="form-actions"><button class="btn btn-secondary" id="printReceipt">Print receipt</button><button class="btn btn-primary" id="pdf">Download PDF</button></div></div>`;
    modal.showModal();
    $("#closeReceipt").onclick = closeModal;
    $("#printReceipt").onclick = () => window.print();
    $("#pdf").onclick = async () => {
      try {
        await generateReceiptPDF(model, `Receipt_${p.receiptNumber}_${student.name.replace(/\s+/g, "-")}.pdf`);
      } catch (error) {
        toast(error.message, "error");
      }
    };
  } catch (error) {
    toast(error.message, "error");
  }
}
async function route() {
  const page = location.hash.slice(1) || "dashboard";
  const navPage = page.startsWith("class/") ? "classes" : page.startsWith("student/") ? "students" : page.split("?")[0];
  $$(".side-link").forEach((x) => x.classList.toggle("active", x.dataset.page === navPage));
  $("#sidebar").classList.remove("open");
  $("#overlay").classList.remove("show");
  root.setAttribute("aria-busy", "true");
  try {
    if (await handleAdvancedRoute(page, { me })) return;
    if (page === "dashboard") await dashboard();
    else if (page === "students") await studentList();
    else if (page === "pending") await studentList("pending");
    else if (page === "add-student") {
      await loadData();
      studentForm();
    } else if (page === "payments") await paymentList();
    else if (page === "payment-account") await accountPage();
    else if (page === "settings") await settings();
    else if (page === "subscription") await subscription();
    else {
      location.hash = "dashboard";
    }
  } catch (e) {
    root.innerHTML = `<div class="card empty"><h3>Something went wrong</h3><p>${escapeHTML(e.message)}</p><button class="btn btn-primary" onclick="location.reload()">Retry</button></div>`;
  } finally {
    root.setAttribute("aria-busy", "false");
  }
}
document.addEventListener("click", async (e) => {
  const go = e.target.closest("[data-go]");
  if (go) location.hash = go.dataset.go;
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const { action, id } = b.dataset;
  if (action === "view") viewStudent(id);
  if (action === "edit") {
    const { student } = await get(`/billing/students/${id}`);
    await loadData();
    studentForm(student);
  }
  if (action === "pay") paymentForm(id);
  if (action === "delete" && confirm("Delete this student and all payments?")) {
    await del(`/billing/students/${id}`);
    toast("Student deleted");
    route();
  }
  if (action === "delete-payment" && confirm("Delete this payment and recalculate the balance?")) {
    await del(`/billing/payments/${id}`);
    toast("Payment deleted");
    route();
  }
  if (action === "receipt") receipt(id);
  if (action === "edit-class") classModal(classes.find((c) => c._id === id));
  if (action === "delete-class" && confirm("Delete this class?")) {
    try {
      await del(`/billing/classes/${id}`);
      toast("Class deleted");
      classPage();
    } catch (err) {
      toast(err.message, "error");
    }
  }
});
window.addEventListener("hashchange", route);
const appShell = document.querySelector(".app");
const desktopViewport = window.matchMedia("(min-width: 801px)");

function syncSidebarState() {
  const expanded = desktopViewport.matches ? !appShell.classList.contains("sidebar-collapsed") : $("#sidebar").classList.contains("open");

  $("#menu").setAttribute("aria-expanded", String(expanded));
}

if (localStorage.getItem("classespro-sidebar") === "collapsed") {
  appShell.classList.add("sidebar-collapsed");
}

$("#menu").onclick = () => {
  if (desktopViewport.matches) {
    const collapsed = appShell.classList.toggle("sidebar-collapsed");

    localStorage.setItem("classespro-sidebar", collapsed ? "collapsed" : "expanded");
  } else {
    const opened = $("#sidebar").classList.toggle("open");

    $("#overlay").classList.toggle("show", opened);
  }

  syncSidebarState();
};

desktopViewport.addEventListener("change", () => {
  $("#sidebar").classList.remove("open");
  $("#overlay").classList.remove("show");
  syncSidebarState();
});

window.addEventListener("hashchange", syncSidebarState);

syncSidebarState();
$("#overlay").onclick = () => {
  $("#sidebar").classList.remove("open");
  $("#overlay").classList.remove("show");
  syncSidebarState();
};
$("#logout").onclick = async () => {
  await post("/auth/logout", {});
  location.href = "/login.html";
};
bootstrap();
