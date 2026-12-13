export type MlCategory =
  | 'Visual Media'
  | 'Legal & Contracts'
  | 'Financial & Tax'
  | 'Design & CAD'
  | 'Code & Keys';

export type WorkspaceView = 'explorer' | 'agent' | 'search' | 'security';

export type CiaBadgeStatus = 'verified' | 'unencrypted' | 'drift' | 'quarantined';

export type MlRoutingStatus = 'auto' | 'review';

export type SearchMatchKind = 'visual' | 'ocr' | 'cia';

export interface VaultFile {
  id: string;
  name: string;
  folder?: string;
  mimeType?: string;
  size: string;
  typeLabel: string;
  icon: string;
  category: MlCategory;
  confidence: number;
  ciaStatus: CiaBadgeStatus;
  ciaBadgeText: string;
  confidentiality: string;
  integrity: string;
  availability: string;
  hasAlert: boolean;
  // ML Tagging fields
  mlModel: string;
  extractedFeatures: string;
  routingRule: string;
  tags: string[];
  routingStatus: MlRoutingStatus;
  inMlQueue?: boolean;
  inExplorer?: boolean;
  // Smart Search fields
  matchKind?: SearchMatchKind;
  matchScore?: number;
  whyMatched?: string;
  matchedSnippet?: string;
  ciaClearanceSummary?: string;
  imageUrl?: string;
  addedAt: string;
}

export interface TriageItem {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  icon: string;
  actionLabel: string;
  actionType: 'encrypt' | 'verify';
  targetCategory: MlCategory;
  resolved: boolean;
}

export interface ActivityLogEntry {
  id: string;
  title: string;
  meta: string;
  icon: string;
  tone: 'primary' | 'success' | 'warning';
}

export type ThemeAccent = 'teal' | 'cobalt' | 'amber' | 'forest' | 'plum';
export type ColorMode = 'light' | 'dark' | 'system';
export type TableDensity = 'comfortable' | 'compact';

export interface WorkspacePreferences {
  colorMode: ColorMode;
  accent: ThemeAccent;
  density: TableDensity;
  autoRouteThreshold: number;
  showVisualClusters: boolean;
  rememberSaveRules: boolean;
  hashOnWrite: boolean;
}

export interface CategoryMeta {
  id: MlCategory;
  label: string;
  icon: string;
  baseCount: number;
  policySummary: string;
  ciaOnSave: string;
}
