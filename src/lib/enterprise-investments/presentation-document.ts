import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { INVESTMENT_DISTRIBUTOR_PROFILE } from "@/constants/enterprise-investments/distributor-profile";

export const INVESTMENT_PRESENTATION_TEMPLATE_VERSION = "rc-investment-proposal-v2";

const PRESENTATION_DIRECTORY = path.join(os.tmpdir(), "c1-mf-presentations");
const LOGO = path.join(process.cwd(), INVESTMENT_DISTRIBUTOR_PROFILE.logoFile);
const LOGO_PIXELS = { width: 1024, height: 716 };

export type InvestmentPresentationInput = {
  customerName: string;
  caseReference: string;
  objective: string;
  requirement: string;
  amount?: string | null;
  sipAmount?: string | null;
  contributionMode?: string | null;
  horizon?: string | null;
  suitabilityStatus: string;
  lines: Array<{
    schemeLabel: string;
    allocationAmount: string;
    allocationPercent?: string | null;
    investmentMode?: string | null;
    rationale: string;
  }>;
  rationale: string;
  recommendationVersion: number;
  presentationVersion: number;
  presentationDate?: Date;
  approvalStatus?: string;
};

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStore(files: Array<{ name: string; data: Buffer }>): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const crc = crc32(file.data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    parts.push(local, file.data);
    const record = Buffer.alloc(46 + name.length);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(name.length, 28);
    name.copy(record, 46);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(file.data.length, 20);
    record.writeUInt32LE(file.data.length, 24);
    record.writeUInt32LE(offset, 42);
    central.push(record);
    offset += local.length + file.data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

function xml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function emu(inches: number): number {
  return Math.round(inches * 914400);
}

function formatPresentationDate(value: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(value);
}

function statusLine(status: string | undefined): string {
  if (!status || status === "draft") return "Draft — not an approved recommendation";
  return status;
}

function modeLabel(mode: string | null | undefined): string {
  if (mode === "lump_sum") return "Lump sum";
  if (mode === "sip") return "SIP";
  if (mode === "both") return "Lump sum and SIP";
  if (!mode) return "Not specified";
  return mode;
}

function money(value: string | null | undefined): string {
  if (!value || !value.trim()) return "Not specified";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: Number.isInteger(numeric) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(numeric);
  return `₹${formatted}`;
}

function suitabilityLabel(status: string): string {
  if (status === "assessment_pending_policy") return "Assessment pending policy approval";
  return status || "Not specified";
}

function textRun(text: string, size: number, color: string, bold = false): string {
  return `<a:r><a:rPr lang="en-IN" sz="${size}" b="${bold ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xml(text)}</a:t></a:r>`;
}

function paragraph(text: string, size: number, color: string, bold = false, spaceBefore = 0, align: "l" | "ctr" = "l"): string {
  const spacing = spaceBefore > 0 ? `<a:spcBef><a:spcPts val="${spaceBefore}"/></a:spcBef>` : "";
  const props = align === "ctr" ? ` algn="ctr"` : "";
  const pPr = props || spacing ? `<a:pPr${props}>${spacing}</a:pPr>` : "";
  return `<a:p>${pPr}${textRun(text, size, color, bold)}</a:p>`;
}

function textShape(id: number, name: string, x: number, y: number, cx: number, cy: number, paragraphs: string): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr anchor="t" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

function draftChip(): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="8" name="Draft status"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(11.35)}" y="${emu(0.28)}"/><a:ext cx="${emu(1.4)}" cy="${emu(0.34)}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 20000"/></a:avLst></a:prstGeom><a:solidFill><a:srgbClr val="FFF7ED"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="FDBA74"/></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr anchor="ctr" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/><a:p><a:pPr algn="ctr"/>${textRun("DRAFT", 1100, "9A3412", true)}</a:p></p:txBody></p:sp>`;
}

