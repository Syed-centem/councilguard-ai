import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import sharp from "sharp";

const OUT_DIR = path.join(process.cwd(), "public", "sample-invoices");
fs.mkdirSync(OUT_DIR, { recursive: true });

function renderPdfInvoice(
  filename,
  {
    vendorName,
    vendorAddress,
    vendorTaxId,
    bankLast4,
    invoiceNumber,
    poNumber,
    invoiceDate,
    dueDate,
    billTo = "City Council Accounts Payable\n100 Civic Center Plaza, Suite 300",
    lineItems,
    subtotal,
    taxAmount,
    grandTotal,
    footerNote,
    watermark,
  }
) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(OUT_DIR, filename);
    const doc = new PDFDocument({ size: "LETTER", margin: 50 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    // Optional subtle watermark
    if (watermark) {
      doc.save();
      doc
        .fontSize(42)
        .fillColor("#E2E8F0")
        .rotate(-30, { origin: [300, 400] })
        .text(watermark, 120, 380, { align: "center" });
      doc.restore();
    }

    // Header bar
    doc.rect(50, 45, 512, 68).fill("#0F1E36");
    doc
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(18)
      .text(vendorName, 66, 60);
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#CBD5E1")
      .text(vendorAddress, 66, 84);

    doc
      .fillColor("#FFFFFF")
      .font("Helvetica-Bold")
      .fontSize(16)
      .text("TAX INVOICE", 400, 62, { width: 146, align: "right" });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#94A3B8")
      .text(`EIN / Tax ID: ${vendorTaxId}`, 370, 84, {
        width: 176,
        align: "right",
      });

    // Metadata columns
    let y = 135;
    doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(10).text("BILL TO:", 50, y);
    doc
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor("#334155")
      .text(billTo, 50, y + 15, { lineGap: 3 });

    const metaX = 345;
    const rows = [
      ["Invoice Number:", invoiceNumber],
      ["PO Number:", poNumber || "— (None Provided)"],
      ["Invoice Date:", invoiceDate],
      ["Due Date:", dueDate],
      ["Bank Account:", `•••• •••• •••• ${bankLast4}`],
    ];

    rows.forEach(([label, value], idx) => {
      const rowY = y + idx * 17;
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor("#475569")
        .text(label, metaX, rowY, { width: 95 });
      doc
        .font("Helvetica")
        .fontSize(9.5)
        .fillColor("#0F172A")
        .text(value, metaX + 98, rowY, { width: 120, align: "right" });
    });

    // Line items table header
    y = 245;
    doc.rect(50, y, 512, 24).fill("#F1F5F9");
    doc.fillColor("#334155").font("Helvetica-Bold").fontSize(9);
    doc.text("DESCRIPTION", 60, y + 8, { width: 250 });
    doc.text("QTY", 315, y + 8, { width: 50, align: "right" });
    doc.text("UNIT PRICE", 375, y + 8, { width: 85, align: "right" });
    doc.text("LINE TOTAL", 468, y + 8, { width: 84, align: "right" });

    y += 32;
    lineItems.forEach((item) => {
      doc.fillColor("#0F172A").font("Helvetica").fontSize(9.5);
      doc.text(item.description, 60, y, { width: 250 });
      doc.text(String(item.quantity), 315, y, { width: 50, align: "right" });
      doc.text(`$${item.unitPrice.toFixed(2)}`, 375, y, {
        width: 85,
        align: "right",
      });
      doc.text(`$${item.lineTotal.toFixed(2)}`, 468, y, {
        width: 84,
        align: "right",
      });
      y += 24;
      doc
        .moveTo(50, y - 6)
        .lineTo(562, y - 6)
        .strokeColor("#E2E8F0")
        .lineWidth(0.75)
        .stroke();
    });

    // Totals block
    y += 16;
    const totLabelX = 365;
    const totValX = 468;

    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor("#475569")
      .text("Subtotal:", totLabelX, y, { width: 95, align: "right" });
    doc
      .font("Helvetica-Bold")
      .fillColor("#0F172A")
      .text(`$${subtotal.toFixed(2)}`, totValX, y, { width: 84, align: "right" });

    y += 20;
    doc
      .font("Helvetica")
      .fillColor("#475569")
      .text("Tax / VAT:", totLabelX, y, { width: 95, align: "right" });
    doc
      .font("Helvetica-Bold")
      .fillColor("#0F172A")
      .text(`$${taxAmount.toFixed(2)}`, totValX, y, { width: 84, align: "right" });

    y += 24;
    doc.rect(355, y - 6, 207, 28).fill("#0F1E36");
    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor("#FFFFFF")
      .text("GRAND TOTAL (USD):", 362, y + 2, { width: 112, align: "right" });
    doc.text(`$${grandTotal.toFixed(2)}`, totValX, y + 2, {
      width: 84,
      align: "right",
    });

    // Footer
    if (footerNote) {
      doc
        .font("Helvetica")
        .fontSize(8.5)
        .fillColor("#64748B")
        .text(footerNote, 50, 680, { width: 512 });
    }

    doc.end();
    stream.on("finish", () => resolve(filePath));
    stream.on("error", reject);
  });
}

