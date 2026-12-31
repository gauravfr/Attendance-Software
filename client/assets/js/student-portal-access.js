import { get, post, del } from "./api.js";
import { escapeHTML, toast, busy } from "./ui.js";

const statusLabel = (value) => ({ not_enabled: "Not enabled", pending_setup: "Setup pending", active: "Active", disabled: "Disabled" })[value] || value;
const copy = async (text, label) => {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} copied.`);
  } catch {
    toast(`Could not copy ${label.toLowerCase()}. Select and copy it manually.`, "error");
  }
};

export async function renderStudentPortalAccessCard(target, student, { onDisabled } = {}) {
  if (!target) return;
  target.innerHTML = '<section class="card portal-access-card portal-access-loading"><div class="skeleton"></div><p>Loading Student Portal Access…</p></section>';
  try {
    const data = await get(`/student-access/${student._id}`),
      access = data.access,
      enabled = access.enabled,
      status = access.setupLinkExpired && access.status === "pending_setup" ? "Setup link expired" : statusLabel(access.status);
    target.innerHTML = `<section class="card portal-access-card"><div class="portal-access-head"><div><span class="eyebrow">SECURE STUDENT LOGIN</span><h2>Student Portal Access</h2><p>Manage this student's private portal account and sessions.</p></div><span class="portal-access-status ${escapeHTML(access.status)}">${escapeHTML(status)}</span></div><div class="portal-identity-grid"><div><small>Institute code</small><strong>${escapeHTML(data.instituteCode)}</strong><button class="icon-button" type="button" data-copy-code>Copy</button></div><div><small>Student ID</small><strong>${escapeHTML(student.studentId)}</strong></div></div>${access.setupLinkExpired ? '<div class="portal-access-alert">The previous setup link has expired. Generate a new single-use link.</div>' : ""}<div class="portal-access-meta">${access.lastLoginAt ? `Last login: ${new Date(access.lastLoginAt).toLocaleString("en-IN")}` : "No successful student login yet."}</div><div class="portal-setup-result" aria-live="polite"></div><div class="portal-access-actions">${enabled ? `<button class="btn btn-secondary" type="button" data-portal-revoke>Revoke All Sessions</button><button class="btn btn-danger" type="button" data-portal-disable>Disable Portal Access</button>` : ""}<button class="btn btn-primary" type="button" data-portal-generate>${enabled ? "Generate / Regenerate Setup Link" : "Enable Portal Access"}</button></div></section>`;
    target.querySelector("[data-copy-code]").onclick = () => copy(data.instituteCode, "Institute code");

    target.querySelector("[data-portal-generate]").onclick = async (event) => {
      const button = event.currentTarget;

      try {
        busy(button, true, "Generating");

        const result = await post(`/student-access/${student._id}/enable`, {});

        const resultBox = target.querySelector(".portal-setup-result");

        resultBox.innerHTML = `
                <div class="portal-setup-link">

                    <strong>Secure Student Setup Link</strong>

                    <span>
                        Single-use link · Valid for 30 minutes.
                        This link is shown only now.
                    </span>

                    <div class="setup-link-field">
                        <input
                            value="${escapeHTML(result.setupUrl)}"
                            readonly
                            aria-label="Student setup link"
                        >
                    </div>

                    <div class="setup-link-actions">

                        <button
                            class="btn btn-secondary"
                            type="button"
                            data-copy-setup>
                            Copy Setup Link
                        </button>

                        <button
                            class="btn whatsapp-share-btn"
                            type="button"
                            data-whatsapp-share>
                            Share on WhatsApp
                        </button>

                    </div>

                </div>
            `;

        resultBox.querySelector("[data-copy-setup]").onclick = () => copy(result.setupUrl, "Setup link");

        resultBox.querySelector("[data-whatsapp-share]").onclick = () => {
          const message = [
            "Welcome to ClassesPro Student Portal!",
            "",
            `Student: ${student.name}`,
            `Student ID: ${student.studentId}`,
            `Institute Code: ${result.instituteCode}`,
            "",
            "Create your password using this secure link:",
            result.setupUrl,
            "",
            "This link is valid for 30 minutes and works once.",
          ].join("\n");

          window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
        };

        toast("Secure setup link generated.");
      } catch (error) {
        toast(error.message, "error");
      } finally {
        busy(button, false);
      }
    };
    target.querySelector("[data-portal-revoke]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      try {
        busy(button, true, "Revoking");
        await post(`/student-access/${student._id}/revoke`, {});
        toast("All student sessions revoked.");
        await renderStudentPortalAccessCard(target, student, { onDisabled });
      } catch (error) {
        toast(error.message, "error");
      } finally {
        busy(button, false);
      }
    });
    target.querySelector("[data-portal-disable]")?.addEventListener("click", async (event) => {
      if (!confirm("Disable portal access and revoke every student session?")) return;
      const button = event.currentTarget;
      try {
        busy(button, true, "Disabling");
        await del(`/student-access/${student._id}`);
        toast("Student portal access disabled.");
        await renderStudentPortalAccessCard(target, student, { onDisabled });
        onDisabled?.();
      } catch (error) {
        toast(error.message, "error");
      } finally {
        busy(button, false);
      }
    });
  } catch (error) {
    target.innerHTML = `<section class="card portal-access-card portal-access-error"><h2>Student Portal Access</h2><p>${escapeHTML(error.message)}</p><button class="btn btn-secondary" type="button" data-portal-retry>Retry</button></section>`;
    target.querySelector("[data-portal-retry]").onclick = () => renderStudentPortalAccessCard(target, student, { onDisabled });
  }
}

export function openStudentPortalAccessDialog(student, dialog) {
  dialog.innerHTML = `<div class="modal-body portal-access-dialog"><button type="button" class="icon-button portal-dialog-close" aria-label="Close">×</button><div data-portal-access-card></div></div>`;
  dialog.showModal();
  dialog.querySelector(".portal-dialog-close").onclick = () => dialog.close();
  return renderStudentPortalAccessCard(dialog.querySelector("[data-portal-access-card]"), student);
}
