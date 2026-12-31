import { get, put, post, del } from "./api.js";
import { escapeHTML, toast, busy } from "./ui.js";
const root = () => document.querySelector("#workspace"),
  modal = () => document.querySelector("#modal"),
  labels = {
    not_configured: "Not Connected",
    pending: "Credentials Saved",
    api_verified: "API Verified",
    webhook_required: "Webhook Setup Required",
    connected: "Ready for Payments",
    error: "Connection Error",
    disabled: "Disconnected",
    pending_verification: "Pending Verification",
    verified: "Verified",
  };
const badge = (status) => `<span class="gateway-status ${escapeHTML(status)}">${escapeHTML(labels[status] || status)}</span>`;
const setupPanel = (id, data, setup) =>
  !data.hasCredentials
    ? ""
    : `<div class="webhook-setup"><div><strong>Webhook setup ${id === "razorpay" ? "(Optional)" : ""}</strong><span>${setup?.publicHttpsConfigured ? "Configure this URL in the provider dashboard. Automatic registration is not used." : id === "razorpay" ? "Optional webhook is not configured. Razorpay API verification is available." : "A public HTTPS application URL is not configured. Production webhook setup is unavailable."}</span></div>${setup?.url ? `<div class="webhook-url"><code>${escapeHTML(setup.url)}</code><button class="icon-button" data-copy-webhook="${escapeHTML(setup.url)}">Copy URL</button></div><p>${escapeHTML(setup.instructions)}</p>` : ""}<div class="gateway-meta"><span>API verification <strong>${data.apiVerifiedAt ? new Date(data.apiVerifiedAt).toLocaleString("en-IN") : "Pending"}</strong></span><span>Verified webhook delivery <strong>${data.webhookVerifiedAt ? new Date(data.webhookVerifiedAt).toLocaleString("en-IN") : "Not received"}</strong></span><span>Environment <strong>${escapeHTML(data.environment)}</strong></span></div></div>`;
const providerCard = (id, title, subtitle, data, setup, recommended = false) =>
  `<article class="card gateway-card ${data.enabled ? "enabled" : ""}"><div class="gateway-card-head"><div><span class="gateway-name">${escapeHTML(title)}${recommended ? " <b>Recommended</b>" : ""}</span><p>${escapeHTML(subtitle)}</p></div>${badge(data.status)}</div>${setupPanel(id, data, setup)}<div class="gateway-guidance">${
    data.status === "connected"
      ? id === "razorpay"
        ? "Razorpay API credentials verified. Webhook setup is optional."
        : "API credentials and an authentic webhook delivery are verified."
      : data.status === "webhook_required"
        ? "API access is verified. Configure the webhook and send an authentic test delivery."
        : data.status === "pending"
          ? "Credentials are encrypted and saved, but provider API verification is still pending."
          : "Connect an existing approved merchant account using API credentials."
  }</div><div class="gateway-actions"><button class="btn btn-primary" data-gateway-connect="${id}">${data.hasCredentials ? "Update Credentials" : `Connect ${title}`}</button>${data.hasCredentials ? `<button class="btn btn-secondary" data-gateway-test="${id}">Test Connection</button><button class="btn btn-secondary" data-gateway-default="${id}" ${data.status === "connected" ? "" : "disabled"}>Set as Default</button><button class="btn btn-danger" data-gateway-disconnect="${id}">Disconnect</button>` : ""}</div></article>`;
