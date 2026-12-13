import fs from 'fs';
import path from 'path';
import { securityMonitor } from './securityMonitor';

const SEED_DOCUMENTS: Array<{
  name: string;
  category: string;
  encryptOnSave: boolean;
  content: string;
}> = [
  {
    name: 'MSA_Meridian_2026.pdf',
    category: 'Legal & Contracts',
    encryptOnSave: true,
    content: '%PDF-1.7\n% Meridian Master Services Agreement 2026\nEffective Date: Q4 2026 · AES-256-GCM Sealed · Dual Signatures Verified\n',
  },
  {
    name: 'IMG_8492_Atrium.CR3',
    category: 'Visual Media',
    encryptOnSave: false,
    content: 'CANON_CR3_ATRIUM_METADATA\nScene: Modern concrete atrium · Canon EOS R5 · Daylight · 42.1 MB\n',
  },
  {
    name: 'Q4_Ledger_Audit.xlsx',
    category: 'Financial & Tax',
    encryptOnSave: true,
    content: 'Sheet: Q4_Reconciliation\nVerified Ledger Matrix · Restricted Immutable Audit\n',
  },
  {
    name: 'NDA_Vendor_Draft_v4.pdf',
    category: 'Legal & Contracts',
    encryptOnSave: true,
    content: '%PDF-1.7\nSection 9.2 Confidentiality Obligations — Signed Dec 12, 2026\nMeridian NDA · Signature block on p.6\n',
  },
  {
    name: 'Chassis_RevC_Assembly.step',
    category: 'Design & CAD',
    encryptOnSave: true,
    content: 'ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((\'Aluminum Chassis RevC Assembly\'),\'2;1\');\nENDSEC;\n',
  },
  {
    name: 'vault_signing_ed25519.pem',
    category: 'Code & Keys',
    encryptOnSave: true,
    content: 'KEY_METADATA_PLACEHOLDER\nType: Ed25519 Hardware Enclave Reference (actual private key stored in HSM)\n',
  },
  {
    name: 'Atrium_North_04.CR3',
    category: 'Visual Media',
    encryptOnSave: true,
    content: 'CANON_CR3_ATRIUM_NORTH\nScene: Concrete, Glass, Daylight · Canon EOS R5 · 38.6 MB\n',
  },
  {
    name: 'Scan_Exhibit_B_09.pdf',
    category: 'Legal & Contracts',
    encryptOnSave: true,
    content: '%PDF-1.7\n% Exhibit B Scanned Floorplan & Handwritten Notes\nAwaiting OCR confirmation\n',
  },
  {
    name: 'Stripe_Payouts_Q4.csv',
    category: 'Financial & Tax',
    encryptOnSave: true,
    content: 'settlement_date,currency,gross_amount,status\n2026-12-01,USD,48200.00,settled\n',
  },
  {
    name: 'Bracket_Mount_v2.step',
    category: 'Design & CAD',
    encryptOnSave: true,
    content: 'ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((\'Bracket Mount v2 B-Rep Solid\'),\'2;1\');\nENDSEC;\n',
  },
  {
    name: 'staging_env_backup.txt',
    category: 'Code & Keys',
    encryptOnSave: false,
    content: 'STAGING_ENDPOINT=https://staging.example.invalid\nNOTE=Quarantined placeholder config without live credentials\n',
  },
];

export function seedSandboxVaultIfEmpty(): void {
  const root = securityMonitor.getVaultRoot();
  for (const doc of SEED_DOCUMENTS) {
    const candidate = path.join(root, doc.name);
    if (!fs.existsSync(candidate) && securityMonitor.listRecords().every((r) => r.name !== doc.name)) {
      try {
        securityMonitor.saveFile({
          fileName: doc.name,
          content: Buffer.from(doc.content, 'utf8'),
          category: doc.category,
          encryptOnSave: doc.encryptOnSave,
          actorRole: 'system',
          allowOverwrite: true,
        });
      } catch {
        // ignore duplicate seed errors
      }
    }
  }
}
