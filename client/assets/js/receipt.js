import { money, date, escapeHTML } from "./ui.js";
export const formatReceiptCurrency = (amount) => money(Number(amount || 0)).replace(/\s+/g, "");
export const formatPdfCurrency = (amount) => `INR ${Number(amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const initials = (name) =>
  (name || "Institute")
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
const replaceInstitute = (text, name) => String(text || "").replaceAll("{Institute Name}", name || "the institute");
export function createReceiptModel(payment, student, studentPayments, settings = {}, sample = false) {
  const ordered = [...studentPayments].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)),
    index = ordered.findIndex((p) => p._id === payment._id),
    previous = Math.max(
      0,
      ordered.slice(0, index < 0 ? 0 : index).reduce((sum, p) => sum + Number(p.amount), 0),
    ),
    current = Number(payment.amount || 0),
    after = previous + current;
  return {
    sample,
    receiptNumber: sample ? "SAMPLE RECEIPT" : payment.receiptNumber,
    paymentDate: payment.paymentDate || new Date(),
    paymentMode: payment.paymentMode || "UPI",
    transactionReference: payment.transactionReference || "—",
    collectedBy: payment.collectedBy || "Administrator",
    notes: payment.notes || "—",
    studentId: student.studentId || "STU-0001",
    studentName: student.name || "Sample Student",
    standard: student.standard || "10",
    division: student.division || "A",
    academicYear: student.academicYear || settings.academicYear || "2026-2027",
    totalPayable: Number(student.finalFees || 20000),
    previousPaid: previous,
    currentPayment: current,
    totalPaid: after,
    remaining: Math.max(0, Number(student.finalFees || 20000) - after),
    instituteName: settings.instituteName || "Your Institute",
    logoUrl: settings.logoUrl || "",
    address: settings.address || "Institute address",
    mobile: settings.mobile || "—",
    email: settings.email || "—",
    thankYouHeading: settings.receiptThankYouHeading || "Thank you for your payment!",
    thankYouMessage: replaceInstitute(
      settings.receiptThankYouMessage || "We appreciate your trust in {Institute Name}. Please keep this receipt for your records.",
      settings.instituteName || "Your Institute",
    ),
    footer: settings.receiptFooter || "This is a computer-generated receipt. No physical signature is required.",
    signatureUrl: settings.signatureUrl || "",
    stampUrl: settings.stampUrl || "",
    signatory: settings.authorizedSignatory || "",
  };
}
export function renderReceiptHTML(m) {
  const brand = m.logoUrl
    ? `<img class="receipt-logo" src="${escapeHTML(m.logoUrl)}" alt="${escapeHTML(m.instituteName)} logo">`
    : `<span class="receipt-initials">${initials(m.instituteName)}</span>`;
  const rows = [
    ["Total payable fees", formatReceiptCurrency(m.totalPayable), ""],
    ["Previous paid amount", formatReceiptCurrency(m.previousPaid), ""],
    ["Current payment amount", formatReceiptCurrency(m.currentPayment), "highlight"],
    ["Total paid after payment", formatReceiptCurrency(m.totalPaid), "success"],
    ["Remaining amount", formatReceiptCurrency(m.remaining), "warning"],
    ["Payment mode", m.paymentMode, ""],
    ["Transaction reference", m.transactionReference, ""],
    ["Collected by", m.collectedBy, ""],
    ["Payment notes", m.notes, ""],
  ];
  return `<article class="receipt-pro"><header class="receipt-pro-head"><div class="receipt-brand-block">${brand}<div><h2>${escapeHTML(m.instituteName)}</h2><p>${escapeHTML(m.address)}</p><p>${escapeHTML(m.mobile)} · ${escapeHTML(m.email)}</p></div></div><div class="receipt-title-block"><span>${m.sample ? "SAMPLE RECEIPT" : "PAYMENT RECEIPT"}</span><strong>${escapeHTML(m.receiptNumber)}</strong><small>${date(m.paymentDate)}</small></div></header><section class="receipt-student"><div><small>Student ID</small><strong>${escapeHTML(m.studentId)}</strong></div><div><small>Student name</small><strong>${escapeHTML(m.studentName)}</strong></div><div><small>Class</small><strong>${escapeHTML(m.standard)}</strong></div><div><small>Division</small><strong>${escapeHTML(m.division)}</strong></div><div><small>Academic year</small><strong>${escapeHTML(m.academicYear)}</strong></div></section><table class="receipt-summary"><tbody>${rows.map(([label, value, cls]) => `<tr class="${cls}"><td>${label}</td><td>${escapeHTML(value)}</td></tr>`).join("")}</tbody></table><section class="receipt-thanks"><h3>${escapeHTML(m.thankYouHeading)}</h3><p>${escapeHTML(m.thankYouMessage)}</p></section><footer class="receipt-pro-footer"><div class="receipt-footer-note">${m.logoUrl ? `<img src="${escapeHTML(m.logoUrl)}" alt="">` : `<span class="receipt-initials small">${initials(m.instituteName)}</span>`}<p>${escapeHTML(m.footer)}</p></div>
