const enhance = (root) => {
  root.querySelectorAll("table").forEach((table) => {
    if (!table.hasAttribute("role")) table.setAttribute("role", "table");
    table.querySelectorAll("thead th").forEach((cell) => cell.setAttribute("scope", "col"));
  });

  root.querySelectorAll("dialog").forEach((dialog) => {
    if (!dialog.hasAttribute("aria-modal")) dialog.setAttribute("aria-modal", "true");
    if (!dialog.hasAttribute("role")) dialog.setAttribute("role", "dialog");
  });

  root.querySelectorAll("button:not([aria-label])").forEach((button) => {
    const visibleText = button.textContent.trim();
    if (visibleText === "×") button.setAttribute("aria-label", "Close dialog");
  });

  root.querySelectorAll(".table-scroll").forEach((region) => {
    if (!region.hasAttribute("tabindex")) region.tabIndex = 0;
    if (!region.hasAttribute("aria-label")) region.setAttribute("aria-label", "Scrollable data table");
  });
};

let frame;
const observer = new MutationObserver((records) => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() =>
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) enhance(node);
      });
    }),
  );
});

enhance(document);
observer.observe(document.body, { childList: true, subtree: true });

document.addEventListener("click", (event) => {
  const dialog = event.target.closest("dialog");
  if (dialog && event.target === dialog) dialog.close();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const openDialog = document.querySelector("dialog[open]");
  if (openDialog) openDialog.close();
});

/* ========================================
   HEADER INTERACTIONS
======================================== */

const profileTrigger = document.querySelector("#profileTrigger");
const profileDropdown = document.querySelector("#profileDropdown");
const headerLogout = document.querySelector("#headerLogout");

function closeProfileDropdown() {
  profileDropdown.hidden = true;
  profileTrigger.setAttribute("aria-expanded", "false");
}

profileTrigger.addEventListener("click", () => {
  const isOpen = !profileDropdown.hidden;

  profileDropdown.hidden = isOpen;

  profileTrigger.setAttribute("aria-expanded", String(!isOpen));
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".header-profile")) {
    closeProfileDropdown();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !profileDropdown.hidden) {
    closeProfileDropdown();
    profileTrigger.focus();
  }
});

profileDropdown.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", closeProfileDropdown);
});

headerLogout.addEventListener("click", () => {
  document.querySelector("#logout").click();
});

/* Dynamic header page title */

function updateHeaderTitle() {
  const page = location.hash.slice(1) || "dashboard";

  const navPage = page.startsWith("class/") ? "classes" : page.startsWith("student/") ? "students" : page.split("?")[0];

  const link = Array.from(document.querySelectorAll(".side-link[data-page]")).find((item) => item.dataset.page === navPage);

  document.querySelector("#headerPageTitle").textContent = link?.textContent.trim() || "Dashboard";
}

window.addEventListener("hashchange", updateHeaderTitle);

updateHeaderTitle();

/* Accessible sidebar tooltips */

document.querySelectorAll(".side-link").forEach((link) => {
  const label = link.textContent.trim();

  link.title = label;
  link.setAttribute("aria-label", label);
});