function footerShapes(page: number, total: number): string {
  const label = textShape(
    6,
    "Footer",
    emu(0.55),
    emu(6.95),
    emu(10.7),
    emu(0.32),
    paragraph(INVESTMENT_DISTRIBUTOR_PROFILE.footer, 1100, "64748B"),
  );
  const number = `<p:sp><p:nvSpPr><p:cNvPr id="7" name="Page number"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(11.3)}" y="${emu(6.95)}"/><a:ext cx="${emu(1.45)}" cy="${emu(0.32)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr anchor="ctr" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/><a:p><a:pPr algn="r"/>${textRun(`${page} / ${total}`, 1100, "64748B")}</a:p></p:txBody></p:sp>`;
  return `${label}${number}`;
}

function logoPicture(x: number, y: number, widthInches: number): string {
  const cx = emu(widthInches);
  const cy = Math.round((cx * LOGO_PIXELS.height) / LOGO_PIXELS.width);
  return `<p:pic><p:nvPicPr><p:cNvPr id="3" name="Rupee Catalyst logo"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

function slideDocument(shapes: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

function contentSlide(title: string, body: string[], page: number, total: number): string {
  const paragraphs = [
    paragraph(title, 2800, "0F2744", true),
    ...body.map((line) => paragraph(line, 1800, "334155", false, 800)),
  ].join("");
  return slideDocument(
    `${draftChip()}${textShape(2, "Content", emu(0.55), emu(0.85), emu(10.5), emu(5.85), paragraphs)}${footerShapes(page, total)}`,
  );
}

function tableCell(text: string, header: boolean, align: "l" | "r"): string {
  const fill = header ? "0F2744" : "FFFFFF";
  const color = header ? "FFFFFF" : "1E293B";
  return `<a:tc><a:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="${align}"/>${textRun(text, 1200, color, header)}</a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill><a:lnL w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:lnL><a:lnR w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:lnR><a:lnT w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:lnT><a:lnB w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:lnB></a:tcPr></a:tc>`;
}

function allocationSlide(
  lines: InvestmentPresentationInput["lines"],
  page: number,
  total: number,
): string {
  const shown = lines.slice(0, 5);
  const rows = [
    ["Scheme", "Mode", "Amount", "Allocation"],
    ...shown.map((line) => [
      line.schemeLabel.slice(0, 48),
      modeLabel(line.investmentMode),
      money(line.allocationAmount),
      line.allocationPercent ? `${line.allocationPercent}%` : "Not specified",
    ]),
  ];
  const rowHeight = emu(0.42);
  const columns = [emu(5.5), emu(1.8), emu(2.2), emu(1.9)];
  const grid = columns.map((width) => `<a:gridCol w="${width}"/>`).join("");
  const tableRows = rows
    .map((row, index) => {
      const cells = row
        .map((value, column) => tableCell(value, index === 0, column >= 2 ? "r" : "l"))
        .join("");
      return `<a:tr h="${rowHeight}">${cells}</a:tr>`;
    })
    .join("");
  const tableWidth = columns.reduce((sum, width) => sum + width, 0);
  const tableHeight = rowHeight * rows.length;
  const note =
    lines.length > shown.length
      ? `This recommendation records ${lines.length} lines. The first ${shown.length} are shown.`
      : "Allocation figures are the recorded draft lines. They are not a performance forecast.";
  const table = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Allocation"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(0.55)}" y="${emu(1.85)}"/><a:ext cx="${tableWidth}" cy="${tableHeight}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>${grid}</a:tblGrid>${tableRows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  return slideDocument(
    `${draftChip()}${textShape(2, "Heading", emu(0.55), emu(0.85), emu(10.5), emu(0.8), paragraph("Proposed allocation", 2800, "0F2744", true))}${table}${textShape(5, "Allocation note", emu(0.55), emu(1.95) + tableHeight, emu(11.4), emu(0.7), paragraph(note, 1400, "64748B", false, 400))}${footerShapes(page, total)}`,
  );
}

function coverSlide(input: InvestmentPresentationInput, page: number, total: number): string {
  const width = 4.8;
  const cx = emu(width);
  const cy = Math.round((cx * LOGO_PIXELS.height) / LOGO_PIXELS.width);
  const x = Math.round((emu(13.333) - cx) / 2);
  const paragraphs = [
    paragraph("Mutual Fund Investment Proposal", 3200, "0F2744", true, 0, "ctr"),
    paragraph(input.customerName || "Not specified", 2200, "334155", false, 600, "ctr"),
    paragraph(formatPresentationDate(input.presentationDate ?? new Date()), 1600, "475569", false, 400, "ctr"),
    paragraph(`${input.caseReference} · Presentation v${input.presentationVersion} · Recommendation v${input.recommendationVersion}`, 1600, "475569", false, 200, "ctr"),
    paragraph(statusLine(input.approvalStatus), 1600, "9A3412", true, 360, "ctr"),
  ].join("");
  return slideDocument(
    `${draftChip()}${logoPicture(x, emu(0.22), width)}${textShape(2, "Cover", emu(0.7), emu(0.28) + cy, emu(11.9), emu(6.4) - cy, paragraphs)}${footerShapes(page, total)}`,
  );
}

function closingSlide(input: InvestmentPresentationInput, page: number, total: number): string {
  const paragraphs = [
    paragraph("Mutual Fund Investment Proposal", 2800, "0F2744", true, 0, "ctr"),
    paragraph(input.caseReference, 1800, "334155", false, 500, "ctr"),
    paragraph(statusLine(input.approvalStatus), 1600, "9A3412", true, 300, "ctr"),
    paragraph("This file remains a draft until a designated Investment Approver approval is permitted and recorded.", 1600, "475569", false, 400, "ctr"),
  ].join("");
  return slideDocument(
    `${draftChip()}${logoPicture(emu(4.25), emu(0.35), 4.6)}${textShape(2, "Close", emu(0.7), emu(3.7), emu(11.9), emu(2.9), paragraphs)}${footerShapes(page, total)}`,
  );
}

function slideRels(logo: boolean): string {
  const image = logo
    ? `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.jpg"/>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${image}</Relationships>`;
}