async function generateSkewedBlurryScan() {
  const svg = `
  <svg width="1100" height="1420" xmlns="http://www.w3.org/2000/svg">
    <rect width="1100" height="1420" fill="#dcdcdc"/>
    <rect x="70" y="65" width="960" height="1290" fill="#e8e8e6" stroke="#b5b5b0" stroke-width="2"/>
    
    <!-- Faded Low-Contrast Header -->
    <text x="120" y="145" font-family="Arial, sans-serif" font-size="32" font-weight="bold" fill="#52525b">NORTHSIDE ELECTRICAL CONTRACTORS</text>
    <text x="120" y="182" font-family="Arial, sans-serif" font-size="18" fill="#71717a">44 Industrial Way • Tax ID: US-47-6120984 • Bank Acct: ****9042</text>
    <text x="800" y="145" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#52525b">INVOICE</text>

    <line x1="120" y1="210" x2="980" y2="210" stroke="#9ca3af" stroke-width="2"/>

    <!-- Slightly degraded metadata -->
    <text x="120" y="265" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#52525b">Bill To:</text>
    <text x="120" y="295" font-family="Arial, sans-serif" font-size="18" fill="#6b7280">City Council Accounts Payable</text>
    <text x="120" y="322" font-family="Arial, sans-serif" font-size="18" fill="#6b7280">100 Civic Center Plaza</text>

    <text x="610" y="265" font-family="Courier New, monospace" font-size="20" fill="#52525b">Invoice #: NEC-2026-714</text>
    <text x="610" y="298" font-family="Courier New, monospace" font-size="20" fill="#52525b">PO Ref:    PO-2026-522</text>
    <text x="610" y="331" font-family="Courier New, monospace" font-size="20" fill="#52525b">Date:      December 06, 2026</text>
    <text x="610" y="364" font-family="Courier New, monospace" font-size="20" fill="#52525b">Due Date:  January 05, 2027</text>

    <!-- Smudge / photocopy artifacts over digits -->
    <ellipse cx="835" cy="258" rx="22" ry="9" fill="#9ca3af" opacity="0.45"/>
    <ellipse cx="785" cy="835" rx="40" ry="14" fill="#a1a1aa" opacity="0.42"/>

    <!-- Line items -->
    <rect x="120" y="430" width="860" height="44" fill="#d4d4d8"/>
    <text x="140" y="460" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#52525b">Description</text>
    <text x="610" y="460" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#52525b">Qty</text>
    <text x="710" y="460" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#52525b">Rate</text>
    <text x="860" y="460" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#52525b">Amount</text>

    <text x="140" y="520" font-family="Arial, sans-serif" font-size="18" fill="#6b7280">Streetlight Relay Box Replacement (Oak Ave)</text>
    <text x="620" y="520" font-family="Courier New, monospace" font-size="18" fill="#6b7280">4</text>
    <text x="710" y="520" font-family="Courier New, monospace" font-size="18" fill="#6b7280">$180.00</text>
    <text x="860" y="520" font-family="Courier New, monospace" font-size="18" fill="#6b7280">$720.00</text>

    <text x="140" y="575" font-family="Arial, sans-serif" font-size="18" fill="#6b7280">Emergency After-Hours Callout Fee</text>
    <text x="620" y="575" font-family="Courier New, monospace" font-size="18" fill="#6b7280">1</text>
    <text x="710" y="575" font-family="Courier New, monospace" font-size="18" fill="#6b7280">$200.00</text>
    <text x="860" y="575" font-family="Courier New, monospace" font-size="18" fill="#6b7280">$200.00</text>

    <line x1="120" y1="625" x2="980" y2="625" stroke="#a1a1aa" stroke-width="1.5"/>

    <text x="660" y="720" font-family="Arial, sans-serif" font-size="20" fill="#6b7280">Subtotal:</text>
    <text x="860" y="720" font-family="Courier New, monospace" font-size="20" fill="#6b7280">$920.00</text>

    <text x="660" y="765" font-family="Arial, sans-serif" font-size="20" fill="#6b7280">Tax (8%):</text>
    <text x="860" y="765" font-family="Courier New, monospace" font-size="20" fill="#6b7280">$73.60</text>

    <text x="640" y="840" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#52525b">Total Due:</text>
    <text x="845" y="840" font-family="Courier New, monospace" font-size="24" font-weight="bold" fill="#52525b">$993.60</text>

    <!-- Scanner crease / streak -->
    <line x1="0" y1="640" x2="1100" y2="652" stroke="#9ca3af" stroke-width="3" opacity="0.35"/>
    <line x1="210" y1="0" x2="215" y2="1420" stroke="#a1a1aa" stroke-width="2" opacity="0.25"/>
  </svg>`;

  const outPath = path.join(OUT_DIR, "04-skewed-blurry-scan.png");
  await sharp(Buffer.from(svg))
    .rotate(4.2, { background: { r: 210, g: 210, b: 210, alpha: 1 } })
    .blur(1.7)
    .modulate({ brightness: 0.94, saturation: 0.6 })
    .linear(0.75, 35)
    .png()
    .toFile(outPath);
}