export async function renderGatewaySettings() {
  const [{ gateways, webhookSetup }, { settings: upi }] = await Promise.all([get("/gateways"), get("/payment-settings")]);
  root().innerHTML = `<div class="page-title"><div><h1>Payment Settings</h1><p>Institute-owned student payment gateways. ClassesPro subscription billing remains separate.</p></div></div><section class="gateway-stack">${providerCard("razorpay", "Razorpay", "Connect your institute's Razorpay account to accept online student fee payments.", gateways.razorpay, webhookSetup?.razorpay, true)}${providerCard("cashfree", "Cashfree", "Connect your institute's Cashfree account for automatic online student fee payments.", gateways.cashfree, webhookSetup?.cashfree)}<article class="card gateway-card ${gateways.upi.enabled ? "enabled" : ""}"><div class="gateway-card-head"><div><span class="gateway-name">Direct UPI <b class="manual">Manual</b></span><p>QR and UPI app payment with institute confirmation required.</p></div>${badge(gateways.upi.status)}</div><form id="directUpiForm" class="gateway-form"><div class="form-grid"><div class="form-field"><label>Institute UPI ID</label><input name="upiId" value="${escapeHTML(upi.upiId || "")}"></div><div class="form-field"><label>Merchant / payee name</label><input name="upiMerchantName" value="${escapeHTML(upi.upiMerchantName || "")}"></div><div class="form-field full"><label>Payment instructions</label><textarea name="paymentInstructions">${escapeHTML(upi.paymentInstructions || "")}</textarea></div><label><input type="checkbox" name="enableStudentUpiPayments" ${upi.enableStudentUpiPayments ? "checked" : ""}> Enable manual Direct UPI</label><label><input type="checkbox" name="showUpiQrCode" ${upi.showUpiQrCode !== false ? "checked" : ""}> Show QR code</label><label><input type="checkbox" name="requirePaymentProof" ${upi.requirePaymentProof ? "checked" : ""}> Require payment proof</label></div><div class="gateway-actions"><button class="btn btn-primary">Save Direct UPI</button>${upi.enableStudentUpiPayments && upi.upiId ? '<button type="button" class="btn btn-secondary" data-gateway-default="upi">Set as Default</button>' : ""}</div></form><div class="manual-warning">Direct UPI remains manual until the institute verifies each submitted transaction.</div></article></section>`;
  wire();
}
function openCredentials(provider) {
  const razorpay = provider === "razorpay",
    title = razorpay ? "Razorpay" : "Cashfree";
  modal().innerHTML = `<form class="modal-body gateway-modal" id="gatewayCredentialForm"><button type="button" class="icon-button gateway-modal-close" data-close-gateway aria-label="Close">×</button><h2>Connect ${title}</h2><p>Enter credentials from your institute's ${title} dashboard. ClassesPro never requests your dashboard password.</p><div class="form-grid"><div class="form-field full"><label>Environment</label><select name="environment">${(razorpay ? ["test", "live"] : ["sandbox", "production"]).map((value) => `<option value="${value}">${value === "test" ? "Test Mode" : value === "live" ? "Live Mode" : value[0].toUpperCase() + value.slice(1)}</option>`).join("")}</select></div>${razorpay ? '<div class="form-field full"><label>Key ID</label><input name="keyId" autocomplete="off" maxlength="512" required></div><div class="form-field full secret-field"><label>Key Secret</label><div><input type="password" name="keySecret" autocomplete="new-password" minlength="8" maxlength="512" required><button type="button" data-toggle-secret>Show</button></div></div><div class="form-field full secret-field"><label>Webhook Secret (Optional)</label><div><input type="password" name="webhookSecret" autocomplete="new-password" minlength="8" maxlength="512" placeholder="Leave blank if not configured"><button type="button" data-toggle-secret>Show</button></div></div><a class="credential-help" href="https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/" target="_blank" rel="noopener noreferrer">How to find Razorpay API credentials ↗</a>' : '<div class="form-field full"><label>Client ID</label><input name="clientId" autocomplete="off" maxlength="512" required></div><div class="form-field full secret-field"><label>Client Secret</label><div><input type="password" name="clientSecret" autocomplete="new-password" minlength="8" maxlength="512" required><button type="button" data-toggle-secret>Show</button></div></div><a class="credential-help" href="https://www.cashfree.com/docs/api-reference/payments/latest/overview" target="_blank" rel="noopener noreferrer">Cashfree API credentials documentation ↗</a>'}</div><div class="credential-note">
  Credentials are encrypted at rest and never returned. Razorpay webhook setup is optional. API verification does not guarantee merchant account activation.</div><div class="form-actions"><button type="button" class="btn btn-secondary" data-close-gateway>Cancel</button><button class="btn btn-primary">Verify & Connect</button></div></form>`;
  modal().showModal();
  document.querySelectorAll("[data-toggle-secret]").forEach(
    (button) =>
      (button.onclick = () => {
        const input = button.previousElementSibling,
          show = input.type === "password";
        input.type = show ? "text" : "password";
        button.textContent = show ? "Hide" : "Show";
      }),
  );
  document.querySelectorAll("[data-close-gateway]").forEach((button) => (button.onclick = () => modal().close()));
  document.querySelector("#gatewayCredentialForm").onsubmit = async (event) => {
    event.preventDefault();
    const button = event.submitter,
      data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      busy(button, true, "Verifying");
      const result = await put(`/gateways/${provider}`, data);
      modal().close();
      toast(
        result.gateways?.[provider]?.status === "connected"
          ? "Payment gateway connected successfully."
          : result.gateways?.[provider]?.status === "webhook_required"
            ? "API verified. Complete webhook setup next."
            : "Credentials saved securely. Review the remaining setup state.",
      );
    } catch (error) {
      toast(error.message, "error");
    } finally {
      busy(button, false);
    }
  };
}
function wire() {
  document.querySelectorAll("[data-gateway-connect]").forEach((button) => (button.onclick = () => openCredentials(button.dataset.gatewayConnect)));
  document.querySelectorAll("[data-gateway-test]").forEach(
    (button) =>
      (button.onclick = async () => {
        try {
          busy(button, true, "Testing");
          const result = await post(`/gateways/${button.dataset.gatewayTest}/test`, {});
          toast(result.gateways?.[button.dataset.gatewayTest]?.status === "connected" ? "Gateway is ready for payments." : "Connection checked. Additional setup is still required.");
          await renderGatewaySettings();
        } catch (error) {
          toast(error.message, "error");
        } finally {
          busy(button, false);
        }
      }),
  );
  document.querySelectorAll("[data-copy-webhook]").forEach(
    (button) =>
      (button.onclick = async () => {
        try {
          await navigator.clipboard.writeText(button.dataset.copyWebhook);
          toast("Webhook URL copied. This does not verify delivery.");
        } catch {
          toast("Could not copy the webhook URL.", "error");
        }
      }),
  );
  document.querySelectorAll("[data-gateway-default]").forEach(
    (button) =>
      (button.onclick = async () => {
        try {
          await put("/gateways/default", { gateway: button.dataset.gatewayDefault });
          toast("Default gateway updated.");
          await renderGatewaySettings();
        } catch (error) {
          toast(error.message, "error");
        }
      }),
  );
  document.querySelectorAll("[data-gateway-disconnect]").forEach(
    (button) =>
      (button.onclick = async () => {
        if (!confirm(`Disconnect ${button.dataset.gatewayDisconnect}? New orders will stop; credentials are retained for outstanding payment verification.`)) return;
        try {
          await del(`/gateways/${button.dataset.gatewayDisconnect}`);
          toast("Gateway disconnected without deleting payment history.");
          await renderGatewaySettings();
        } catch (error) {
          toast(error.message, "error");
        }
      }),
  );
  document.querySelector("#directUpiForm").onsubmit = async (event) => {
    event.preventDefault();
    const button = event.submitter,
      form = event.currentTarget,
      data = Object.fromEntries(new FormData(form));
    ["enableStudentUpiPayments", "showUpiQrCode", "requirePaymentProof"].forEach((key) => (data[key] = form.elements[key].checked));
    try {
      busy(button, true);
      await put("/payment-settings", data);
      toast("Direct UPI settings saved.");
      await renderGatewaySettings();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      busy(button, false);
    }
  };
}