/** Returns the stored file only when it is a presentation written by this generator. */
export function resolveStoredPresentation(storageRef: string): string | null {
  const directory = path.resolve(PRESENTATION_DIRECTORY);
  const resolved = path.resolve(storageRef);
  if (resolved !== directory && !resolved.startsWith(`${directory}${path.sep}`)) return null;
  if (!resolved.toLowerCase().endsWith(".pptx")) return null;
  if (!existsSync(resolved)) return null;
  return resolved;
}

/** Builds a draft PowerPoint from supplied records. It does not mark the file approved or send it. */
export async function writeDraftInvestmentPresentation(input: InvestmentPresentationInput): Promise<string> {
  const logo = readFileSync(LOGO);
  const profile = INVESTMENT_DISTRIBUTOR_PROFILE;
  const allocationLines = input.lines.length
    ? []
    : ["No scheme allocation has been recorded on this recommendation version."];
  const slides: Array<{ xml: string; logo: boolean }> = [
    { xml: coverSlide(input, 1, 10), logo: true },
    {
      xml: contentSlide("Customer investment objective", [input.objective || "Not specified"], 2, 10),
      logo: false,
    },
    {
      xml: contentSlide(
        "Investment requirement",
        [
          input.requirement || "Not specified",
          `Mode: ${modeLabel(input.contributionMode)}`,
          `Lump sum: ${money(input.amount)}`,
          `SIP: ${money(input.sipAmount)}`,
        ],
        3,
        10,
      ),
      logo: false,
    },
    {
      xml: contentSlide("Horizon and preferences", [input.horizon || "Not specified"], 4, 10),
      logo: false,
    },
    {
      xml: contentSlide(
        "Suitability summary",
        [
          suitabilityLabel(input.suitabilityStatus),
          "No approved suitability methodology is in force. This slide does not contain a risk score or a fund recommendation.",
        ],
        5,
        10,
      ),
      logo: false,
    },
    {
      xml: input.lines.length
        ? allocationSlide(input.lines, 6, 10)
        : contentSlide("Proposed allocation", allocationLines, 6, 10),
      logo: false,
    },
    {
      xml: contentSlide(
        "Rationale and risks",
        [
          input.rationale || "Not specified",
          "Returns, forecasts, ratings, and guarantees are omitted because no approved source is attached.",
        ],
        7,
        10,
      ),
      logo: false,
    },
    {
      xml: contentSlide(
        "Important disclosures",
        [
          "This development draft is not an approved recommendation and must not be sent to a customer.",
          `Distributor: ${profile.legalEntityFooterName}`,
          `AMFI ARN: ${profile.amfiArn}`,
          "ARN verification status: Unverified. Validity dates are not recorded. This presentation does not state that the registration is currently valid.",
          "EUIN: Not recorded.",
          "Mutual fund investments are subject to market risks. Past performance is not shown because it is not part of this record.",
        ],
        8,
        10,
      ),
      logo: false,
    },
    {
      xml: contentSlide(
        "Next steps",
        [
          statusLine(input.approvalStatus),
          "An authorised reviewer must approve the recommendation and the presentation before any customer delivery.",
          "Delivery is currently disabled. Investment Approver approval cannot bypass the suitability or scheme-catalogue restrictions.",
        ],
        9,
        10,
      ),
      logo: false,
    },
    { xml: closingSlide(input, 10, 10), logo: true },
  ];
  const files: Array<{ name: string; data: Buffer }> = [];
  const slideOverrides = slides
    .map((_, index) => `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
    .join("");
  files.push({
    name: "[Content_Types].xml",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slideOverrides}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`),
  });
  files.push({
    name: "_rels/.rels",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`),
  });
  const slideIds = slides.map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 2}"/>`).join("");
  files.push({
    name: "ppt/presentation.xml",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slideIds}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`),
  });
  const presentationRels = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
    ...slides.map((_, index) => `<Relationship Id="rId${index + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`),
  ].join("");
  files.push({
    name: "ppt/_rels/presentation.xml.rels",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presentationRels}</Relationships>`),
  });
  files.push({
    name: "ppt/slideMasters/slideMaster1.xml",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`),
  });
  files.push({
    name: "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`),
  });
  files.push({
    name: "ppt/slideLayouts/slideLayout1.xml",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`),
  });
  files.push({
    name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`),
  });
  files.push({
    name: "ppt/theme/theme1.xml",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Rupee Catalyst"><a:themeElements><a:clrScheme name="Rupee Catalyst"><a:dk1><a:srgbClr val="0F2744"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="334155"/></a:dk2><a:lt2><a:srgbClr val="F8FAFC"/></a:lt2><a:accent1><a:srgbClr val="0F766E"/></a:accent1><a:accent2><a:srgbClr val="B45309"/></a:accent2><a:accent3><a:srgbClr val="1D4ED8"/></a:accent3><a:accent4><a:srgbClr val="7C3AED"/></a:accent4><a:accent5><a:srgbClr val="0F766E"/></a:accent5><a:accent6><a:srgbClr val="B45309"/></a:accent6><a:hlink><a:srgbClr val="0F766E"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink></a:clrScheme><a:fontScheme name="Rupee Catalyst"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Rupee Catalyst"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`),
  });
  slides.forEach((item, index) => {
    files.push({ name: `ppt/slides/slide${index + 1}.xml`, data: Buffer.from(item.xml) });
    files.push({ name: `ppt/slides/_rels/slide${index + 1}.xml.rels`, data: Buffer.from(slideRels(item.logo)) });
  });
  files.push({ name: "ppt/media/logo.jpg", data: logo });
  files.push({
    name: "docProps/core.xml",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Mutual Fund Investment Proposal ${xml(input.caseReference)}</dc:title><dc:creator>Rupee Catalyst</dc:creator><cp:revision>1</cp:revision></cp:coreProperties>`),
  });
  files.push({
    name: "docProps/app.xml",
    data: Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Rupee Catalyst</Application><Slides>${slides.length}</Slides></Properties>`),
  });
  mkdirSync(PRESENTATION_DIRECTORY, { recursive: true });
  const filePath = path.join(PRESENTATION_DIRECTORY, `${input.caseReference}-v${input.presentationVersion}.pptx`);
  writeFileSync(filePath, zipStore(files));
  return filePath;
}