async function generateAmbiguousDateReceipt() {
  const svg = `
  <svg width="900" height="1180" xmlns="http://www.w3.org/2000/svg">
    <rect width="900" height="1180" fill="#f3f4f6"/>
    <!-- Slightly crooked sole-trader paper receipt -->
    <g transform="rotate(-1.3 450 590)">
      <rect x="85" y="60" width="730" height="1040" rx="6" fill="#fffdf7" stroke="#d1d5db" stroke-width="2"/>
      
      <text x="130" y="135" font-family="Georgia, serif" font-size="30" font-weight="bold" fill="#1f2937">Oakridge Plumbing &amp; Drain</text>
      <text x="130" y="170" font-family="Arial, sans-serif" font-size="16" fill="#4b5563">Sole Trader: T. Miller • Tax Ref: US-29-4810221 • Bank: ****1904</text>
      
      <rect x="130" y="200" width="640" height="4" fill="#374151"/>

      <text x="130" y="255" font-family="Courier New, monospace" font-size="20" font-weight="bold" fill="#111827">RECEIPT / INV #: OP-119</text>
      <text x="130" y="292" font-family="Courier New, monospace" font-size="22" font-weight="bold" fill="#b91c1c">DATE: 12/09/26</text>
      <text x="130" y="328" font-family="Arial, sans-serif" font-size="16" fill="#374151">Customer: City Council - Town Hall Annex</text>
      <text x="130" y="356" font-family="Arial, sans-serif" font-size="16" fill="#374151">PO Number: PO-2026-530</text>

      <!-- Informal receipt box -->
      <rect x="130" y="400" width="640" height="310" fill="#fafaf9" stroke="#d6d3d1" stroke-dasharray="6,4" stroke-width="2"/>
      <text x="155" y="445" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#1f2937">Work Carried Out:</text>
      <text x="155" y="490" font-family="Courier New, monospace" font-size="18" fill="#111827">1x Emergency Restroom Valve Repair       $185.00</text>
      <text x="155" y="530" font-family="Arial, sans-serif" font-size="15" fill="#6b7280">(Parts + 1.5 hrs labor included, non-VAT registered)</text>

      <line x1="155" y1="600" x2="740" y2="600" stroke="#9ca3af" stroke-width="1.5"/>
      <text x="470" y="640" font-family="Courier New, monospace" font-size="18" fill="#374151">Subtotal:     $185.00</text>
      <text x="470" y="670" font-family="Courier New, monospace" font-size="18" fill="#374151">Tax:            $0.00</text>

      <text x="450" y="775" font-family="Courier New, monospace" font-size="26" font-weight="bold" fill="#111827">TOTAL DUE: $185.00</text>

      <!-- Coffee ring / crease mark for realism -->
      <circle cx="670" cy="920" r="68" fill="none" stroke="#d6b88d" stroke-width="6" opacity="0.35"/>
      <text x="130" y="990" font-family="Georgia, serif" font-style="italic" font-size="18" fill="#6b7280">Thank you for your prompt payment — T. Miller</text>
    </g>
  </svg>`;

  const outPath = path.join(OUT_DIR, "06-ambiguous-date-contractor.png");
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function main() {
  console.log("Generating 6 CouncilGuard AI sample test invoices...");

  // 1. Clean digital invoice (Safe to Approve)
  await renderPdfInvoice("01-clean-digital-invoice.pdf", {
    vendorName: "Metro Civic Stationery & IT Co.",
    vendorAddress: "210 Market Street, Suite 4B • Metro City",
    vendorTaxId: "US-54-2091843",
    bankLast4: "7712",
    invoiceNumber: "INV-2026-9910",
    poNumber: "PO-2026-514",
    invoiceDate: "December 10, 2026",
    dueDate: "January 09, 2027",
    lineItems: [
      {
        description: "Archival A4 Laser Paper (Case of 10 Reams)",
        quantity: 12,
        unitPrice: 42.5,
        lineTotal: 510.0,
      },
      {
        description: "Ergonomic Dual Monitor Desk Arms",
        quantity: 6,
        unitPrice: 115.0,
        lineTotal: 690.0,
      },
      {
        description: "Encrypted USB-C Backup Drives (1TB)",
        quantity: 4,
        unitPrice: 85.0,
        lineTotal: 340.0,
      },
    ],
    subtotal: 1540.0,
    taxAmount: 123.2,
    grandTotal: 1663.2,
    footerNote:
      "Payment terms: Net 30. All goods delivered and signed off at Civic Receiving Bay #2.",
  });

  // 2. Exact Duplicate of seeded Apex Roadworks Ltd INV-2026-089
  await renderPdfInvoice("02-duplicate-apex-roadworks.pdf", {
    vendorName: "Apex Roadworks Ltd",
    vendorAddress: "890 Quarry Ridge Rd • Highways Division",
    vendorTaxId: "US-94-3829104",
    bankLast4: "8841",
    invoiceNumber: "INV-2026-089",
    poNumber: "PO-2026-412",
    invoiceDate: "November 18, 2026",
    dueDate: "December 18, 2026",
    lineItems: [
      {
        description: "Hot-Mix Asphalt Resurfacing (Elm Ave & 4th St)",
        quantity: 24,
        unitPrice: 110.0,
        lineTotal: 2640.0,
      },
      {
        description: "Traffic Management & Signage Crew (Day Rate)",
        quantity: 1,
        unitPrice: 469.09,
        lineTotal: 469.09,
      },
    ],
    subtotal: 3109.09,
    taxAmount: 310.91,
    grandTotal: 3420.0,
    watermark: "COPY / RE-SUBMITTED",
    footerNote:
      "Remittance Copy — Please remit via ACH to Apex Roadworks Ltd account ending 8841.",
  });

  // 3. Math mismatch ($450.00 line items vs $495.00 printed grand total)
  await renderPdfInvoice("03-math-error-surcharge.pdf", {
    vendorName: "Harbor Fleet Maintenance LLC",
    vendorAddress: "14 Dockside Service Park • Municipal Fleet",
    vendorTaxId: "US-61-4490128",
    bankLast4: "3309",
    invoiceNumber: "HFM-2026-318",
    poNumber: "PO-2026-508",
    invoiceDate: "December 08, 2026",
    dueDate: "January 07, 2027",
    lineItems: [
      {
        description: "Municipal Van Preventive Brake Service",
        quantity: 2,
        unitPrice: 175.0,
        lineTotal: 350.0,
      },
      {
        description: "Synthetic Oil & Filter Replacement",
        quantity: 2,
        unitPrice: 50.0,
        lineTotal: 100.0,
      },
    ],
    subtotal: 450.0,
    taxAmount: 0.0,
    grandTotal: 495.0,
    footerNote:
      "Note: Municipal fleet servicing terms apply. Tax exempt municipal vehicle maintenance.",
  });

  // 4. Skewed & blurry scan PNG
  await generateSkewedBlurryScan();

  // 5. High value ($8,400) missing Purchase Order
  await renderPdfInvoice("05-high-value-missing-po.pdf", {
    vendorName: "Summit Structural Engineering Group",
    vendorAddress: "750 Skyline Tower, Floor 12 • Engineering",
    vendorTaxId: "US-83-9902154",
    bankLast4: "5520",
    invoiceNumber: "SSE-2026-402",
    poNumber: "",
    invoiceDate: "December 09, 2026",
    dueDate: "January 08, 2027",
    lineItems: [
      {
        description: "Civic Bridge Load-Bearing Inspection & Core Sampling",
        quantity: 1,
        unitPrice: 5600.0,
        lineTotal: 5600.0,
      },
      {
        description: "Structural Engineering Certification Report",
        quantity: 1,
        unitPrice: 2800.0,
        lineTotal: 2800.0,
      },
    ],
    subtotal: 8400.0,
    taxAmount: 0.0,
    grandTotal: 8400.0,
    footerNote:
      "Urgent infrastructure safety assessment billed directly to Public Works.",
  });

  // 6. Ambiguous date receipt PNG
  await generateAmbiguousDateReceipt();

  const files = fs.readdirSync(OUT_DIR).sort();
  console.log("Generated files:", files);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