<div class="receipt-authorization">

    <div class="receipt-signature">

        <div class="receipt-signature-image">

            ${
              m.signatureUrl
                ? `<img
                    src="${escapeHTML(m.signatureUrl)}"
                    alt="Authorized signature"
                   >`
                : ""
            }

        </div>

        <span class="receipt-signature-line"></span>

        <strong>Authorized Signatory</strong>

    </div>

    ${
      m.stampUrl
        ? `<div class="receipt-stamp">
            <img
                src="${escapeHTML(m.stampUrl)}"
                alt="Official institute stamp"
            >
           </div>`
        : ""
    }

</div>
</footer></article>`;
}
async function imageForPdf(url) {
  if (!url) return null;
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas"),
          scale = Math.min(1, 900 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve({ data: canvas.toDataURL("image/png"), width: image.naturalWidth, height: image.naturalHeight });
      } catch (e) {
        reject(e);
      }
    };
    image.onerror = reject;
    image.src = url;
  });
}
export async function generateReceiptPDF(m, filename) {
  if (!window.jspdf) throw new Error("PDF library is unavailable.");
  const { jsPDF } = window.jspdf,
    doc = new jsPDF({ unit: "mm", format: "a4" }),
    pageWidth = 210,
    pageHeight = 297,
    margin = 15,
    contentWidth = 180;
  const [logo, signature, stamp] = await Promise.all([imageForPdf(m.logoUrl).catch(() => null), imageForPdf(m.signatureUrl), imageForPdf(m.stampUrl)]);
  doc.setFillColor(220, 38, 38);
  doc.rect(0, 0, pageWidth, 7, "F");
  let logoWidth = 28,
    logoHeight = 18;
  if (logo) {
    const ratio = logo.width / logo.height;
    if (ratio >= 1) logoHeight = logoWidth / ratio;
    else {
      logoHeight = 24;
      logoWidth = logoHeight * ratio;
    }
    doc.addImage(logo.data, "PNG", margin, 15, logoWidth, logoHeight, undefined, "FAST");
  } else {
    doc.setFillColor(254, 242, 242);
    doc.roundedRect(margin, 15, 22, 22, 4, 4, "F");
    doc.setTextColor(153, 27, 27);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(initials(m.instituteName), margin + 11, 28, { align: "center" });
  }
  const brandX = margin + (logo ? logoWidth : 22) + 6;
  doc.setTextColor(17, 24, 39);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(m.instituteName, brandX, 20, { maxWidth: 92 });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(107, 114, 128);
  doc.text([m.address, `${m.mobile} | ${m.email}`], brandX, 27, { maxWidth: 92 });
  doc.setTextColor(220, 38, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(m.sample ? "SAMPLE RECEIPT" : "PAYMENT RECEIPT", pageWidth - margin, 19, { align: "right" });
  doc.setTextColor(17, 24, 39);
  doc.setFontSize(9);
  doc.text(m.receiptNumber, pageWidth - margin, 27, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.text(date(m.paymentDate), pageWidth - margin, 33, { align: "right" });
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, 43, pageWidth - margin, 43);
  let y = 51;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, "F");
  [
    ["Student ID", m.studentId],
    ["Student name", m.studentName],
    ["Class", m.standard],
    ["Division", m.division],
    ["Academic year", m.academicYear],
  ].forEach(([label, value], i) => {
    const x = margin + 5 + i * 35;
    doc.setFontSize(7);
    doc.setTextColor(107, 114, 128);
    doc.text(label.toUpperCase(), x, y + 7);
    doc.setFontSize(9);
    doc.setTextColor(17, 24, 39);
    doc.setFont("helvetica", "bold");
    doc.text(String(value), x, y + 15, { maxWidth: 31 });
    doc.setFont("helvetica", "normal");
  });
  y += 31;
  const rows = [
    ["Total payable fees", formatPdfCurrency(m.totalPayable)],
    ["Previous paid amount", formatPdfCurrency(m.previousPaid)],
    ["Current payment amount", formatPdfCurrency(m.currentPayment)],
    ["Total paid after payment", formatPdfCurrency(m.totalPaid)],
    ["Remaining amount", formatPdfCurrency(m.remaining)],
    ["Payment mode", m.paymentMode],
    ["Transaction reference", m.transactionReference],
    ["Collected by", m.collectedBy],
    ["Payment notes", m.notes],
  ];
  rows.forEach(([label, value], i) => {
    const h = i === 8 ? 13 : 9;
    if (i % 2 === 0) {
      doc.setFillColor(249, 250, 251);
      doc.rect(margin, y - 5, contentWidth, h, "F");
    }
    if (i === 2) {
      doc.setFillColor(254, 242, 242);
      doc.rect(margin, y - 5, contentWidth, h, "F");
    }
    if (i === 3) {
      doc.setFillColor(240, 253, 244);
      doc.rect(margin, y - 5, contentWidth, h, "F");
    }
    if (i === 4) {
      doc.setFillColor(255, 247, 237);
      doc.rect(margin, y - 5, contentWidth, h, "F");
    }
    doc.setTextColor(75, 85, 99);
    doc.setFontSize(8.5);
    doc.text(label, margin + 4, y);
    doc.setTextColor(17, 24, 39);
    doc.setFont("helvetica", "bold");
    doc.text(String(value), pageWidth - margin - 4, y, { align: "right", maxWidth: 105 });
    doc.setFont("helvetica", "normal");
    y += h;
  });
  y += 5;
  doc.setTextColor(220, 38, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(m.thankYouHeading, margin, y);
  y += 6;
  doc.setTextColor(75, 85, 99);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const thankLines = doc.splitTextToSize(m.thankYouMessage, contentWidth);
  doc.text(thankLines, margin, y);
  y += thankLines.length * 4 + 5;
  const minimumFooterY = y + 7,
    preferredFooterY = pageHeight - 55;
  let footerY = Math.max(minimumFooterY, preferredFooterY);
  if (footerY + 40 > pageHeight - margin) {
    doc.addPage();
    footerY = margin + 12;
  }
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, footerY, pageWidth - margin, footerY);
  footerY += 8;
  if (logo) doc.addImage(logo.data, "PNG", margin, footerY, 14, Math.min(10, (14 * logo.height) / logo.width), undefined, "FAST");
  else {
    doc.setFillColor(254, 242, 242);
    doc.roundedRect(margin, footerY - 2, 12, 12, 2, 2, "F");
    doc.setTextColor(153, 27, 27);
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.text(initials(m.instituteName), margin + 6, footerY + 5, { align: "center" });
  }
  doc.setFont("helvetica", "normal");
  doc.setTextColor(107, 114, 128);
  doc.setFontSize(7.5);
  doc.text(doc.splitTextToSize(m.footer, 65 - 12), margin + 18, footerY + 2);

  /* Authorization image positioning */

  const signatureWidth = 44;
  const stampWidth = 36;

  const signatureX = pageWidth - margin - signatureWidth;

  const stampX = signatureX - stampWidth - 5;

  const imageTop = footerY - 3;
  const imageHeight = 21;

  function drawContainedImage(image, x, y, maxWidth, maxHeight) {
    if (!image) return;

    const scale = Math.min(maxWidth / image.width, maxHeight / image.height);

    const width = image.width * scale;
    const height = image.height * scale;

    doc.addImage(image.data, "PNG", x + (maxWidth - width) / 2, y + (maxHeight - height) / 2, width, height, undefined, "FAST");
  }

  /* Centered signature */

  drawContainedImage(signature, signatureX, imageTop, signatureWidth, imageHeight);

  /* Signature line */

  const signatureLineY = imageTop + imageHeight + 2;

  doc.setDrawColor(75, 85, 99);

  doc.line(signatureX, signatureLineY, signatureX + signatureWidth, signatureLineY);

  doc.setTextColor(17, 24, 39);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);

  doc.text("Authorized Signatory", signatureX + signatureWidth / 2, signatureLineY + 5, { align: "center" });

  /* Official stamp on the right */

  drawContainedImage(stamp, stampX, imageTop - 5, stampWidth, 36);
  doc.save(filename || `${m.sample ? "Sample_" : "Receipt_"}${m.receiptNumber.replace(/\s+/g, "_")}.pdf`);
}
